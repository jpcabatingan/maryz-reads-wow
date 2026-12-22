import DOMPurify from 'dompurify'
import JSZip from 'jszip'

export interface EpubBook {
  title: string
  chapters: { path: string; html: string }[]
  /** Images by their path inside the EPUB. Chapter HTML refers to them with data-src. */
  images: Map<string, Blob>
  missingImages: string[]
}

const IMAGE_TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
}

// Obfuscated fonts are listed in encryption.xml too, but they are not copy protection.
const FONT_OBFUSCATION = ['http://www.idpf.org/2008/embedding', 'http://ns.adobe.com/pdf/enc#RC']

export function resolvePath(fromFile: string, href: string): string {
  const parts = fromFile.split('/').slice(0, -1)
  for (const part of decode(href.split(/[?#]/)[0]).split('/')) {
    if (part === '..') parts.pop()
    else if (part && part !== '.') parts.push(part)
  }
  return parts.join('/')
}

function decode(text: string): string {
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}

function parseXml(text: string, name: string): Document {
  const doc = new DOMParser().parseFromString(text, 'application/xml')
  if (doc.getElementsByTagName('parsererror').length) throw new Error(`${name} in this EPUB is damaged.`)
  return doc
}

const byName = (doc: Document, name: string) => Array.from(doc.getElementsByTagNameNS('*', name))

export async function readEpub(file: Blob | ArrayBuffer): Promise<EpubBook> {
  let zip: JSZip
  try {
    zip = await JSZip.loadAsync(file)
  } catch {
    throw new Error('This file is not a readable EPUB. Try downloading it again.')
  }
  const text = async (path: string) => {
    const entry = zip.file(path)
    if (!entry) throw new Error(`This EPUB is missing ${path}.`)
    return entry.async('string')
  }

  if (zip.file('META-INF/encryption.xml')) {
    const methods = byName(parseXml(await text('META-INF/encryption.xml'), 'encryption.xml'), 'EncryptionMethod')
    if (methods.some((m) => !FONT_OBFUSCATION.includes(m.getAttribute('Algorithm') ?? ''))) {
      throw new Error('This EPUB is copy-protected, so it cannot be opened here.')
    }
  }

  const container = parseXml(await text('META-INF/container.xml'), 'container.xml')
  const opfPath = byName(container, 'rootfile')[0]?.getAttribute('full-path')
  if (!opfPath) throw new Error('This EPUB does not say where its contents are.')
  const opf = parseXml(await text(opfPath), 'The contents list')

  const manifest = new Map<string, string>()
  for (const item of byName(opf, 'item')) {
    manifest.set(item.getAttribute('id') ?? '', resolvePath(opfPath, item.getAttribute('href') ?? ''))
  }

  const book: EpubBook = {
    title: byName(opf, 'title')[0]?.textContent?.trim() || 'Untitled book',
    chapters: [],
    images: new Map(),
    missingImages: [],
  }

  for (const ref of byName(opf, 'itemref')) {
    const path = manifest.get(ref.getAttribute('idref') ?? '')
    if (!path) continue
    const { html, imagePaths } = cleanChapter(await text(path), path)
    for (const imagePath of imagePaths) {
      if (book.images.has(imagePath)) continue
      const entry = zip.file(imagePath)
      const type = IMAGE_TYPES[imagePath.split('.').pop()?.toLowerCase() ?? '']
      if (entry && type) book.images.set(imagePath, new Blob([await entry.async('arraybuffer')], { type }))
      else book.missingImages.push(imagePath)
    }
    book.chapters.push({ path, html })
  }
  if (!book.chapters.length) throw new Error('This EPUB has no chapters to show.')
  return book
}

/**
 * Removes scripts, styles and anything that would load from the internet.
 * Image sources move to data-src, so the reader decides when to load them from the book.
 */
export function cleanChapter(source: string, path: string): { html: string; imagePaths: string[] } {
  const clean = DOMPurify.sanitize(source, {
    RETURN_DOM: true,
    FORBID_TAGS: ['style', 'link', 'form', 'input', 'button', 'audio', 'video', 'iframe'],
    FORBID_ATTR: ['style', 'srcset', 'background'],
  })
  const body = clean as HTMLElement
  const imagePaths: string[] = []

  for (const image of Array.from(body.querySelectorAll('img, image'))) {
    const src = image.getAttribute('src') ?? image.getAttribute('href') ?? image.getAttribute('xlink:href') ?? ''
    const img = document.createElement('img')
    img.alt = image.getAttribute('alt') ?? ''
    if (src && !/^[a-z][a-z0-9+.-]*:|^\/\//i.test(src)) {
      const imagePath = resolvePath(path, src)
      img.dataset.src = imagePath
      imagePaths.push(imagePath)
    }
    // Covers are often an <image> inside an <svg>, which a plain <img> replaces.
    const svg = image.closest('svg')
    ;(svg ?? image).replaceWith(img)
  }
  for (const element of Array.from(body.querySelectorAll('a[href]'))) element.removeAttribute('href')
  for (const element of Array.from(body.querySelectorAll('[src]'))) element.removeAttribute('src')

  return { html: body.innerHTML, imagePaths }
}
