# RAG Document Chat

Chat with your own documents using **semantic search** and **AI generation** — entirely local, entirely free.

Upload any document, ask questions in plain English, and get grounded answers with source citations. Built with Python (FAISS + sentence-transformers), Node.js (Express), and Groq (Llama 3.3 70B).

---

## How It Works

```
Upload document
      ↓
Python chunks text into 1400-char pieces (200-char overlap)
      ↓
sentence-transformers embeds each chunk → 384-dim vector
      ↓
FAISS stores vectors to disk (index.faiss + chunks.json)

── at query time ──────────────────────────────────────────

You ask a question
      ↓
Python embeds the question → same 384-dim vector space
      ↓
FAISS finds top 5 semantically similar chunks (L2 distance)
      ↓
Chunks injected as context into Groq system prompt
      ↓
Llama 3.3 70B generates a grounded answer
      ↓
Answer displayed in chat UI with source file tags
```

**Why semantic search?** Unlike keyword matching, FAISS finds meaning — not just matching words. Asking about "heart attack" will find chunks about "cardiac arrest" because the vectors are close in meaning even though no words overlap.

---

## Architecture

Two local servers + one cloud API:

| Layer | Technology | Port | Role |
|-------|-----------|------|------|
| Browser | HTML · CSS · Vanilla JS | — | File upload, chat UI |
| Node.js | Express.js | :3000 | Serves frontend, secure API proxy |
| Python | FastAPI · FAISS · sentence-transformers | :8000 | Embeddings + vector search |
| Cloud | Groq / Llama 3.3 70B | HTTPS | Language generation |

---

## Prerequisites

- [Node.js](https://nodejs.org) v18 or higher
- [Python](https://python.org) 3.9 or higher
- A free [Groq API key](https://console.groq.com)

---

## Setup

### 1. Install Node dependencies
```bash
npm install
```

### 2. Set up Python environment
```bash
cd python
python -m venv venv

# Windows
venv\Scripts\activate

# Mac / Linux
source venv/bin/activate

pip install -r requirements.txt
cd ..
```

> First-time `pip install` downloads the embedding model (~90MB). This only happens once.

### 3. Add your API key
```bash
# Windows
copy .env.example .env

# Mac / Linux
cp .env.example .env
```

Open `.env` and add your Groq key:
```
GROQ_API_KEY=your-key-here
PORT=3000
```

Get a free key at [console.groq.com](https://console.groq.com) → API Keys → Create API key.

---

## Running the App

You need **two terminals** open at the same time.

**Terminal 1 — Python server (embeddings + FAISS)**
```bash
cd python
venv\Scripts\activate     # Windows
source venv/bin/activate  # Mac / Linux
python main.py
```

**Terminal 2 — Node.js server (frontend + Groq)**
```bash
npm start
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## Supported File Types

Convert PDFs to `.txt` first using [Google Docs](https://docs.google.com) or [smallpdf.com](https://smallpdf.com/pdf-to-text) for best results — the browser's FileReader reads the text layer only.

| Extension | Notes |
|-----------|-------|
| `.txt` `.md` `.csv` | Best — plain text, reads perfectly |
| `.js` `.ts` `.py` `.json` `.html` `.css` | Code files, works great |
| `.pdf` | Only if it has a readable text layer (not scanned) |

---

## Persistence

Documents survive restarts. The Python server saves two files after every upload:

```
python/storage/
├── index.faiss     ← binary vector index (all embeddings)
└── chunks.json     ← raw chunk text + source filenames
```

On startup, these are loaded back into memory automatically. The browser calls `/api/docs-list` on page load and restores the sidebar — no need to re-upload after a restart.

---

## Project Structure

```
rag-app/
├── server.js               ← Node.js server — proxy + API key security
├── package.json
├── .env                    ← Your Groq API key (never commit this)
├── .env.example            ← Template
├── .gitignore
├── public/
│   ├── index.html          ← App shell
│   ├── style.css           ← Styles (light + dark mode)
│   └── rag.js              ← Upload, retrieval, chat logic
└── python/
    ├── main.py             ← FastAPI server — chunking, embeddings, FAISS
    ├── requirements.txt
    └── storage/            ← Auto-created on first upload
        ├── index.faiss
        └── chunks.json
```

---

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `GROQ_API_KEY` | — | Required. Free at console.groq.com |
| `PORT` | `3000` | Node.js server port |
| `PYTHON_URL` | `http://localhost:8000` | Python server URL |

---

## What NOT to commit to GitHub

```
node_modules/     ← recreated by npm install
.env              ← contains your API key
python/venv/      ← recreated by pip install
python/storage/   ← binary index files, regenerated on upload
```

All of these are already in `.gitignore`.

---

## Upgrade Path

| Current | Upgrade |
|---------|---------|
| Fixed 1400-char chunking | Sentence-aware splitting with NLTK or spaCy |
| FAISS flat index (in-memory) | ChromaDB or Pinecone for multi-user cloud storage |
| Fixed top-5 retrieval | Dynamic K or cross-encoder re-ranking |
| Browser FileReader for PDFs | PyMuPDF or pdfplumber in Python for proper PDF parsing |
