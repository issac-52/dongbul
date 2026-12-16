import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
// base './' 라서 어느 경로에 올려도 동작한다(GitHub Pages 포함).
export default defineConfig({ base: './', plugins: [vue()] })
