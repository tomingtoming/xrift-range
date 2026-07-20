import type { Hand } from 'xrift-grab'

/** トリガー入力の状態（VR=selectstart/end・デスクトップ=マウス左を右手扱い） */
export interface TriggerState {
  down: boolean
  seq: number
}

/** 武器の持ち主（QvPen/DcPen系のholder慣習） */
export interface Holder {
  id: string
  hand: Hand
}

/** グリップ解放でその場に浮かせた置き姿勢（mm精度に丸めて同期する想定） */
export interface PoseSnap {
  p: [number, number, number]
  q: [number, number, number, number]
}

/**
 * 弾の種類。
 * - bolt: 直進・境界で消える（光線銃）
 * - arc: 重力弾道・床壁に刺さって残る（矢・投擲物）
 */
export type ProjectileKind = 'bolt' | 'arc'

/** 弾が生存できる空間（ワールドのAABB） */
export interface Bounds {
  minX: number
  maxX: number
  minY: number
  maxY: number
  minZ: number
  maxZ: number
}

/**
 * 同期キーの名前空間ファクトリ。1ワールドに複数レンジを置くときはnsを変える。
 * 発射・命中などのイベント名は消費側で `${ns}:shot` のように組み立てる
 */
export const makeSyncKeys = (ns: string) => ({
  hold: (weaponId: string) => `${ns}:hold:${weaponId}`,
  pose: (weaponId: string) => `${ns}:pose:${weaponId}`,
  score: (userId: string) => `${ns}:score:${userId}`,
})

export const roundMm = (v: number): number => Math.round(v * 1000) / 1000
