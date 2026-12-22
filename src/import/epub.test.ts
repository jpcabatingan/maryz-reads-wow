import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { cleanChapter, readEpub, resolvePath } from './epub'

async function makeEpub(extra: Record<string, string> = {}) {
  const zip = new JSZip()
  const files = {
    'META-INF/container.xml':
      '<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/book.opf"/></rootfiles></container>',
    'OEBPS/book.opf': `<package xmlns="http://www.idpf.org/2007/opf" xmlns:dc="http://purl.org/dc/elements/1.1/">
      <metadata><dc:title>Test book</dc:title></metadata>
      <manifest><item id="b" href="text/two.xhtml"/><item id="a" href="text/one%20a.xhtml"/></manifest>
      <spine><itemref idref="a"/><itemref idref="b"/></spine></package>`,
    'OEBPS/text/one a.xhtml': '<html><body><p>First</p><img src="../images/p.png" alt="Pic"/></body></html>',
    'OEBPS/text/two.xhtml': '<html><body><p>Second</p><img src="gone.png"/></body></html>',
    'OEBPS/images/p.png': 'png',
    ...extra,
  }
  for (const [path, text] of Object.entries(files)) zip.file(path, text)
  return zip.generateAsync({ type: 'arraybuffer' })
}

describe('readEpub', () => {
  it('reads chapters in spine order and collects images', async () => {
    const book = await readEpub(await makeEpub())
    expect(book.title).toBe('Test book')
    expect(book.chapters.map((c) => c.path)).toEqual(['OEBPS/text/one a.xhtml', 'OEBPS/text/two.xhtml'])
    expect([...book.images.keys()]).toEqual(['OEBPS/images/p.png'])
    expect(book.missingImages).toEqual(['OEBPS/text/gone.png'])
  })

  const encryption = (algorithm: string) => ({
    'META-INF/encryption.xml': `<encryption xmlns:enc="http://www.w3.org/2001/04/xmlenc#"><enc:EncryptedData><enc:EncryptionMethod Algorithm="${algorithm}"/></enc:EncryptedData></encryption>`,
  })

  it('refuses copy-protected books but allows obfuscated fonts', async () => {
    const locked = await makeEpub(encryption('http://www.w3.org/2001/04/xmlenc#aes128-cbc'))
    await expect(readEpub(locked)).rejects.toThrow('copy-protected')
    const fonts = await makeEpub(encryption('http://www.idpf.org/2008/embedding'))
    expect((await readEpub(fonts)).chapters).toHaveLength(2)
  })

  it('explains a file that is not an EPUB', async () => {
    await expect(readEpub(new TextEncoder().encode('hello').buffer)).rejects.toThrow('not a readable EPUB')
  })
})

describe('cleanChapter', () => {
  it('removes scripts, handlers, styles, links and remote images', () => {
    const { html, imagePaths } = cleanChapter(
      `<body><script>x()</script><style>p{}</style><p onclick="x()" style="background:url(https://a.test/x)">Hi <a href="https://a.test">link</a></p>
       <img src="https://a.test/track.png"><img src="//a.test/t.png"><iframe src="https://a.test"></iframe></body>`,
      'a.xhtml',
    )
    expect(html).toContain('Hi')
    expect(html).not.toMatch(/script|style|onclick|a\.test|iframe/)
    expect(imagePaths).toEqual([])
  })

  it('turns an SVG cover into a normal image', () => {
    const { html, imagePaths } = cleanChapter(
      '<body><svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><image xlink:href="../cover.jpg"/></svg></body>',
      'OEBPS/text/cover.xhtml',
    )
    expect(imagePaths).toEqual(['OEBPS/cover.jpg'])
    expect(html).not.toContain('<svg')
  })
})

it('resolves paths relative to the chapter', () => {
  expect(resolvePath('OEBPS/text/one.xhtml', '../images/a%20b.png#x')).toBe('OEBPS/images/a b.png')
  expect(resolvePath('book.opf', './one.xhtml')).toBe('one.xhtml')
})
