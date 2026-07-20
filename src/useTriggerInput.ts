import { useEffect, useRef } from 'react'
import type { MutableRefObject } from 'react'
import { useThree } from '@react-three/fiber'
import type { Hand } from 'xrift-grab'
import type { TriggerState } from './types'

/**
 * トリガー入力（DcPen方式）: VR=XRセッションのselectstart/end・
 * デスクトップ=マウス左ボタンを右手扱い。毎フレーム参照できるrefを返す。
 * seqは押下ごとに増える＝立ち上がり検出・「掴んだクリックで撃たない」判定に使う
 */
export function useTriggerInput(): MutableRefObject<Record<Hand, TriggerState>> {
  const gl = useThree((s) => s.gl)
  const input = useRef<Record<Hand, TriggerState>>({
    left: { down: false, seq: 0 },
    right: { down: false, seq: 0 },
  })

  useEffect(() => {
    const press = (hand: Hand) => {
      input.current[hand].down = true
      input.current[hand].seq += 1
    }
    const release = (hand: Hand) => {
      input.current[hand].down = false
    }
    const onPointerDown = (e: PointerEvent) => {
      if (e.button === 0) press('right')
    }
    const onPointerUp = (e: PointerEvent) => {
      if (e.button === 0) release('right')
    }
    window.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('pointerup', onPointerUp)

    const handOf = (e: XRInputSourceEvent): Hand | null =>
      e.inputSource.handedness === 'left' ? 'left' : e.inputSource.handedness === 'right' ? 'right' : null
    const onSelectStart = (e: XRInputSourceEvent) => {
      const h = handOf(e)
      if (h) press(h)
    }
    const onSelectEnd = (e: XRInputSourceEvent) => {
      const h = handOf(e)
      if (h) release(h)
    }
    let boundSession: XRSession | null = null
    const bindSession = () => {
      const session = gl.xr.getSession()
      if (!session || session === boundSession) return
      boundSession = session
      session.addEventListener('selectstart', onSelectStart)
      session.addEventListener('selectend', onSelectEnd)
    }
    const unbindSession = () => {
      if (!boundSession) return
      boundSession.removeEventListener('selectstart', onSelectStart)
      boundSession.removeEventListener('selectend', onSelectEnd)
      boundSession = null
      input.current.left.down = false
      input.current.right.down = false
    }
    gl.xr.addEventListener('sessionstart', bindSession)
    gl.xr.addEventListener('sessionend', unbindSession)
    bindSession()
    return () => {
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('pointerup', onPointerUp)
      gl.xr.removeEventListener('sessionstart', bindSession)
      gl.xr.removeEventListener('sessionend', unbindSession)
      unbindSession()
    }
  }, [gl])

  return input
}
