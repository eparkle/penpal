# Penpal

Local-first digital whiteboard with an on-demand AI tutor. Draw practice work on a [tldraw](https://tldraw.dev) canvas, select a region (or the whole board), ask a question, and get a **Nudge** (hint) or **Explain** (full solution) in the side panel. Upload lecture PDFs and images as course context.

Nothing is sent to a model until you ask. The tutor never draws on the board.

## Stack

- **Client:** React + Vite + tldraw + KaTeX markdown
- **Server:** Node + Express + SQLite (`better-sqlite3`, FTS5)
- **Models:** Gemini via `@google/genai`, behind a provider interface (default **mock** for development)

## Quick start

```bash
cp .env.example .env
npm install
npm run dev
```

- App: http://127.0.0.1:5173  
- API: http://127.0.0.1:8787 (Vite proxies `/api`)

Both bind to `127.0.0.1` only. There is no login; the API key must not leave your machine.

### Production-style run

```bash
npm run build
npm start
```

Serves the built client from the same Express process on `HOST:PORT`.

## Environment

| Variable | Default | Notes |
|---|---|---|
| `PROVIDER` | `mock` | `mock` or `gemini` |
| `GEMINI_API_KEY` | — | Required for `PROVIDER=gemini`. Prefer a **paid-tier** Google key — free-tier prompts may be used for training. |
| `DEFAULT_MODEL` | `gemini-4-hydrogen` | UI-selectable; `gemini-4-neon` for higher quality |
| `PORT` / `HOST` | `8787` / `127.0.0.1` | Server bind |
| `CONTEXT_CHAR_BUDGET` | `100000` | Full lecture text if under budget; else FTS5 keyword pages |
| `THINKING_NUDGE` / `THINKING_EXPLAIN` | `medium` / `high` | `default` \| `minimal` \| `low` \| `medium` \| `high` |

Copy `.env.example` → `.env`. Never commit `.env`.

With the mock provider you can build and test the full flow without spending credits. Switch to Gemini when ready:

```bash
PROVIDER=gemini
GEMINI_API_KEY=your-paid-tier-key
```

Use the **Test** button in the header before asking real questions.

## How to use

1. Draw on the board (mouse is fine for v1).
2. Choose **Region** (drag a box), **Whole board**, or **No board**.
3. Pick **Nudge** or **Explain**, type a question, Send.
4. Inspect **What I read**; edit and re-ask if the transcription is wrong.
5. Upload PDFs/images under **Materials**; toggle “Use as context”.
6. Reopen past threads under **History**.
7. Use **Theme** in the header to follow the system, or lock Light / Dark. The choice is saved in this browser.

## Privacy

- Handwritten coursework and uploaded materials are sent to Google on every Gemini question.
- Use a paid-tier API key so prompts are not used for training.
- The server stays on localhost and never sends the API key to the browser.
- Local data lives under `data/` (SQLite, uploads, question images) — git-ignored.

## Known limits (v1)

- PDF context is **extracted text only** (scanned PDFs are sent as files, capped).
- Mouse handwriting accuracy varies; always check the reading block.
- No accounts, sync, or cloud.
- Local/Ollama models and smart-pen input are out of scope for v1.
- tldraw is free for local development; a commercial product needs a tldraw license (the canvas stays swappable).
- Dollar amounts in the UI are **estimates** from third-party price tables.

## Scripts

| Script | Purpose |
|---|---|
| `npm run dev` | API + Vite together |
| `npm run build` | Typecheck + client build + server compile |
| `npm start` | Run production server |
| `npm run typecheck` | TS only |
| `npm run test:api` | Mock SSE smoke against a running API |

## Layout

```
server/     Express routes, SQLite, prompts, providers
src/        React client (canvas seam + side panel)
data/       Runtime DB and files (git-ignored)
```
