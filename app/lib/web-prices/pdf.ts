// Only the extracted, editable lines stay in the browser. The server receives product IDs and prices.
export async function readPricePDF(file: File) {
  if (!/\.pdf$/i.test(file.name) || file.size > 12 * 1024 * 1024) throw Error('Selecciona un PDF de hasta 12 MB.')
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (!new TextDecoder().decode(bytes.slice(0, 8)).startsWith('%PDF-'))
    throw Error('El archivo no es un PDF válido.')
  const pdf = await import('pdfjs-dist')
  pdf.GlobalWorkerOptions.workerSrc = '/creative-review/pdf.worker.mjs'
  const job = pdf.getDocument({ data: bytes, stopAtErrors: true })
  try {
    const doc = await job.promise
    if (doc.numPages > 50) throw Error('Divide la lista en documentos de hasta 50 páginas.')
    const lines: string[] = [],
      empty: number[] = []
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n)
      const words = (await page.getTextContent()).items
        .flatMap((t) =>
          'str' in t && t.str.trim() ? [{ x: t.transform[4], y: t.transform[5], text: t.str.trim() }] : [],
        )
        .sort((a, b) => b.y - a.y)
      if (!words.length) empty.push(n)
      let row: typeof words = []
      const flush = () => {
        if (row.length)
          lines.push(
            row
              .sort((a, b) => a.x - b.x)
              .map((t) => t.text)
              .join(' '),
          )
        row = []
      }
      for (const w of words) {
        if (row.length && Math.abs(w.y - row[0].y) > 3) flush()
        row.push(w)
      }
      flush()
      page.cleanup()
      if (lines.length > 1200 || lines.join('').length > 80000)
        throw Error('Divide el PDF en listas más pequeñas.')
    }
    if (!lines.length)
      throw Error(
        'No encontré texto seleccionable en el PDF. Usa un PDF con texto o escribe el producto y su precio.',
      )
    return { text: lines.join('\n'), empty }
  } finally {
    await job.destroy()
  }
}
