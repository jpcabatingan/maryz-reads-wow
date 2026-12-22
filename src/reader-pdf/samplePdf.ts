export const SAMPLE_WORDS = 'Reading works offline'
export const SAMPLE_JAPANESE = '日本'

/**
 * A one-page PDF that does not embed its fonts. Opening it makes PDF.js load its own
 * font files and a character map, which are the parts most likely to be missing offline.
 */
export function samplePdf(): Uint8Array<ArrayBuffer> {
  const lines = [
    SAMPLE_WORDS,
    'Press and hold a word, then drag to select more of this page.',
    'Try it with a finger first, and then with the S Pen.',
    'The words you select should appear under the page.',
  ]
  const content = [
    'BT /F1 22 Tf 48 330 Td 0 -34 TD',
    ...lines.map((line, i) => `${i === 1 ? '/F1 13 Tf 0 -26 TD ' : ''}(${line}) Tj T*`),
    '/F2 22 Tf 0 -20 Td <93FA967B> Tj',
    'ET',
  ].join('\n')

  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 480 360] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Font /Subtype /Type0 /BaseFont /MS-Gothic /Encoding /90ms-RKSJ-H /DescendantFonts [7 0 R] >>',
    '<< /Type /Font /Subtype /CIDFontType2 /BaseFont /MS-Gothic /CIDSystemInfo << /Registry (Adobe) /Ordering (Japan1) /Supplement 2 >> /DW 1000 /FontDescriptor 8 0 R >>',
    '<< /Type /FontDescriptor /FontName /MS-Gothic /Flags 4 /FontBBox [0 -136 1000 859] /ItalicAngle 0 /Ascent 859 /Descent -140 /CapHeight 769 /StemV 78 >>',
  ]

  let pdf = '%PDF-1.4\n'
  const offsets = objects.map((body, i) => {
    const offset = pdf.length
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`
    return offset
  })
  const xref = pdf.length
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  pdf += offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`
  return new TextEncoder().encode(pdf) as Uint8Array<ArrayBuffer>
}
