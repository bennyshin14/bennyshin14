import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

/** Cross-origin isolation lets the WASM fallback use several CPU threads. */
const headers = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
}

export default defineConfig({
  // Relative URLs, so the build also works from a subfolder such as GitHub Pages.
  base: './',
  plugins: [react()],
  worker: { format: 'es' },
  server: { headers },
  preview: { headers },
  optimizeDeps: { exclude: ['onnxruntime-web'] },
})
