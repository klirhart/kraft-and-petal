#!/usr/bin/env node
/*
 * Cloudflare Workers can keep a stale dist/_redirects from an earlier deploy
 * when Wrangler reports "No updated asset files to upload". Rewrite redirects
 * and touch a bust file after every Vite build so the next wrangler deploy
 * always uploads a safe replacement.
 */
import { writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const dist = join(process.cwd(), 'dist')
if (!existsSync(dist)) {
  console.error('prepare-cf-assets: dist/ missing — run vite build first')
  process.exit(1)
}

writeFileSync(
  join(dist, '_redirects'),
  '# SPA fallback is wrangler not_found_handling. Do not add /* /index.html 200.\n',
  'utf8',
)
writeFileSync(join(dist, '.cf-bust'), `${Date.now()}\n`, 'utf8')
console.log('prepare-cf-assets: wrote dist/_redirects and dist/.cf-bust')
