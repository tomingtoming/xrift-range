import { forwardRef, useImperativeHandle, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Group, Quaternion, Vector3 } from 'three'

/**
 * 命中演出（ヒットバースト）＝発光リング＋コアが回転しながら浮き上がる固定プール。
 * 文字表示でなくジオメトリなのはVRの遠距離でも読めるため（正確な数字はスコアボードが担う）。
 * 弾プールと同型の完全ref制御＝毎フレームのReact state更新ゼロ。
 * ◎リングは常に視線へビルボード（固定向きだと横から見たとき薄い線に潰れて読めない）
 */

export interface HitBurstsHandle {
  /** high=金（高得点）/それ以外シアン系。scaleで大きさ（得点に応じて1.0〜2.2目安） */
  spawn: (pos: [number, number, number], opts?: { high?: boolean; scale?: number }) => void
}

export interface HitBurstsProps {
  slots?: number
  lifeS?: number
  /** 通常色（既定シアン） */
  color?: string
  /** 高得点色（既定ゴールド） */
  highColor?: string
}

interface Slot {
  pos: Vector3
  born: number
  scale: number
  high: boolean
  live: boolean
}

const nowSec = () => performance.now() / 1000

// ---- 使い回しの一時オブジェクト ----
const _camPos = new Vector3()
const _camQuat = new Quaternion()
const _camScale = new Vector3()

export const HitBursts = forwardRef<HitBurstsHandle, HitBurstsProps>(
  ({ slots = 6, lifeS = 0.9, color = '#59d5ff', highColor = '#ffd23f' }, ref) => {
    const pool = useRef<Slot[]>(
      Array.from({ length: slots }, () => ({ pos: new Vector3(), born: 0, scale: 1, high: false, live: false })),
    )
    const seq = useRef(0)
    const groupRefs = useRef<(Group | null)[]>([])
    const highRefs = useRef<(Group | null)[]>([])
    const normalRefs = useRef<(Group | null)[]>([])

    useImperativeHandle(
      ref,
      () => ({
        spawn: (pos, opts) => {
          const slot = pool.current[seq.current % pool.current.length]
          seq.current += 1
          if (!slot) return
          slot.pos.set(pos[0], pos[1], pos[2])
          slot.born = nowSec()
          slot.scale = opts?.scale ?? 1
          slot.high = opts?.high ?? false
          slot.live = true
        },
      }),
      [],
    )

    useFrame(({ camera, gl }) => {
      const now = nowSec()
      // 頭の向きはXRカメラのworld行列から取る（VRではcamera引数がrig未反映のことがある）。
      // ホストがrigをアバター身長比でscaleすることがあるためdecomposeで回転だけ抜く
      const cam = gl.xr.isPresenting ? gl.xr.getCamera() : camera
      cam.matrixWorld.decompose(_camPos, _camQuat, _camScale)
      pool.current.forEach((b, i) => {
        const g = groupRefs.current[i]
        if (!g) return
        const age = now - b.born
        const alive = b.live && age <= lifeS
        g.visible = alive
        if (!alive) return
        g.position.set(b.pos.x, b.pos.y + age * 0.5, b.pos.z)
        // 常に視線正対＝◎が読める向き。回転はビルボード後の視線軸ロール（コアの煌めき用）
        g.quaternion.copy(_camQuat)
        g.rotateZ(age * 4)
        const shrink = age > lifeS - 0.25 ? (lifeS - age) / 0.25 : 1
        g.scale.setScalar(b.scale * Math.max(0.001, shrink))
        const hi = highRefs.current[i]
        const no = normalRefs.current[i]
        if (hi) hi.visible = b.high
        if (no) no.visible = !b.high
      })
    })

    const ring = (c: string) => (
      <>
        {/* リングはXY面のまま＝ビルボードで常にカメラ正対 */}
        <mesh>
          <torusGeometry args={[0.2, 0.032, 8, 24]} />
          <meshStandardMaterial color={c} emissive={c} emissiveIntensity={1.8} />
        </mesh>
        <mesh>
          <octahedronGeometry args={[0.085]} />
          <meshStandardMaterial color="#ffffff" emissive={c} emissiveIntensity={2.2} />
        </mesh>
      </>
    )

    return (
      <group>
        {Array.from({ length: slots }).map((_s, i) => (
          <group
            key={`burst-${i}`}
            visible={false}
            ref={(g: Group | null) => {
              groupRefs.current[i] = g
            }}
          >
            <group
              ref={(g: Group | null) => {
                highRefs.current[i] = g
              }}
            >
              {ring(highColor)}
            </group>
            <group
              ref={(g: Group | null) => {
                normalRefs.current[i] = g
              }}
            >
              {ring(color)}
            </group>
          </group>
        ))}
      </group>
    )
  },
)
HitBursts.displayName = 'HitBursts'
