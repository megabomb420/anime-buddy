import fs from "fs"
import path from "path"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"
import { VitePWA } from "vite-plugin-pwa"
import { inspectAttr } from 'kimi-plugin-inspect-react'

function spaGithubPagesFallback() {
  return {
    name: "spa-github-pages-fallback",
    closeBundle() {
      const index = path.resolve(__dirname, "dist/index.html")
      if (!fs.existsSync(index)) return
      fs.copyFileSync(index, path.resolve(__dirname, "dist/404.html"))
      fs.writeFileSync(path.resolve(__dirname, "dist/.nojekyll"), "")
    },
  }
}

export default defineConfig({
  base: process.env.GITHUB_PAGES === "true" ? "/anime-buddy/" : "./",
  plugins: [
    inspectAttr(),
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["icon-180.png"],
      manifest: {
        name: "Anime Buddy",
        short_name: "Anime Buddy",
        description: "Your intelligent anime friend — discover anime that fit your taste.",
        theme_color: "#0b0b10",
        background_color: "#0b0b10",
        display: "standalone",
        orientation: "portrait",
        start_url: "./",
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png" },
          {
            src: "pwa-icon.svg",
            sizes: "any",
            type: "image/svg+xml",
            purpose: "any",
          },
        ],
      },
      workbox: {
        skipWaiting: true,
        clientsClaim: true,
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [
          {
            urlPattern: ({ request, url }) => request.destination === "image" &&
              url.hostname === "s4.anilist.co" && url.pathname.startsWith("/file/anilistcdn/media/anime/cover/"),
            handler: "CacheFirst",
            options: {
              cacheName: "anime-buddy-covers-v1",
              cacheableResponse: { statuses: [0, 200] },
              expiration: { maxEntries: 60, maxAgeSeconds: 14 * 86400, purgeOnQuotaError: true },
            },
          },
          {
            urlPattern: ({ url }) => url.pathname.endsWith("/version.json"),
            handler: "NetworkOnly",
          },
        ],
      },
    }),
    spaGithubPagesFallback(),
  ],
  server: {
    port: 3000,
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
