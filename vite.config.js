import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueJsx from '@vitejs/plugin-vue-jsx'
import tailwindcss from '@tailwindcss/vite'
import AutoImport from 'unplugin-auto-import/vite'
import Components from 'unplugin-vue-components/vite'
import { ArcoResolver } from 'unplugin-vue-components/resolvers'

const arcoResolver = ArcoResolver({ resolveIcons: true })
const arcoDesignResolver = (name) => {
  const normalizedName = /^Ar[A-Z]/.test(name) ? `A${name.slice(2)}` : name
  return arcoResolver.resolve(normalizedName)
}

const arcoStyleLayer = () => ({
  name: 'arco-style-layer',
  enforce: 'pre',
  transform(code, id) {
    const filePath = id.split('?', 1)[0]
    if (
      filePath.endsWith('.css') &&
      /node_modules[\\/]@arco-design[\\/]web-vue[\\/]/.test(filePath)
    ) {
      return {
        code: `@layer base, arco, utilities;\n@layer arco {\n${code}\n}`,
        map: null,
      }
    }
  },
})

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    vue(),
    arcoStyleLayer(),
    AutoImport({
      imports: ['vue', 'vue-router'],
    }),
    Components({
      dirs: ['src/components'],
      resolvers: [arcoDesignResolver],
    }),
    vueJsx(),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'vue',
              test: /node_modules[\\/](?:vue|@vue|vue-router)[\\/]/,
              priority: 30,
            },
            {
              name: 'pinia',
              test: /node_modules[\\/](?:pinia|pinia-plugin-persistedstate)[\\/]/,
              priority: 20,
            },
            {
              name: 'arco-design',
              test: /node_modules[\\/]@arco-design[\\/]/,
              priority: 10,
            },
          ],
        },
      },
    },
  },
  server: {
    port: 5555,
    open: true, // 启动时自动打开浏览器
  },
})
