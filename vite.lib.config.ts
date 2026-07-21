import react from '@vitejs/plugin-react'
import path from 'path'
import { defineConfig } from 'vite'
import dts from 'vite-plugin-dts'

/**
 * ライブラリビルド（npmパッケージ `xrift-range` 本体）。
 * 依存は全てexternal＝実行時は消費側アプリのreact/three/@react-three/fiber/
 * @xrift/world-components/xrift-grabに乗る。
 */
export default defineConfig({
  publicDir: false,
  plugins: [
    react(),
    dts({
      insertTypesEntry: true,
      include: ['src'],
      exclude: ['src/dev.tsx'],
      outDir: 'lib',
    }),
  ],
  build: {
    outDir: 'lib',
    lib: {
      entry: path.resolve(__dirname, 'src/index.ts'),
      formats: ['es'],
      fileName: 'index',
    },
    rollupOptions: {
      external: [/^react($|\/)/, /^react-dom($|\/)/, /^three($|\/)/, /^@react-three\//, /^@xrift\//, /^xrift-grab($|\/)/],
    },
  },
})
