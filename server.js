require('dotenv').config();

const express = require('express');
const path    = require('path');

const app         = express();
const PORT        = process.env.PORT        || 3000;
const PYTHON_URL  = process.env.PYTHON_URL  || 'http://localhost:8000';

app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// ── Health ────────────────────────────────────
app.get('/api/health', async (req, res) => {
  try {
    const r = await fetch(`${PYTHON_URL}/health`);
    const d = await r.json();
    res.json({ ok: true, groqKeySet: !!process.env.GROQ_API_KEY, python: d });
  } catch {
    res.json({ ok: false, error: 'Python server not reachable' });
  }
});

// ── Ingest — forward doc text to Python ───────
app.post('/api/ingest', async (req, res) => {
  const { doc_name, text } = req.body;
  if (!doc_name || !text) {
    return res.status(400).json({ error: 'doc_name and text are required' });
  }
  try {
    const r = await fetch(`${PYTHON_URL}/ingest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ doc_name, text })
    });
    const d = await r.json();
    res.json(d);
  } catch (err) {
    res.status(500).json({ error: 'Python server error: ' + err.message });
  }
});

// ── Query — get relevant chunks from Python ───
app.post('/api/query', async (req, res) => {
  const { query, top_k } = req.body;
  if (!query) return res.status(400).json({ error: 'query is required' });
  try {
    const r = await fetch(`${PYTHON_URL}/query`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, top_k: top_k || 5 })
    });
    const d = await r.json();
    res.json(d);
  } catch (err) {
    res.status(500).json({ error: 'Python server error: ' + err.message });
  }
});

// ── Chat — send context + messages to Groq ────
app.post('/api/chat', async (req, res) => {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'GROQ_API_KEY not set in .env' });
  }

  const { system, messages } = req.body;
  if (!messages || !Array.isArray(messages)) {
    return res.status(400).json({ error: 'messages array is required' });
  }

  try {
    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: 'llama-3.3-70b-versatile',
        max_tokens: 1024,
        messages: [
          { role: 'system', content: system },
          ...messages
        ]
      })
    });

    const data = await response.json();
    if (!response.ok) {
      return res.status(response.status).json({ error: data.error?.message || 'Groq error' });
    }

    const text = data.choices?.[0]?.message?.content || 'No response generated.';
    res.json({ content: [{ text }] });

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Clear ─────────────────────────────────────
app.post('/api/clear', async (req, res) => {
  try {
    const r = await fetch(`${PYTHON_URL}/clear`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req.body)
    });
    res.json(await r.json());
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Docs list ────────────────────────────────
app.get('/api/docs-list', async (req, res) => {
  try {
    const r = await fetch(`${PYTHON_URL}/docs-list`);
    res.json(await r.json());
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`\n🚀 RAG Chat running at http://localhost:${PORT}`);
  console.log(`   Groq key : ${process.env.GROQ_API_KEY ? '✅ set' : '❌ missing'}`);
  console.log(`   Python   : ${PYTHON_URL}\n`);
});