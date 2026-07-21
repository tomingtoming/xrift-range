import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

/**
 * dev.tsx（HitBursts / ControllerRayHider の単体確認ハーネス）用の設定。
 * ライブラリ本体のビルドは vite.lib.config.ts。
 * ヘッドレス自動テストはlocalhostのhttpで足りる（secure context扱いでWebXR可）。
 */
export default defineConfig({
  server: {
    host: true,
    allowedHosts: true,
  },
  plugins: [react()],
  build: {
    target: 'esnext',
  },
})
