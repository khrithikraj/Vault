import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const DEFAULT_SITE_URL = 'https://vault-nu-tan.vercel.app'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const configuredUrl = env.VITE_SITE_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL
  const siteUrl = configuredUrl
    ? `${/^https?:\/\//.test(configuredUrl) ? '' : 'https://'}${configuredUrl}`.replace(/\/$/, '')
    : DEFAULT_SITE_URL
  let outputDir = resolve('dist')
  let isBuild = false

  return {
    define: {
      'import.meta.env.VITE_CANONICAL_SITE_URL': JSON.stringify(siteUrl ?? ''),
      'import.meta.env.VITE_APP_LINK_ORIGINS': JSON.stringify(env.VITE_APP_LINK_ORIGINS ?? ''),
      ...(mode === 'test' || mode === 'test-unconfigured'
        ? {
          'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(mode === 'test' ? 'https://test.supabase.co' : ''),
          'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify(mode === 'test' ? 'public-test-key' : ''),
        }
        : {}),
    },
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'vault-site-metadata',
        configResolved(config) {
          outputDir = resolve(config.root, config.build.outDir)
          isBuild = config.command === 'build'
        },
        transformIndexHtml(html) {
          return {
            html: html.split('/apple-touch-icon.png').join(`${siteUrl}/apple-touch-icon.png`),
            tags: [
              { tag: 'link', attrs: { rel: 'canonical', href: `${siteUrl}/` }, injectTo: 'head' },
              { tag: 'meta', attrs: { property: 'og:url', content: `${siteUrl}/` }, injectTo: 'head' },
            ],
          }
        },
        closeBundle() {
          if (!isBuild) return
          writeFileSync(
            resolve(outputDir, 'sitemap.xml'),
            `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${siteUrl}/</loc></url>\n</urlset>\n`,
          )
          writeFileSync(
            resolve(outputDir, 'robots.txt'),
            `User-agent: *\nAllow: /\n\nSitemap: ${siteUrl}/sitemap.xml\n`,
          )
        },
      },
    ],
    server: {
      // "old p/" is a leftover backup copy synced via OneDrive — its files get locked
      // intermittently, which crashes the watcher (EBUSY) if Vite tries to track them too.
      watch: {
        ignored: ['**/old p/**', '**/public/fonts/**'],
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            motion: ['motion'],
            supabase: ['@supabase/supabase-js'],
            pdfjs: ['pdfjs-dist'],
          },
        },
      },
    },
  }
})
