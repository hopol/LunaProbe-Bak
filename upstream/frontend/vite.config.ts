import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from 'vite-plugin-pwa'; // 导入 PWA 插件

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    // 添加 PWA 插件配置
    VitePWA({
      registerType: 'autoUpdate', // 自动更新 Service Worker
      injectRegister: 'auto', // 自动注入注册 Service Worker 的代码
      workbox: {
        // 国旗 SVG 按需加载，站点图标由 includeAssets 预缓存。
        globPatterns: ['**/*.{js,css,html,ico,png,webmanifest}']
      },
      // 包含在 public 目录中的其他需要缓存的资源
      includeAssets: ['logo.svg', 'favicon.svg', 'apple-touch-icon.png'],
      // PWA 应用清单配置
      manifest: {
        name: 'LunaProbe · 月探',
        short_name: 'LunaProbe',
        lang: 'zh-CN',
        description: '监控网站可用性与服务器资源，接收告警并分享服务状态。',
        theme_color: '#060c13',
        background_color: '#060c13',
        display: 'standalone',
        scope: '/',
        start_url: '/',
        icons: [
          {
            src: 'android-chrome-192x192.png',
            sizes: '192x192',
            type: 'image/png'
          },
          {
            src: 'android-chrome-512x512.png',
            sizes: '512x512',
            type: 'image/png'
          },
          {
            src: 'android-chrome-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable' // 添加 'maskable' 图标, 优化 Android 上的显示效果
          }
        ]
      }
    })
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"), // __dirname 指向 vite.config.ts 文件所在的目录
    },
  },
  build: {
    rollupOptions: {
      external: [],
      output: {
        manualChunks: {
          // 将 lucide-react 图标单独打包
          'lucide-icons': ['lucide-react'],
          // 将主要的 React 相关库打包
          'react-vendor': ['react', 'react-dom', 'react-router-dom'],
          // 将 UI 组件库打包
          'ui-vendor': ['@radix-ui/react-dialog', '@radix-ui/react-dropdown-menu', '@radix-ui/react-select'],
        },
      },
      // 限制并发处理的文件数量
      maxParallelFileOps: 3,
    },
    commonjsOptions: {
      include: [/node_modules/],
    },
    // 增加文件监听限制
    chunkSizeWarningLimit: 1000,
    // 使用 esbuild 进行压缩（更快）
    minify: 'esbuild',
    // 减少构建时的内存使用
    target: 'esnext',
    sourcemap: false,
  },
  server: {
    proxy: {
      "/api": {
        target: "http://localhost:8787",
        changeOrigin: true,
        ws: true,
        rewriteWsOrigin: true,
        // 如果后端 API 不包含 /api 前缀，可以重写路径
        // rewrite: (path) => path.replace(/^\/api/, '')
      },
      // 如果需要代理其他路径，可以添加更多配置
    },
    // 如果需要指定前端开发服务器端口
    port: 5173,
  },
});
