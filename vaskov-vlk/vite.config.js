import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  build: {
    target: ['es2020', 'chrome114', 'safari16'],
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three')) return 'three'
        }
      }
    }
  }
})
