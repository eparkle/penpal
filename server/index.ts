import fs from 'node:fs'
import path from 'node:path'
import cors from 'cors'
import express from 'express'
import { config } from './config.js'
import { closeDb, initDb } from './db.js'
import { askRouter } from './routes/ask.js'
import { boardsRouter } from './routes/boards.js'
import { configRouter } from './routes/config.js'
import { documentsRouter } from './routes/documents.js'
import { threadsRouter } from './routes/threads.js'

initDb()

const app = express()
app.disable('x-powered-by')
app.use(
  cors({
    origin: [`http://127.0.0.1:5173`, `http://localhost:5173`, `http://127.0.0.1:4173`],
  }),
)
app.use(express.json({ limit: config.maxJsonBodyBytes }))

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, provider: config.provider })
})

app.use('/api', configRouter)
app.use('/api', boardsRouter)
app.use('/api', documentsRouter)
app.use('/api', threadsRouter)
app.use('/api', askRouter)

const clientDist = path.join(config.root, 'dist')
if (process.env.NODE_ENV === 'production' && fs.existsSync(clientDist)) {
  app.use(express.static(clientDist))
  app.get(/^(?!\/api).*/, (_req, res) => {
    res.sendFile(path.join(clientDist, 'index.html'))
  })
}

const server = app.listen(config.port, config.host, () => {
  console.log(
    `Board Tutor API on http://${config.host}:${config.port} (provider=${config.provider})`,
  )
})

function shutdown() {
  server.close(() => {
    closeDb()
    process.exit(0)
  })
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
