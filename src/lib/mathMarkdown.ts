/** Convert \( \) / \[ \] delimiters to $ / $$ forms before KaTeX. */
export function normalizeMathDelimiters(text: string): string {
  return text
    .replace(/\\\(([\s\S]*?)\\\)/g, (_m, inner: string) => `$${inner}$`)
    .replace(/\\\[([\s\S]*?)\\\]/g, (_m, inner: string) => `$$${inner}$$`)
}

export function splitReadBlock(content: string): {
  reading: string | null
  answer: string
  readingOpen: boolean
} {
  const openIdx = content.indexOf('<read>')
  if (openIdx === -1) {
    return { reading: null, answer: content, readingOpen: false }
  }
  const closeIdx = content.indexOf('</read>', openIdx)
  if (closeIdx === -1) {
    return {
      reading: content.slice(openIdx + 6),
      answer: content.slice(0, openIdx).trim(),
      readingOpen: true,
    }
  }
  return {
    reading: content.slice(openIdx + 6, closeIdx).trim(),
    answer: (content.slice(0, openIdx) + content.slice(closeIdx + 7)).trim(),
    readingOpen: false,
  }
}
