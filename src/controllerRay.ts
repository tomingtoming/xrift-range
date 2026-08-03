import type { Mesh, Object3D, Scene, WebGLRenderer } from 'three'
import type { Hand } from 'xrift-grab'

/**
 * XRiftホスト（@react-three/xr）が描くコントローラーのポインターレイを、
 * 武器を握っている手だけ非表示にする。VRで銃を構えたときレイが射線と紛らわしいため。
 *
 * ホスト実装依存の栞（2026-07-21 本番バンドル実測で確認した前提）:
 * - XRSpaceのグループには group.xrSpace === inputSource.targetRaySpace が生えている
 *   （新しめの版は userData.xrSpace も持つが、6.6.29には無いので照合はオブジェクト同一性だけに絞る）
 * - レイ本体はその配下の BoxGeometry メッシュ（PointerRayModel）。
 *   コントローラーGLBはBufferGeometry・テレポート弧はMeshLineGeometryなので衝突しない
 * - ホストは updatePointerRayModel で毎フレーム mesh.visible を上書きするため
 *   visible では消せない。layers はホストが触らない＝mask=0 で全カメラから外す
 * 前提が崩れて見つからないときは何もしない（安全側フォールバック）。
 */
export class ControllerRayHider {
  private mesh: Mesh | null = null
  private group: Object3D | null = null
  private savedMask = 1

  /** 毎フレーム呼ぶ。hand=null か非VRで元に戻す */
  update(gl: WebGLRenderer, scene: Scene, hand: Hand | null): void {
    const session = gl.xr.isPresenting ? gl.xr.getSession() : null
    if (!hand || !session) {
      this.restore()
      return
    }
    let raySpace: XRSpace | null = null
    for (const src of session.inputSources) {
      if (src.handedness === hand && src.targetRaySpace) {
        raySpace = src.targetRaySpace
        break
      }
    }
    if (!raySpace) {
      this.restore()
      return
    }
    // コントローラーのスリープ復帰等でホストがレイを作り直すのでキャッシュを検証する
    if (
      this.mesh &&
      (this.mesh.parent === null || (this.group as unknown as { xrSpace?: unknown })?.xrSpace !== raySpace)
    ) {
      this.restore()
    }
    if (!this.mesh) {
      const found = findRayMesh(scene, raySpace)
      if (!found) return
      this.group = found.group
      this.mesh = found.mesh
      // 複数のRangeWeaponが同じレイを順に受け持つと、先客がmask=0にした値を
      // savedMaskに拾って復元後もレイが消えっぱなしになる。0は既定の1に正規化する
      this.savedMask = found.mesh.layers.mask || 1
    }
    this.mesh.layers.mask = 0
  }

  /** 非表示を解除して元のlayersへ戻す。アンマウント時にも呼ぶ */
  restore(): void {
    if (this.mesh) this.mesh.layers.mask = this.savedMask
    this.mesh = null
    this.group = null
  }
}

function findRayMesh(scene: Scene, raySpace: XRSpace): { group: Object3D; mesh: Mesh } | null {
  let group: Object3D | null = null
  scene.traverse((o) => {
    if (group) return
    if ((o as unknown as { xrSpace?: unknown }).xrSpace === raySpace) group = o
  })
  if (!group) return null
  let mesh: Mesh | null = null
  ;(group as Object3D).traverse((o) => {
    if (mesh) return
    const m = o as Mesh
    if (m.isMesh && (m.geometry as { type?: string })?.type === 'BoxGeometry') mesh = m
  })
  return mesh ? { group, mesh } : null
}
