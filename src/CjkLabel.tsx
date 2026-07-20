import { useEffect, useState } from 'react'
import { CanvasTexture, SRGBColorSpace } from 'three'

/**
 * CJK対応テキストラベル — 2Dキャンバスに描いてCanvasTextureで貼る。
 * drei Text（troika）の既定フォントはCJK字形を持たないが、キャンバスの
 * fillTextはブラウザのシステムフォントで描く＝日本語・絵文字も出る。
 * フォントファイルの同梱が不要なのがミソ。長すぎるテキストは「…」で切る
 */
export interface CjkLabelProps {
  text: string
  color: string
  /** 行の高さ（m） */
  height?: number
  /** 最大幅（m）。超える分は…詰め */
  maxWidth?: number
  /** アンカー位置。align='left'なら左端・'center'なら中心 */
  position: [number, number, number]
  align?: 'left' | 'center'
}

export const CjkLabel = ({ text, color, height = 0.085, maxWidth = 0.82, position, align = 'left' }: CjkLabelProps) => {
  const [tex, setTex] = useState<{ texture: CanvasTexture; aspect: number } | null>(null)

  useEffect(() => {
    const H = 128
    const PAD = 10
    const font = `600 ${H - PAD * 2}px "Noto Sans JP", "Hiragino Sans", "Yu Gothic UI", "Meiryo", sans-serif`
    const cv = document.createElement('canvas')
    const measure = cv.getContext('2d')
    if (!measure) return
    measure.font = font
    const maxPx = (maxWidth / height) * H
    let shown = text
    while (shown.length > 1 && measure.measureText(shown).width > maxPx - PAD * 2) {
      shown = `${shown.slice(0, -2)}…`
    }
    cv.width = Math.max(2, Math.ceil(measure.measureText(shown).width) + PAD * 2)
    cv.height = H
    const g = cv.getContext('2d')
    if (!g) return
    g.font = font // width変更でコンテキスト状態はリセットされる
    g.textBaseline = 'middle'
    g.shadowColor = 'rgba(0,0,0,0.55)'
    g.shadowBlur = 8
    g.fillStyle = color
    g.fillText(shown, PAD, H / 2 + 4)
    const texture = new CanvasTexture(cv)
    texture.colorSpace = SRGBColorSpace
    texture.anisotropy = 4
    setTex({ texture, aspect: cv.width / cv.height })
    return () => {
      texture.dispose()
    }
  }, [text, color, height, maxWidth])

  if (!tex) return null
  const w = height * tex.aspect
  const x = align === 'left' ? position[0] + w / 2 : position[0]
  return (
    <mesh position={[x, position[1], position[2]]}>
      <planeGeometry args={[w, height]} />
      <meshBasicMaterial map={tex.texture} transparent depthWrite={false} />
    </mesh>
  )
}
