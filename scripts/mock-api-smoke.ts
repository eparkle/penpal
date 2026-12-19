/**
 * Smoke-test the mock provider path against a running server (or starts nothing —
 * expects API at API_BASE, default http://127.0.0.1:8787).
 */
const base = process.env.API_BASE || 'http://127.0.0.1:8787'

async function json(path: string, init?: RequestInit) {
  const res = await fetch(`${base}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(`${init?.method || 'GET'} ${path} -> ${res.status} ${JSON.stringify(body)}`)
  }
  return body
}

async function readSse(path: string, body: unknown) {
  const res = await fetch(`${base}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok || !res.body) {
    throw new Error(`ask failed: ${res.status}`)
  }
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buf = ''
  const events: Array<{ event: string; data: unknown }> = []
  let currentEvent = 'message'
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buf += decoder.decode(value, { stream: true })
    const lines = buf.split('\n')
    buf = lines.pop() || ''
    for (const line of lines) {
      if (line.startsWith('event:')) currentEvent = line.slice(6).trim()
      else if (line.startsWith('data:')) {
        events.push({ event: currentEvent, data: JSON.parse(line.slice(5).trim()) })
        currentEvent = 'message'
      }
    }
  }
  return events
}

async function main() {
  const health = await json('/api/health')
  console.log('health', health)

  const cfg = await json('/api/config')
  console.log('config', {
    provider: cfg.provider,
    defaultModel: cfg.defaultModel,
    hasApiKey: cfg.hasApiKey,
  })

  const boards = await json('/api/boards')
  const boardId = boards.boards[0].id as string
  console.log('board', boardId)

  // Tiny 1x1 PNG
  const png =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

  const events = await readSse('/api/ask', {
    boardId,
    question: 'Am I applying F=ma correctly?',
    mode: 'nudge',
    region: { kind: 'region', x: 0, y: 0, w: 100, h: 80 },
    image: png,
    model: cfg.defaultModel,
  })

  const types = events.map((e) => e.event)
  console.log('sse events', types)
  if (!types.includes('meta') || !types.includes('delta') || !types.includes('done')) {
    throw new Error(`Missing expected SSE events: ${types.join(',')}`)
  }

  const deltas = events
    .filter((e) => e.event === 'delta')
    .map((e) => (e.data as { text: string }).text)
    .join('')
  if (!deltas.includes('<read>') || !/nudge/i.test(deltas)) {
    throw new Error('Mock answer missing <read> or nudge content')
  }

  const usage = await json('/api/usage')
  console.log('usage', usage)

  const test = await json('/api/test', {
    method: 'POST',
    body: JSON.stringify({ model: cfg.defaultModel }),
  })
  console.log('test', test)

  console.log('OK mock API smoke passed')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
