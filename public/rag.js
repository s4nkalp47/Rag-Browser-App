// ─────────────────────────────────────────────
//  RAG Document Chat — Client Logic
//  Ingestion + retrieval handled by Python/FAISS
//  Generation handled by Groq via Node.js
// ─────────────────────────────────────────────

let documents   = [];   // {name, size} — metadata only, text sent to Python
let chatHistory = [];
let isLoading   = false;

// ── Helpers ───────────────────────────────────

function getDocIcon(name) {
  const ext = name.split('.').pop().toLowerCase();
  const map = { pdf:'PDF', txt:'TXT', md:'MD', js:'JS', ts:'TS', py:'PY',
                json:'{}', csv:'CSV', html:'HTM', css:'CSS' };
  return { label: map[ext] || '...', cls: map[ext] ? ext : 'def' };
}

function formatSize(bytes) {
  if (bytes < 1024)      return bytes + ' B';
  if (bytes < 1048576)   return (bytes/1024).toFixed(1) + ' KB';
  return (bytes/1048576).toFixed(1) + ' MB';
}

// ── File Upload → Python ingest ───────────────

document.getElementById('file-input').addEventListener('change', async (e) => {
  const files = Array.from(e.target.files);
  for (const file of files) {
    if (documents.find(d => d.name === file.name)) continue;

    const text = await file.text();

    // Send to Python for embedding + FAISS indexing
    showStatus(`Embedding ${file.name}...`);
    try {
      const res = await fetch('/api/ingest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ doc_name: file.name, text })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      documents.push({ name: file.name, size: file.size, chunks: data.chunks_added });
      showStatus(`✓ ${file.name} — ${data.chunks_added} chunks embedded`);
    } catch (err) {
      showStatus(`✗ Failed to embed ${file.name}: ${err.message}`);
    }
  }
  e.target.value = '';
  renderDocList();
  updateStats();
  if (documents.length > 0) hideEmptyState();
});

// ── Retrieval — ask Python for relevant chunks ─

async function getRelevantContext(query) {
  const res = await fetch('/api/query', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, top_k: 5 })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);

  // Format chunks as context string
  const context = data.results
    .map(r => `[Source: ${r.doc_name}]\n${r.text}`)
    .join('\n\n---\n\n');

  const sources = [...new Set(data.results.map(r => r.doc_name))];
  return { context, sources };
}

// ── Document Management ───────────────────────

async function removeDoc(i) {
  const doc = documents[i];
  try {
    await fetch('/api/clear', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ doc_name: doc.name })
    });
  } catch (err) {
    console.error('Failed to remove from index:', err);
  }
  documents.splice(i, 1);
  renderDocList();
  updateStats();
  if (documents.length === 0) showEmptyState();
}

async function clearDocuments() {
  try {
    await fetch('/api/clear', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
  } catch (err) {
    console.error('Failed to clear index:', err);
  }
  documents = [];
  renderDocList();
  updateStats();
  showEmptyState();
}

function renderDocList() {
  const list = document.getElementById('doc-list');
  if (documents.length === 0) {
    list.innerHTML = '<p class="empty-docs">No documents uploaded yet</p>';
    return;
  }
  list.innerHTML = documents.map((d, i) => {
    const { label, cls } = getDocIcon(d.name);
    return `<div class="doc-item">
      <div class="doc-icon ${cls}">${label}</div>
      <div class="doc-meta">
        <div class="doc-name" title="${d.name}">${d.name}</div>
        <div class="doc-size">${formatSize(d.size)} · ${d.chunks} chunks</div>
      </div>
      <span class="doc-remove" onclick="removeDoc(${i})" title="Remove">×</span>
    </div>`;
  }).join('');
}

function updateStats() {
  document.getElementById('doc-count').textContent  = documents.length;
  document.getElementById('chunk-count').textContent = documents.reduce((s,d) => s + (d.chunks||0), 0);

  const hasDoc = documents.length > 0;
  document.getElementById('msg-input').disabled = !hasDoc;
  document.getElementById('send-btn').disabled   = !hasDoc;
  document.getElementById('input-hint').textContent = hasDoc
    ? 'Enter to send · Shift+Enter for new line'
    : 'Upload documents to enable chat';
  document.getElementById('suggestion-chips').style.display = hasDoc ? 'flex' : 'none';
}

function showStatus(msg) {
  const hint = document.getElementById('input-hint');
  hint.textContent = msg;
}

// ── UI Helpers ────────────────────────────────

function hideEmptyState() {
  const el = document.getElementById('empty-state');
  if (el) el.style.display = 'none';
}

function showEmptyState() {
  const msgs = document.getElementById('messages');
  if (!document.getElementById('empty-state')) {
    msgs.innerHTML = '';
    const div = document.createElement('div');
    div.className = 'empty-state';
    div.id = 'empty-state';
    div.innerHTML = `
      <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="0.75">
        <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/>
        <polyline points="14 2 14 8 20 8"/>
        <line x1="16" y1="13" x2="8" y2="13"/>
        <line x1="16" y1="17" x2="8" y2="17"/>
      </svg>
      <h3>No documents yet</h3>
      <p>Upload files to start chatting.</p>
      <div class="suggestion-chips" id="suggestion-chips" style="display:none">
        <div class="chip" onclick="useChip(this)">Summarize all documents</div>
        <div class="chip" onclick="useChip(this)">What are the main topics?</div>
        <div class="chip" onclick="useChip(this)">List key points</div>
        <div class="chip" onclick="useChip(this)">Find important definitions</div>
      </div>`;
    msgs.appendChild(div);
  } else {
    document.getElementById('empty-state').style.display = 'flex';
  }
}

function autoResize(el) {
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 120) + 'px';
}

function useChip(el) {
  document.getElementById('msg-input').value = el.textContent;
  sendMessage();
}

function clearChat() {
  chatHistory = [];
  showEmptyState();
  updateStats();
}

// ── Chat UI ───────────────────────────────────

function addMessage(role, content, sources = []) {
  hideEmptyState();
  const msgs    = document.getElementById('messages');
  const initials = role === 'user' ? 'YOU' : 'AI';

  const sourceHtml = (role === 'assistant' && sources.length)
    ? `<div class="msg-sources">${sources.map(s =>
        `<span class="source-tag">
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/>
          </svg>${s}</span>`).join('')}</div>` : '';

  const div = document.createElement('div');
  div.className = `msg ${role}`;
  div.innerHTML = `
    <div class="msg-avatar">${initials}</div>
    <div>
      <div class="msg-bubble">${escapeHtml(content).replace(/\n/g, '<br>')}</div>
      ${sourceHtml}
    </div>`;
  msgs.appendChild(div);
  msgs.scrollTop = msgs.scrollHeight;
}

function addThinking() {
  const msgs = document.getElementById('messages');
  const wrap = document.createElement('div');
  wrap.className = 'thinking-wrap';
  wrap.id = 'thinking';
  wrap.innerHTML = `
    <div class="msg-avatar" style="background:var(--accent-bg);border:0.5px solid var(--accent-border);color:var(--accent);font-size:10px;font-weight:700;width:30px;height:30px;border-radius:50%;display:flex;align-items:center;justify-content:center;">AI</div>
    <div class="thinking"><div class="dot"></div><div class="dot"></div><div class="dot"></div></div>`;
  msgs.appendChild(wrap);
  msgs.scrollTop = msgs.scrollHeight;
}

function removeThinking() {
  document.getElementById('thinking')?.remove();
}

function escapeHtml(str) {
  return str.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

// ── Send Message ──────────────────────────────

async function sendMessage() {
  if (isLoading || documents.length === 0) return;
  const input = document.getElementById('msg-input');
  const query = input.value.trim();
  if (!query) return;

  input.value = '';
  input.style.height = 'auto';
  isLoading = true;
  document.getElementById('send-btn').disabled = true;

  addMessage('user', query);
  chatHistory.push({ role: 'user', content: query });
  addThinking();

  try {
    // 1. Get relevant chunks from Python/FAISS
    const { context, sources } = await getRelevantContext(query);

    // 2. Build system prompt with retrieved context
    const systemPrompt = `You are a helpful document assistant. Answer the user's question based ONLY on the provided document context. Be concise and accurate. If the answer is not in the context, say so clearly.

DOCUMENT CONTEXT:
${context}`;

    // 3. Send to Groq via Node.js
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system: systemPrompt,
        messages: chatHistory.slice(-12)
      })
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `HTTP ${res.status}`);
    }

    const data  = await res.json();
    const reply = data.content?.[0]?.text || 'No response generated.';

    chatHistory.push({ role: 'assistant', content: reply });
    removeThinking();
    addMessage('assistant', reply, sources);

  } catch (err) {
    removeThinking();
    addMessage('assistant', `⚠ Error: ${err.message}`);
  }

  isLoading = false;
  if (documents.length > 0) document.getElementById('send-btn').disabled = false;
  input.focus();
}

// ── Init ──────────────────────────────────────
renderDocList();
updateStats();

// ── Init — restore docs from Python index ─────

async function loadExistingDocs() {
  try {
    const res  = await fetch('/api/docs-list');
    const data = await res.json();
    if (!data.docs || data.docs.length === 0) return;

    // Get chunk counts per doc from health
    const health = await fetch('/api/health').then(r => r.json());
    const totalChunks = health.python?.chunks_loaded || 0;
    const perDoc = Math.round(totalChunks / data.docs.length);

    data.docs.forEach(name => {
      if (!documents.find(d => d.name === name)) {
        documents.push({ name, size: 0, chunks: perDoc });
      }
    });

    renderDocList();
    updateStats();
    if (documents.length > 0) hideEmptyState();
    showStatus(`Restored ${documents.length} document(s) from index`);
  } catch (err) {
    console.log('Could not restore docs:', err.message);
  }
}

loadExistingDocs();