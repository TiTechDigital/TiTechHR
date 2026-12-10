import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'titech-demo-entry',
      transformIndexHtml: {
        order: 'pre',
        handler(html) {
          return html
            .replace(
              /<!-- font family -->[\s\S]*?(?=<meta name="theme-color")/,
              ''
            )
            .replace('lang="en"', 'lang="it"')
            .replace(
              '<title>TiTech HRMS</title>',
              '<title>TiTech HRMS · Demo</title>'
            )
            .replace('/src/main.tsx', '/src/demo/main.tsx')
        },
      },
    },
  ],
  resolve: { alias: { '@': path.resolve(__dirname, './src') } },
  build: { outDir: 'dist-demo', emptyOutDir: true },
})
