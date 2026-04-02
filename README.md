# RAG Document Chat

Chat with your own documents locally using Claude. Upload PDFs, Markdown files, code, CSVs, and more — then ask questions in natural language.

## Quick Start

### 1. Prerequisites
- [Node.js](https://nodejs.org) v18 or higher
- An [Anthropic API key](https://console.anthropic.com)

### 2. Setup

```bash
# Clone / open this folder in VS Code, then:
npm install
```

### 3. Add your API key

```bash
cp .env.example .env
```

Open `.env` and replace the placeholder with your real key:
```
ANTHROPIC_API_KEY=sk-ant-your-real-key-here
```

### 4. Run

```bash
npm start
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

For auto-reload during development:
```bash
npm run dev
```

---

## How It Works

```
Upload file → extract text → chunk into ~1400-char pieces
                                        ↓
User asks question → keyword-score chunks → pick top 5
                                        ↓
           Send context + question to Claude API
                                        ↓
                    Stream answer back to chat UI
```

1. **Chunking** — documents are split into overlapping 1400-character chunks (200-char overlap) so long documents fit within the context window.
2. **Retrieval** — a simple TF-style keyword scorer picks the most relevant chunks for each query.
3. **Generation** — the top chunks are injected into the system prompt alongside the conversation history.

## Supported File Types

| Extension | Notes |
|-----------|-------|
| `.txt` `.md` `.csv` | Plain text, read directly |
| `.js` `.ts` `.py` `.html` `.css` `.json` | Code files |
| `.pdf` | Text layer extracted by the browser's FileReader API |

## Project Structure

```
rag-app/
├── server.js          ← Express server + Anthropic proxy
├── package.json
├── .env               ← Your API key (never commit this)
├── .env.example       ← Template
└── public/
    ├── index.html     ← App shell
    ├── style.css      ← Styles (light + dark mode)
    └── rag.js         ← Chunking, retrieval & chat logic
```

## Upgrading Retrieval

The current retriever uses keyword matching. To upgrade to semantic search:

1. Add `npm install openai` (or use Anthropic's embedding API)
2. On upload, embed each chunk → store vectors in memory
3. On query, embed the question → cosine-similarity against all chunks → pick top-K

This gives much better results for paraphrased questions.

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `ANTHROPIC_API_KEY` | — | Required. Your Anthropic API key. |
| `PORT` | `3000` | Port to run the server on. |
