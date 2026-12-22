import { openPdf, PDF_ASSETS } from '../reader-pdf/pdf'
import { SAMPLE_JAPANESE, SAMPLE_WORDS, samplePdf } from '../reader-pdf/samplePdf'

/** Opens and draws the sample page. Returns what went wrong, or an empty list. */
export async function pdfProblems(): Promise<string[]> {
  const problems: string[] = []
  const task = openPdf(samplePdf())
  try {
    const page = await (await task.promise).getPage(1)
    const { items } = await page.getTextContent()
    const text = items.map((item) => ('str' in item ? item.str : '')).join(' ')
    if (!text.includes(SAMPLE_WORDS)) problems.push('the words on the page could not be read')
    if (!text.includes(SAMPLE_JAPANESE)) problems.push('the character maps did not load')

    const viewport = page.getViewport({ scale: 1 })
    const canvas = document.createElement('canvas')
    canvas.width = viewport.width
    canvas.height = viewport.height
    await page.render({ canvas, viewport }).promise
    const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
    let dark = 0
    for (let i = 0; i < pixels.length; i += 4) if (pixels[i] < 128) dark++
    if (dark < 200) problems.push('the page came out blank')
  } catch {
    problems.push('PDF.js did not start')
  } finally {
    await task.destroy()
  }

  // The sample has no scanned images, so check the files that draw them separately.
  const assets = {
    'the scanned page decoder': 'wasm/jbig2.wasm',
    'the image decoder': 'wasm/openjpeg.wasm',
    'the colour decoder': 'wasm/qcms_bg.wasm',
    'the font files': 'standard_fonts/LiberationSans-Regular.ttf',
  }
  for (const [name, path] of Object.entries(assets)) {
    const ok = await fetch(PDF_ASSETS + path).then(
      (response) => response.ok,
      () => false,
    )
    if (!ok) problems.push(`${name} did not load`)
  }
  return problems
}
