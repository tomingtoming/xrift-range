import { Quaternion, Vector3 } from 'three'
import type { Bounds, ProjectileKind } from './types'

/** 弾モデルの前方はローカル-Z（three視覚系の慣例に合わせる） */
export const PROJ_FORWARD = new Vector3(0, 0, -1)

export interface Projectile {
  active: boolean
  kind: ProjectileKind
  /** 自分が撃った弾＝命中判定と得点を行う。リモート再現弾は見た目だけ */
  scoring: boolean
  pos: Vector3
  prev: Vector3
  vel: Vector3
  quat: Quaternion
  bornAt: number
  /** arc弾が床・壁に刺さった時刻（null=飛行中） */
  stuckAt: number | null
}

export interface ProjectileConfig {
  /** bolt弾の寿命（秒） */
  boltLifeS: number
  /** arc弾の寿命（秒） */
  arcLifeS: number
  /** arc弾が刺さって残る時間（秒） */
  stickS: number
  gravity: number
  poolSize: number
}

const DEFAULTS: ProjectileConfig = {
  boltLifeS: 1.5,
  arcLifeS: 6,
  stickS: 4,
  gravity: 9.8,
  poolSize: 24,
}

const _dir = new Vector3()

/**
 * 弾のプール＋弾道積分。rapierは使わない＝弾は小さく速く寿命が短いので、
 * スイープ線分判定の手書きシミュレーションのほうが確実で安い。
 * 命中判定は呼び出し側のcollideコールバック（的の位置と状態を知っている）に委ねる。
 */
export class ProjectileStore {
  readonly pool: Projectile[]
  private readonly bounds: Bounds
  private readonly cfg: ProjectileConfig

  constructor(bounds: Bounds, config?: Partial<ProjectileConfig>) {
    this.bounds = bounds
    this.cfg = { ...DEFAULTS, ...config }
    this.pool = Array.from({ length: this.cfg.poolSize }, () => ({
      active: false,
      kind: 'bolt' as ProjectileKind,
      scoring: false,
      pos: new Vector3(),
      prev: new Vector3(),
      vel: new Vector3(),
      quat: new Quaternion(),
      bornAt: 0,
      stuckAt: null,
    }))
  }

  spawn(kind: ProjectileKind, scoring: boolean, origin: Vector3, dir: Vector3, speed: number, now: number): void {
    // 空きが無ければ最古の弾を再利用（乱射でも破綻しない）
    let slot = this.pool.find((p) => !p.active)
    if (!slot) slot = this.pool.reduce((a, b) => (a.bornAt <= b.bornAt ? a : b))
    slot.active = true
    slot.kind = kind
    slot.scoring = scoring
    slot.pos.copy(origin)
    slot.prev.copy(origin)
    _dir.copy(dir).normalize()
    slot.vel.copy(_dir).multiplyScalar(speed)
    slot.quat.setFromUnitVectors(PROJ_FORWARD, _dir)
    slot.bornAt = now
    slot.stuckAt = null
  }

  /** dt積分。collideがtrueを返した弾は消える */
  step(dt: number, now: number, collide: (p: Projectile) => boolean): void {
    const { boltLifeS, arcLifeS, stickS, gravity } = this.cfg
    for (const p of this.pool) {
      if (!p.active) continue
      if (p.stuckAt !== null) {
        if (now - p.stuckAt > stickS) p.active = false
        continue
      }
      if (now - p.bornAt > (p.kind === 'arc' ? arcLifeS : boltLifeS)) {
        p.active = false
        continue
      }
      p.prev.copy(p.pos)
      if (p.kind === 'arc') p.vel.y -= gravity * dt
      p.pos.addScaledVector(p.vel, dt)
      // arc弾は弾道に沿って向きを変える（遅い弾の醍醐味＝放物線が見える）
      if (p.vel.lengthSq() > 1e-6) p.quat.setFromUnitVectors(PROJ_FORWARD, _dir.copy(p.vel).normalize())
      if (collide(p)) {
        p.active = false
        continue
      }
      // 境界: arc弾は刺さって留まり、bolt弾は消える
      const b = this.bounds
      const out =
        p.pos.x < b.minX || p.pos.x > b.maxX || p.pos.y < b.minY || p.pos.y > b.maxY || p.pos.z < b.minZ || p.pos.z > b.maxZ
      if (out) {
        if (p.kind === 'arc') {
          p.pos.copy(p.prev)
          p.stuckAt = now
        } else {
          p.active = false
        }
      }
    }
  }
}
