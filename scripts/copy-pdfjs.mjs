// PDF.js fetches these at run time, so they must be served by the app and cached for offline use.
import { cpSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'

const from = 'node_modules/pdfjs-dist'
const to = 'public/pdfjs'

rmSync(to, { recursive: true, force: true })
for (const [dir, keep] of [
  ['cmaps', /\.bcmap$/],
  ['standard_fonts', /\.(pfb|ttf)$/],
  ['wasm', /^(jbig2|openjpeg|qcms_bg)\.wasm$/],
  ['iccs', /\.icc$/],
]) {
  mkdirSync(join(to, dir), { recursive: true })
  for (const file of readdirSync(join(from, dir))) {
    if (keep.test(file)) cpSync(join(from, dir, file), join(to, dir, file))
  }
}
