// The legacy build includes fallbacks for browsers slightly behind the newest Chrome.
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

export const PDF_ASSETS = `${import.meta.env.BASE_URL}pdfjs/`

export function openPdf(data: Uint8Array) {
  return pdfjs.getDocument({
    data,
    cMapUrl: `${PDF_ASSETS}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${PDF_ASSETS}standard_fonts/`,
    wasmUrl: `${PDF_ASSETS}wasm/`,
    iccUrl: `${PDF_ASSETS}iccs/`,
    // Use the bundled fonts, so a page looks the same on both devices.
    useSystemFonts: false,
  })
}

export const { TextLayer } = pdfjs
export type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist'
