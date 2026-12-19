import fs from 'node:fs/promises'

export interface ExtractedPage {
  pageNumber: number
  text: string
}

export async function extractPdfText(filePath: string): Promise<{
  pages: ExtractedPage[]
  pageCount: number
}> {
  // pdfjs-dist v5+ Node entry
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const data = new Uint8Array(await fs.readFile(filePath))
  const loadingTask = pdfjs.getDocument({ data, useSystemFonts: true })
  try {
    const doc = await loadingTask.promise
    const pages: ExtractedPage[] = []
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i)
      const content = await page.getTextContent()
      const text = content.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim()
      pages.push({ pageNumber: i, text })
    }
    return { pages, pageCount: doc.numPages }
  } finally {
    await loadingTask.destroy()
  }
}
