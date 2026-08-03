import { useCallback, useEffect, useRef } from 'react'
import type { MutableRefObject, ReactNode } from 'react'
import { useFrame } from '@react-three/fiber'
import { Group, Matrix4, Quaternion, Vector3 } from 'three'
import { Interactable, LAYERS, useInstanceState, useUsers } from '@xrift/world-components'
import { useGrabbable } from 'xrift-grab'
import type { Hand } from 'xrift-grab'
import { ControllerRayHider } from './controllerRay'
import { desktopHandApprox, handToWorld, handWorldQuaternion } from './math'
import { makeSyncKeys, roundMm } from './types'
import type { Holder, PoseSnap, TriggerState } from './types'

/**
 * トリガー武器の共通ハーネス（QvPen/DcPenのラック運用をレンジ武器へ移植したもの）。
 * 受け持つこと:
 * - xrift-grabでの掴み＋Interactableのクリック掴み（デスクトップ）
 * - 持ち主・置き姿勢のインスタンス同期（誰の手元でも同じ見た目）
 * - ローカル保持者の姿勢: VR=グリップ追従（握った向きなり）/デスクトップ=FPSの構え
 * - トリガー立ち上がりでのセミオート発射判定（掴んだ時の押下は撃たない・連射間隔）
 * - 保持者退出時の5秒自動返却
 * 撃った先のこと（弾の生成・音・得点）はonFireで消費側に委ねる。
 *
 * 既知の割り切り: VRの銃の向きは「握った向きなり」＝持ち直しで調整する流儀（VRC Pickup同様）
 */

/** 掴み外APIハンドル。片づけボタンやdev自動テストから叩く */
export interface RangeWeaponApi {
  /** クリック掴みと同じ経路で掴む */
  grab: (hand?: Hand) => void
  /** その場に置く */
  drop: () => void
  /** ホーム位置へ戻す（浮いていれば回収・自分が持っていれば返却） */
  putAway: () => void
  isHeld: () => boolean
  probe: () => { holder: Holder | null; myId: string }
}

export interface RangeWeaponProps {
  /** 同期名前空間内で一意な武器ID（例 'pistol'） */
  weaponId: string
  /** 同期キーの名前空間（makeSyncKeysに渡すのと同じ文字列） */
  syncNs: string
  /** ホーム（ラック）姿勢 */
  home: { position: Vector3; quaternion: Quaternion }
  /** useTriggerInputの戻り値 */
  input: MutableRefObject<Record<Hand, TriggerState>>
  /**
   * トリガー1発ごとに呼ばれる。origin/dirは使い回しスクラッチ＝同フレーム内でコピーして使うこと。
   * desktopAim=trueならdirはカメラ正面（クロスヘア照準）
   */
  onFire: (origin: Vector3, dir: Vector3, desktopAim: boolean) => void
  /** 銃口のローカル位置（見た目モデルと一致させる） */
  muzzleLocal: Vector3
  /** デスクトップFPSの構え（カメラ相対） */
  viewOffset: [number, number, number]
  /** 連射間隔（秒）。既定0.15 */
  cooldownS?: number
  /** VRで保持中、その手のコントローラーレイを消す（射線との誤認防止）。既定true */
  hideControllerRay?: boolean
  /** クリック掴みの吹き出し文言 */
  interactionText: string
  /** クリック掴み時の既定オフセット */
  defaultGrabOffset?: { position: Vector3; quaternion: Quaternion }
  /** 外部操作用ハンドル */
  apiRef?: MutableRefObject<RangeWeaponApi | null>
  /** 武器の見た目（前方-Z・グリップ原点想定） */
  children: ReactNode
}

// ---- 使い回しの一時オブジェクト ----
const _p = new Vector3()
const _q = new Quaternion()
const _camPos = new Vector3()
const _aim = new Vector3()
const _viewOff = new Vector3()
const _tgt = new Vector3()
const _look = new Matrix4()
const _muz = new Vector3()

const nowSec = () => performance.now() / 1000

export const RangeWeapon = ({
  weaponId,
  syncNs,
  home,
  input,
  onFire,
  muzzleLocal,
  viewOffset,
  cooldownS = 0.15,
  hideControllerRay = true,
  interactionText,
  defaultGrabOffset,
  apiRef,
  children,
}: RangeWeaponProps) => {
  const { localUser, getMovement, getLocalMovement, getAvatarHeight } = useUsers()
  const myId = localUser?.id ?? 'local'
  const myIdRef = useRef(myId)
  myIdRef.current = myId

  const keys = makeSyncKeys(syncNs)
  const [holder, setHolder] = useInstanceState<Holder | null>(keys.hold(weaponId), null)
  const holderRef = useRef(holder)
  holderRef.current = holder
  const [dropPose, setDropPose] = useInstanceState<PoseSnap | null>(keys.pose(weaponId), null)
  const dropRef = useRef(dropPose)
  dropRef.current = dropPose

  const groupRef = useRef<Group>(null)
  const holderLostAt = useRef<number | null>(null)
  /** 掴んだときの押下は射撃に使わない（DcPenのpressAtTake準拠） */
  const pressAtTake = useRef(-1)
  const lastFireSeq = useRef(-1)
  const lastFireAt = useRef(0)

  const onFireRef = useRef(onFire)
  onFireRef.current = onFire

  const rayHider = useRef<ControllerRayHider | null>(null)
  if (rayHider.current === null) rayHider.current = new ControllerRayHider()
  useEffect(() => {
    const hider = rayHider.current
    return () => hider?.restore()
  }, [])

  // 誰かが保持中はINTERACTABLEレイヤーを外す。ホストのレイビームはこのレイヤーに
  // 当たる限り描かれるため、enabled=false（ツールチップ/クリック抑止）だけでは
  // 構えた銃を指す反対の手のレイが出続ける（レイ非表示は保持している手にしか効かない）
  useEffect(() => {
    const g = groupRef.current
    if (!g) return
    if (holder !== null) {
      g.traverse((o) => o.layers.disable(LAYERS.INTERACTABLE))
    } else {
      g.traverse((o) => o.layers.enable(LAYERS.INTERACTABLE))
    }
  }, [holder])

  const restingWorldPose = useCallback(
    (outPos: Vector3, outQuat: Quaternion) => {
      const d = dropRef.current
      if (d) {
        outPos.set(d.p[0], d.p[1], d.p[2])
        outQuat.set(d.q[0], d.q[1], d.q[2], d.q[3])
      } else {
        outPos.copy(home.position)
        outQuat.copy(home.quaternion)
      }
    },
    [home],
  )

  const grab = useGrabbable({
    id: `${syncNs}-${weaponId}`,
    isFree: () => holderRef.current === null,
    worldPose: restingWorldPose,
    defaultOffset: defaultGrabOffset ?? { position: new Vector3(0, -0.02, -0.1), quaternion: new Quaternion() },
    onGrabStart: (hand) => {
      setHolder({ id: myIdRef.current, hand })
      const inp = input.current[hand]
      pressAtTake.current = inp.down ? inp.seq : -1
      lastFireSeq.current = inp.seq
    },
    onDrop: (pose) => {
      if (pose) {
        setDropPose({
          p: [roundMm(pose.position.x), roundMm(pose.position.y), roundMm(pose.position.z)],
          q: [
            roundMm(pose.quaternion.x),
            roundMm(pose.quaternion.y),
            roundMm(pose.quaternion.z),
            roundMm(pose.quaternion.w),
          ],
        })
      } else {
        setDropPose(null)
      }
      setHolder(null)
    },
  })
  const { drop, grabViaClick } = grab

  // 外部操作ハンドル（片づけ・dev自動テスト）
  useEffect(() => {
    if (!apiRef) return
    apiRef.current = {
      grab: (hand: Hand = 'right') => grabViaClick(hand),
      drop: () => drop(null),
      putAway: () => {
        if (holderRef.current === null) setDropPose(null)
        else if (holderRef.current.id === myIdRef.current) drop(null)
      },
      isHeld: () => holderRef.current !== null,
      probe: () => ({ holder: holderRef.current, myId: myIdRef.current }),
    }
    return () => {
      apiRef.current = null
    }
  }, [apiRef, grabViaClick, drop, setDropPose])

  useFrame(({ camera, clock, gl, scene }) => {
    const g = groupRef.current
    if (!g) return
    const h = holderRef.current
    const now = nowSec()

    // 自分がVRで握っている間だけその手のレイを消す（放す/落とす/非VRでは毎フレーム復元側に倒れる）
    const mineInHand = h !== null && h.id === myIdRef.current
    rayHider.current?.update(gl, scene, hideControllerRay && mineInHand ? h!.hand : null)

    if (h === null) {
      // ラック/置き場で静止
      restingWorldPose(_p, _q)
      g.visible = true
      g.position.copy(_p)
      g.quaternion.copy(_q)
      holderLostAt.current = null
      return
    }

    let hasPose = false
    let desktopAim = false
    if (h.id === myIdRef.current) {
      if (grab.getAttachedPose(_p, _q)) {
        // VR: 握った瞬間の相対姿勢のまま手に追従
        hasPose = true
      } else {
        const mv = getLocalMovement()
        if (mv.isInVR && mv.vrTracking) {
          hasPose = handToWorld(mv, h.hand, _p)
          if (!handWorldQuaternion(mv, h.hand, _q)) _q.identity()
        } else {
          // デスクトップ: FPSの構え・照準はカメラ正面
          camera.getWorldPosition(_camPos)
          camera.getWorldDirection(_aim)
          _viewOff.set(viewOffset[0], viewOffset[1], viewOffset[2]).applyQuaternion(camera.quaternion)
          _p.copy(_camPos).add(_viewOff)
          _look.lookAt(_p, _tgt.copy(_p).addScaledVector(_aim, 5), camera.up)
          _q.setFromRotationMatrix(_look)
          hasPose = true
          desktopAim = true
        }
        if (hasPose) grab.reportFallbackPose(_p, _q)
      }
      if (hasPose) {
        // セミオート: トリガー立ち上がりで1発
        const inp = input.current[h.hand]
        if (
          inp.down &&
          inp.seq !== lastFireSeq.current &&
          inp.seq !== pressAtTake.current &&
          now - lastFireAt.current >= cooldownS
        ) {
          lastFireSeq.current = inp.seq
          lastFireAt.current = now
          _muz.copy(muzzleLocal).applyQuaternion(_q).add(_p)
          if (!desktopAim) _aim.set(0, 0, -1).applyQuaternion(_q)
          onFireRef.current(_muz, _aim, desktopAim)
        }
      }
    } else {
      // リモート保持者の手元に表示
      const mv = getMovement(h.id)
      if (mv) {
        holderLostAt.current = null
        if (mv.isInVR && mv.vrTracking) {
          hasPose = handToWorld(mv, h.hand, _p)
          if (!handWorldQuaternion(mv, h.hand, _q)) _q.identity()
        } else {
          const eye = getAvatarHeight?.(h.id)?.eyeHeight ?? 1.3
          desktopHandApprox(mv, eye, _p)
          _q.copy(home.quaternion)
          hasPose = true
        }
      } else {
        // 持ち主の姿が取れない＝退出後の取り残し疑い。5秒で自動返却
        const t = clock.elapsedTime
        if (holderLostAt.current === null) holderLostAt.current = t
        else if (t - holderLostAt.current > 5) {
          holderLostAt.current = null
          setHolder(null)
        }
      }
    }

    g.visible = hasPose
    if (hasPose) {
      g.position.copy(_p)
      g.quaternion.copy(_q)
    }
  })

  return (
    <group ref={groupRef}>
      <Interactable
        id={`${syncNs}-take-${weaponId}`}
        onInteract={() => {
          if (holderRef.current === null) grabViaClick('right')
        }}
        interactionText={interactionText}
        enabled={holder === null}
      >
        {children}
      </Interactable>
    </group>
  )
}
