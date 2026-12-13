import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // GitHub Pages（/plot-app/ の下）でもローカルでも動くように、相対パスで出力する
  base: './',
  server: {
    // Windows ではファイルの変更を取りこぼすことがあるので、定期的に確認する
    watch: { usePolling: true, interval: 300 },
  },
})
