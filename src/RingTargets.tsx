import { Vector3 } from 'three'
import type { Group } from 'three'

/**
 * リング的（ブルズアイ）と的の運動・得点の道具箱。
 * 見た目コンポーネントは最小限＝ラベルや台座は消費側が足す。
 */

export interface TargetDef {
  tid: string
  base: [number, number, number]
  /** 的の半径 */
  r: number
  /** 得点倍率（移動的=2などに使う） */
  mult: number
  /** 往復運動。位相はDate.now()基準＝同期通信なしで全クライアントほぼ同じ位置に見える */
  motion?: { axis: 'x' | 'y' | 'z'; amp: number; periodS: number; phase?: number }
}

/** tSec = Date.now()/1000（壁時計。クライアント間でほぼ一致するのが狙い） */
export function targetPosAt(def: TargetDef, tSec: number, out: Vector3): Vector3 {
  out.set(def.base[0], def.base[1], def.base[2])
  const m = def.motion
  if (m) {
    const s = Math.sin(((tSec + (m.phase ?? 0)) / m.periodS) * Math.PI * 2) * m.amp
    if (m.axis === 'x') out.x += s
    else if (m.axis === 'y') out.y += s
    else out.z += s
  }
  return out
}

/** リング得点: 中心3割=10点・6.5割=5点・外周=3点 */
export function ringPoints(dist: number, def: TargetDef): number {
  if (dist <= def.r * 0.3) return 10
  if (dist <= def.r * 0.65) return 5
  return 3
}

const _ab = new Vector3()
const _ap = new Vector3()

/** 線分abと点pの最短距離。1フレームの移動を線分として判定する＝速い弾のトンネリング防止 */
export function segPointDist(a: Vector3, b: Vector3, p: Vector3): number {
  _ab.subVectors(b, a)
  _ap.subVectors(p, a)
  const len2 = _ab.lengthSq()
  const t = len2 > 1e-12 ? Math.min(1, Math.max(0, _ap.dot(_ab) / len2)) : 0
  _ap.copy(_ab).multiplyScalar(t).add(a)
  return _ap.distanceTo(p)
}

/** 命中→縮んで消える→復活で膨らむ、のスケール係数（毎フレーム呼ぶ） */
export function targetPopScale(hiddenAt: number | null, until: number | null, now: number): number {
  if (hiddenAt === null || until === null) return 1
  if (now < until) return Math.max(0.0001, 1 - (now - hiddenAt) / 0.22)
  return Math.min(1, (now - until) / 0.25)
}

export interface RingTargetDiscProps {
  def: TargetDef
  /** 面の法線方向（yaw回転・ラジアン）。既定0=+Z向き */
  rotationY?: number
  refCb?: (g: Group | null) => void
  /** 外周リング色（倍率的の識別などに） */
  outerColor?: string
  /** 的と一緒に動く追加装飾（倍率ラベル等） */
  children?: import('react').ReactNode
}

/**
 * 3重リングの的。シリンダー軸を法線に向け、少しずつ手前へずらしてZファイト回避。
 * 位置は毎フレームtargetPosAtで動かす想定＝refCbでGroupを取り、positionを書く
 */
export const RingTargetDisc = ({ def, rotationY = 0, refCb, outerColor = '#f5f0e6', children }: RingTargetDiscProps) => (
  <group ref={refCb} position={def.base} rotation={[0, rotationY, 0]}>
    {children}
    <group rotation={[Math.PI / 2, 0, 0]}>
      <mesh castShadow>
        <cylinderGeometry args={[def.r, def.r, 0.02, 24]} />
        <meshStandardMaterial color={outerColor} emissive={outerColor} emissiveIntensity={0.12} roughness={0.7} />
      </mesh>
      <mesh position={[0, 0.012, 0]}>
        <cylinderGeometry args={[def.r * 0.65, def.r * 0.65, 0.02, 24]} />
        <meshStandardMaterial color="#d9483b" emissive="#d9483b" emissiveIntensity={0.15} roughness={0.7} />
      </mesh>
      <mesh position={[0, 0.024, 0]}>
        <cylinderGeometry args={[def.r * 0.3, def.r * 0.3, 0.02, 16]} />
        <meshStandardMaterial color="#ffd23f" emissive="#ffd23f" emissiveIntensity={0.35} roughness={0.6} />
      </mesh>
    </group>
  </group>
)
