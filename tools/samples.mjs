import { strToU8, zipSync } from 'fflate'

// Original synthetic report. Draw the coastline and station track with PDF paths.
function report() {
  const ops = []
  const paint = (color, path) => ops.push(color + ' rg ' + path + ' f')
  const box = (x, y, w, h, c) => paint(c, [x, y, w, h, 're'].join(' '))
  const ink = '0.035 0.20 0.19',
    green = '0.0 0.44 0.33'
  const text = (x, y, size, label, color = ink, font = 'B') =>
    ops.push(
      color +
        ' rg BT /' +
        font +
        ' ' +
        size +
        ' Tf ' +
        x +
        ' ' +
        y +
        ' Td (' +
        label +
        ') Tj ET',
    )
  text(24, 466, 9, 'TIDELINE    /    FIELD NOTES', green)
  text(303, 466, 9, 'VOL. 08', green)
  box(24, 455, 312, 0.7, green)
  text(24, 413, 32, 'Coastal survey')
  text(25, 392, 12, 'North Pacific    /    Summer expedition', green, 'R')
  ops.push('q 24 180 312 190 re W n')
  box(24, 180, 312, 190, '0.77 0.91 0.87')
  ops.push(
    '1 0.83 0.44 rg 261 333 m 261 368 313 368 313 333 c 313 298 261 298 261 333 c f',
  )
  paint(
    '0.46 0.75 0.68',
    '24 285 m 103 360 l 141 329 l 156 335 l 239 259 l 24 238 l',
  )
  paint(
    '0.11 0.55 0.46',
    '24 345 m 60 327 l 79 305 l 107 299 l 156 255 l 24 245 l',
  )
  paint(
    '0.03 0.35 0.30',
    '336 327 m 300 315 l 279 295 l 265 299 l 214 259 l 336 240 l',
  )
  box(24, 179, 312, 92, '0.18 0.68 0.65')
  paint(
    '0.035 0.42 0.40',
    '24 284 m 106 277 93 262 210 236 c 313 212 224 190 336 191 c 336 179 l 24 179 l',
  )
  for (let i = 0; i < 13; i++)
    ops.push(
      '0.70 0.91 0.83 RG 0.55 w 24 ' +
        (268 - i * 6) +
        ' m 153 ' +
        (232 - i * 7) +
        ' 217 ' +
        (288 - i * 2) +
        ' 345 ' +
        (261 - i * 8) +
        ' c S',
    )
  paint(
    ink,
    '24 289 m 88 273 l 102 246 l 153 231 l 181 210 l 257 179 l 24 179 l',
  )
  ops.push('1 1 1 RG 1 w [3 4] 0 d 92 323 m 164 317 172 275 239 286 c S [] 0 d')
  for (const [x, y] of [
    [92, 323],
    [239, 286],
  ]) {
    box(x - 4, y - 4, 8, 8, '1 1 1')
    box(x - 2, y - 2, 4, 4, green)
  }
  text(36, 194, 8, '48.4 N   /   124.7 W', '1 1 1')
  ops.push('Q')
  text(24, 151, 10, 'OBSERVATIONS', green)
  const facts = [
    ['18.6', 'km surveyed'],
    ['12', 'stations'],
    ['4.2 m', 'tidal range'],
  ]
  for (let i = 0; i < 3; i++) {
    text(24 + i * 108, 111, 24, facts[i][0])
    text(24 + i * 108, 94, 10, facts[i][1], ink, 'R')
  }
  box(24, 71, 312, 0.5, '0.66 0.78 0.75')
  text(24, 48, 10, 'Flyfish field notes', green)
  text(24, 32, 9, 'Illustrative data   /   File Viewer for uni-app', ink, 'R')
  text(316, 32, 9, '01')
  const content = ops.join('\n') + '\n'
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 360 500] /Resources << /Font << /R 4 0 R /B 5 0 R >> >> /Contents 6 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
    '<< /Length ' + content.length + ' >>\nstream\n' + content + 'endstream',
  ]
  let pdf = '%PDF-1.4\n'
  const offsets = objects.map((object, i) => {
    const offset = pdf.length
    pdf += i + 1 + ' 0 obj\n' + object + '\nendobj\n'
    return String(offset).padStart(10, '0') + ' 00000 n \n'
  })
  return strToU8(
    pdf +
      'xref\n0 7\n0000000000 65535 f \n' +
      offsets.join('') +
      'trailer\n<< /Root 1 0 R /Size 7 >>\nstartxref\n' +
      pdf.length +
      '\n%%EOF\n',
  )
}

function notes() {
  const p = (label, size, color, bold = false) =>
    '<w:p><w:pPr><w:spacing w:after="180"/></w:pPr><w:r><w:rPr><w:sz w:val="' +
    size +
    '"/><w:color w:val="' +
    color +
    '"/>' +
    (bold ? '<w:b/>' : '') +
    '</w:rPr><w:t>' +
    label +
    '</w:t></w:r></w:p>'
  const body = [
    p('FIELD JOURNAL   /   08', 19, '00725C', true),
    p('A day on the coast', 39, '143932', true),
    p('Flyfish field notes', 24, '00725C', true),
    p('06:15    Low tide', 25, '143932', true),
    p(
      'We left the harbour before sunrise. By the time we reached the last buoy, the morning fog had cleared.',
      23,
      '354E4A',
    ),
    p('10:40    On the water', 25, '143932', true),
    p(
      'We followed the coast to the north and logged twelve stations. The final reading came in just as the wind turned.',
      23,
      '354E4A',
    ),
    p('SAMPLE DOCUMENT   /   FILE VIEWER', 16, '00725C', true),
  ].join('')
  return zipSync(
    {
      '[Content_Types].xml': strToU8(
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
      ),
      '_rels/.rels': strToU8(
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
      ),
      'word/document.xml': strToU8(
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
          body +
          '<w:sectPr><w:pgSz w:w="6600" w:h="9900"/><w:pgMar w:top="540" w:bottom="480" w:left="520" w:right="520"/></w:sectPr></w:body></w:document>',
      ),
    },
    { mtime: new Date(2020, 0, 1) },
  )
}
export const samples = () => ({ pdf: report(), docx: notes() })
