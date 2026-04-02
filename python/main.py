import os
import json
import faiss
import numpy as np
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sentence_transformers import SentenceTransformer
from typing import List
import uvicorn

app = FastAPI()

# Allow Node.js server to talk to this server
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Config ────────────────────────────────────
FAISS_INDEX_PATH = "storage/index.faiss"
CHUNKS_META_PATH = "storage/chunks.json"
EMBED_MODEL_NAME = "all-MiniLM-L6-v2"   # fast, free, runs locally
EMBED_DIM        = 384                    # dimension for all-MiniLM-L6-v2
TOP_K            = 5                      # how many chunks to retrieve

# ── Load embedding model ──────────────────────
print("Loading embedding model...")
model = SentenceTransformer(EMBED_MODEL_NAME)
print("Model loaded.")

# ── In-memory state ───────────────────────────
# chunks_meta: list of {text, doc_name, chunk_index}
chunks_meta: List[dict] = []
index: faiss.IndexFlatL2 = None

# ── Helpers ───────────────────────────────────

def get_index():
    global index
    if index is None:
        index = faiss.IndexFlatL2(EMBED_DIM)
    return index

def save_to_disk():
    os.makedirs("storage", exist_ok=True)
    faiss.write_index(get_index(), FAISS_INDEX_PATH)
    with open(CHUNKS_META_PATH, "w") as f:
        json.dump(chunks_meta, f)

def load_from_disk():
    global index, chunks_meta
    if os.path.exists(FAISS_INDEX_PATH) and os.path.exists(CHUNKS_META_PATH):
        index = faiss.read_index(FAISS_INDEX_PATH)
        with open(CHUNKS_META_PATH, "r") as f:
            chunks_meta = json.load(f)
        print(f"Loaded {len(chunks_meta)} chunks from disk.")
    else:
        index = faiss.IndexFlatL2(EMBED_DIM)
        chunks_meta = []
        print("No existing index found, starting fresh.")

def chunk_text(text: str, size: int = 1400, overlap: int = 200) -> List[str]:
    chunks = []
    i = 0
    while i < len(text):
        chunks.append(text[i:i + size])
        i += size - overlap
        if i + size > len(text) and i < len(text):
            chunks.append(text[i:])
            break
    return chunks

# ── Load existing index on startup ────────────
load_from_disk()

# ── Request models ────────────────────────────

class IngestRequest(BaseModel):
    doc_name: str
    text: str

class QueryRequest(BaseModel):
    query: str
    top_k: int = TOP_K

class ClearRequest(BaseModel):
    doc_name: str = None   # None = clear all

# ── Routes ────────────────────────────────────

@app.get("/health")
def health():
    return {
        "ok": True,
        "chunks_loaded": len(chunks_meta),
        "index_size": get_index().ntotal
    }

@app.post("/ingest")
def ingest(req: IngestRequest):
    """
    Receives raw document text, chunks it, embeds each chunk,
    adds to FAISS index, and saves to disk.
    """
    # Remove existing chunks for this doc (re-upload support)
    global chunks_meta
    chunks_meta = [c for c in chunks_meta if c["doc_name"] != req.doc_name]

    # Rebuild index from remaining chunks
    remaining_texts = [c["text"] for c in chunks_meta]
    new_index = faiss.IndexFlatL2(EMBED_DIM)
    if remaining_texts:
        existing_embeddings = model.encode(remaining_texts, show_progress_bar=False)
        new_index.add(np.array(existing_embeddings, dtype="float32"))

    global index
    index = new_index

    # Chunk and embed the new document
    chunks = chunk_text(req.text)
    if not chunks:
        raise HTTPException(status_code=400, detail="Document has no text content")

    embeddings = model.encode(chunks, show_progress_bar=False)
    embeddings = np.array(embeddings, dtype="float32")

    # Add to index
    index.add(embeddings)

    # Store metadata
    for i, chunk in enumerate(chunks):
        chunks_meta.append({
            "text": chunk,
            "doc_name": req.doc_name,
            "chunk_index": i
        })

    save_to_disk()

    return {
        "ok": True,
        "doc_name": req.doc_name,
        "chunks_added": len(chunks),
        "total_chunks": len(chunks_meta)
    }

@app.post("/query")
def query(req: QueryRequest):
    """
    Embeds the query, searches FAISS for top-k similar chunks,
    returns them with their source doc names.
    """
    if len(chunks_meta) == 0:
        raise HTTPException(status_code=400, detail="No documents ingested yet")

    query_embedding = model.encode([req.query], show_progress_bar=False)
    query_embedding = np.array(query_embedding, dtype="float32")

    k = min(req.top_k, len(chunks_meta))
    distances, indices = index.search(query_embedding, k)

    results = []
    for dist, idx in zip(distances[0], indices[0]):
        if idx == -1:
            continue
        chunk = chunks_meta[idx]
        results.append({
            "text": chunk["text"],
            "doc_name": chunk["doc_name"],
            "chunk_index": chunk["chunk_index"],
            "score": float(dist)   # lower = more similar in L2
        })

    return {"results": results}

@app.post("/clear")
def clear(req: ClearRequest = None):
    """
    Clear all documents or a specific document from the index.
    """
    global chunks_meta, index

    if req and req.doc_name:
        # Remove specific document
        chunks_meta = [c for c in chunks_meta if c["doc_name"] != req.doc_name]
    else:
        # Clear everything
        chunks_meta = []

    # Rebuild index
    new_index = faiss.IndexFlatL2(EMBED_DIM)
    if chunks_meta:
        texts = [c["text"] for c in chunks_meta]
        embeddings = model.encode(texts, show_progress_bar=False)
        new_index.add(np.array(embeddings, dtype="float32"))
    index = new_index

    save_to_disk()
    return {"ok": True, "chunks_remaining": len(chunks_meta)}

@app.get("/docs-list")
def docs_list():
    """Return list of unique document names currently indexed."""
    names = list(set(c["doc_name"] for c in chunks_meta))
    return {"docs": names}

if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)