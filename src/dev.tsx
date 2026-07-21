/**
 * 開発ハーネス — HitBursts（視線正対ビルボード）と ControllerRayHider（レイ非表示）を
 * XRiftホスト相当の環境で単体確認する（本番ビルドには含まれない）。
 *
 * ホスト相当＝@react-three/xr のデフォルトコントローラー。XRift本番と同じ
 * PointerRayModel（target-ray-space配下のBoxGeometryレイ）が生えるので、
 * ControllerRayHiderの探索・非表示・復元をそのまま検証できる。
 *
 * `?xr` を付けて開くとWebXRエミュレータ(iwer)を注入する自動テストモード。
 * playwright等から window.__probe を叩く:
 *   __probe.enterVR()      … エミュレートVRセッション開始
 *   __probe.rayInfo()      … 各手のレイ（group/mesh/layers.mask/visible）診断
 *   __probe.hide('right')  … 右手のレイを消す（null で復元）
 *   __probe.spawn(x,y,z)   … その座標にヒットバーストを湧かせる
 *   __probe.camera         … カメラ移動（ビルボードの多角度スクリーンショット用）
 */
import { useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { XR, createXRStore } from '@react-three/xr'
import type { Mesh, Object3D } from 'three'
import { HitBursts } from './HitBursts'
import type { HitBurstsHandle } from './HitBursts'
import { ControllerRayHider } from './controllerRay'
import type { Hand } from 'xrift-grab'

// emulate:false 必須 — 既定の'localhost'だと@react-three/xrが@iwer/devuiを自動注入し、
// devui内蔵の古いthree.jsが本体threeのマテリアルを描画しようとして毎フレーム
// 「material.onBuild is not a function」で落ち、XRフレームループ全体が凍結する。
// エミュレーションは自前のiwer注入（?xr）だけに一本化する
const store = createXRStore({ emulate: false })

const Probe = ({ bursts }: { bursts: React.RefObject<HitBurstsHandle | null> }) => {
  const { gl, scene, camera } = useThree()
  const hider = useRef<ControllerRayHider | null>(null)
  if (hider.current === null) hider.current = new ControllerRayHider()
  const desired = useRef<Hand | null>(null)

  useFrame(() => hider.current?.update(gl, scene, desired.current))

  useEffect(() => {
    ;(window as unknown as Record<string, unknown>).__probe = {
      gl,
      scene,
      camera,
      store,
      enterVR: () => store.enterVR(),
      hide: (hand: Hand | null) => {
        desired.current = hand
      },
      spawn: (x: number, y: number, z: number, high = false) =>
        bursts.current?.spawn([x, y, z], { high, scale: 1.6 }),
      rayInfo: () => {
        const session = gl.xr.getSession()
        if (!session) return 'no session'
        const out: Record<string, unknown>[] = []
        for (const src of session.inputSources) {
          let group: Object3D | null = null
          scene.traverse((o) => {
            if (!group && (o as unknown as { xrSpace?: unknown }).xrSpace === src.targetRaySpace) group = o
          })
          let mesh: Mesh | null = null
          ;(group as Object3D | null)?.traverse((o) => {
            const m = o as Mesh
            if (!mesh && m.isMesh && (m.geometry as { type?: string })?.type === 'BoxGeometry') mesh = m
          })
          out.push({
            hand: src.handedness,
            group: group !== null,
            mesh: mesh !== null,
            mask: (mesh as Mesh | null)?.layers.mask,
            visible: (mesh as Mesh | null)?.visible,
          })
        }
        return out
      },
    }
  }, [gl, scene, camera, bursts])
  return null
}

/** ◎確認用: 一定間隔で同じ場所にバーストを湧かせ続ける（多角度スクショの静的ターゲット） */
const BurstFountain = ({ bursts }: { bursts: React.RefObject<HitBurstsHandle | null> }) => {
  const acc = useRef(0)
  const n = useRef(0)
  useFrame((_s, dt) => {
    acc.current += dt
    if (acc.current > 0.45) {
      acc.current = 0
      n.current += 1
      bursts.current?.spawn([0, 1.5, -2], { high: n.current % 2 === 0, scale: 1.6 })
    }
  })
  return null
}

const App = () => {
  const bursts = useRef<HitBurstsHandle>(null)
  return (
    <Canvas camera={{ position: [0, 1.6, 0.5] }}>
      <XR store={store}>
        <Probe bursts={bursts} />
        <BurstFountain bursts={bursts} />
        <HitBursts ref={bursts} color="#ff9a50" highColor="#ffd23f" />
        {/* 位置の基準物（バーストの湧き場所の下） */}
        <mesh position={[0, 1.1, -2]}>
          <boxGeometry args={[0.15, 0.15, 0.15]} />
          <meshStandardMaterial color="#5d8fe0" />
        </mesh>
        <ambientLight intensity={0.7} />
        <directionalLight position={[3, 5, 2]} intensity={1} />
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[10, 10]} />
          <meshStandardMaterial color="#2a2f3a" />
        </mesh>
        <gridHelper args={[10, 10, '#777777', '#444444']} position={[0, 0.001, 0]} />
      </XR>
    </Canvas>
  )
}

const boot = async () => {
  const xrTest = import.meta.env.DEV && new URLSearchParams(window.location.search).has('xr')
  if (xrTest) {
    const { XRDevice, metaQuest3 } = await import('iwer')
    const xrdevice = new XRDevice(metaQuest3)
    xrdevice.installRuntime({ forceInstall: true })
    ;(window as unknown as Record<string, unknown>).__xrdevice = xrdevice
  }
  const rootElement = document.getElementById('root')
  if (!rootElement) throw new Error('Root element not found')
  createRoot(rootElement).render(<App />)
}

void boot()
