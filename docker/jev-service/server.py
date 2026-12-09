import json
import os
import queue
import sys
import threading
import time
import traceback
from pathlib import Path
from fastapi import FastAPI, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from typing import Dict, Any, List, Optional

# Подключаем папку с моделью в sys.path
MODEL_DIR = Path(os.getenv("JEV_MODEL_DIR", "/models/jev-0.8b"))
sys.path.append(str(MODEL_DIR))

try:
    from jev_style_decision_gguf import JevStyleDecisionGGUF, make_question
except ImportError as e:
    print(f"Error importing jev runtime: {e}", flush=True)
    JevStyleDecisionGGUF = None

app = FastAPI(title="AeroCast Jev System 1 Decision Service")

_engine_lock = threading.Lock()
_worker_pool: Optional[queue.LifoQueue] = None
_all_engines: List[Any] = []
MAX_QUESTIONS_PER_REQUEST = 32
MAX_STATE_BYTES = 32768
NUM_WORKERS = max(1, min(4, int(os.getenv("JEV_WORKERS", "2"))))


def _create_engine_instance():
    gguf_path = MODEL_DIR / "Jev-Style-0.8B-Decision-v3-Q4_K_M.gguf"
    binary_path = Path("/app/bin/jev-score")

    if not gguf_path.exists():
        raise RuntimeError(f"GGUF weights not found at: {gguf_path}")
    if not binary_path.exists():
        raise RuntimeError(f"jev-score binary not found at: {binary_path}")

    gpu_layers = int(os.getenv("JEV_GPU_LAYERS", "99"))
    num_threads = int(os.getenv("OMP_NUM_THREADS", "4"))
    many_mode = os.getenv("JEV_MANY_MODE", "batched").strip().lower()
    if many_mode not in ("exact", "batched"):
        many_mode = "exact"
    flash_attn = os.getenv("JEV_FLASH_ATTN", "on").strip().lower()
    if flash_attn not in ("on", "off", "auto"):
        flash_attn = "auto"
    n_ctx = int(os.getenv("JEV_N_CTX", "4096"))
    default_seq_max = 2 if many_mode == "exact" else 8
    n_seq_max = int(os.getenv("JEV_N_SEQ_MAX", str(default_seq_max)))

    return JevStyleDecisionGGUF(
        model_dir=str(MODEL_DIR),
        quant="Q4_K_M",
        gguf=str(gguf_path),
        binary=str(binary_path),
        n_gpu_layers=gpu_layers,
        threads=num_threads,
        flash_attn=flash_attn,
        many_mode=many_mode,
        n_ctx=n_ctx,
        n_seq_max=n_seq_max,
        stderr=sys.stderr,
    )


def _close_all_unlocked():
    global _worker_pool, _all_engines
    for eng in _all_engines:
        try:
            eng.close()
        except Exception:
            pass
    _all_engines = []
    _worker_pool = None


def _init_pool_unlocked():
    global _worker_pool, _all_engines
    _close_all_unlocked()
    print(
        f"[JevService] Loading {NUM_WORKERS} worker(s) from {MODEL_DIR} "
        f"(mode={os.getenv('JEV_MANY_MODE', 'batched')}, fa={os.getenv('JEV_FLASH_ATTN', 'on')})...",
        flush=True,
    )
    pool = queue.LifoQueue(maxsize=NUM_WORKERS)
    engines = []
    try:
        for _ in range(NUM_WORKERS):
            eng = _create_engine_instance()
            engines.append(eng)
            pool.put(eng)
    except Exception:
        for eng in engines:
            try:
                eng.close()
            except Exception:
                pass
        raise
    _all_engines = engines
    _worker_pool = pool
    print(f"[JevService] {NUM_WORKERS} worker(s) ready for parallel inference!", flush=True)


def init_engine():
    with _engine_lock:
        _init_pool_unlocked()


@app.on_event("startup")
def load_model():
    init_engine()


@app.on_event("shutdown")
def unload_model():
    with _engine_lock:
        _close_all_unlocked()


def ensure_pool_ready() -> queue.LifoQueue:
    with _engine_lock:
        if _worker_pool is None or not _all_engines:
            _init_pool_unlocked()
        return _worker_pool


def _ensure_worker_alive(eng):
    if eng is None or getattr(eng, "proc", None) is None or eng.proc.poll() is not None:
        print("[JevService] Worker process dead, respawning worker...", flush=True)
        try:
            if eng is not None:
                eng.close()
        except Exception:
            pass
        new_eng = _create_engine_instance()
        with _engine_lock:
            try:
                idx = _all_engines.index(eng)
                _all_engines[idx] = new_eng
            except ValueError:
                _all_engines.append(new_eng)
        return new_eng
    return eng


class ScoreManyRequest(BaseModel):
    state: Dict[str, Any]
    questions: List[Dict[str, Any]]


@app.get("/health")
def health():
    pool = ensure_pool_ready()
    eng = pool.get()
    try:
        eng = _ensure_worker_alive(eng)
        return {"status": "ok", "model": "Jev-Style-0.8B-Decision-v3", "workers": NUM_WORKERS}
    finally:
        pool.put(eng)


@app.post("/decide_many")
def decide_many(req: ScoreManyRequest):
    if len(req.questions) > MAX_QUESTIONS_PER_REQUEST:
        raise HTTPException(status_code=400, detail=f"Too many questions (max {MAX_QUESTIONS_PER_REQUEST})")
    if len(json.dumps(req.state, ensure_ascii=False).encode("utf-8")) > MAX_STATE_BYTES:
        raise HTTPException(status_code=400, detail="State payload too large")

    pool = ensure_pool_ready()
    eng = pool.get()
    try:
        eng = _ensure_worker_alive(eng)
        formatted_questions = [make_question(q) for q in req.questions]
        t0 = time.perf_counter()
        results = eng.decide_many(req.state, formatted_questions)
        elapsed_ms = (time.perf_counter() - t0) * 1000.0

        timing = getattr(eng, "last_timing", None) or {}
        shared_tokens = int(timing.get("shared_tokens") or 0)
        if shared_tokens > 0 and len(results) > 1:
            total_tokens = shared_tokens + sum(
                max(0, int(res.get("input_tokens", 0)) - shared_tokens)
                for res in results
            )
        else:
            total_tokens = sum(int(res.get("input_tokens", 0)) for res in results)
        tok_s = (total_tokens / (elapsed_ms / 1000.0)) if elapsed_ms > 0 else 0.0

        print(
            f"[JEV_METRIC] time_ms={elapsed_ms:.1f} tokens={total_tokens} tok_s={tok_s:.1f} questions={len(results)}",
            flush=True,
        )

        response_data = {}
        for q_meta, res in zip(req.questions, results):
            q_id = q_meta.get("id", q_meta.get("ins"))
            response_data[q_id] = {
                "answer": res.get("answer"),
                "probabilities": res.get("probabilities"),
                "top_probability": res.get("top_probability"),
            }
        return JSONResponse(
            content=response_data,
            headers={
                "X-Jev-Time-Ms": f"{elapsed_ms:.1f}",
                "X-Jev-Tokens": str(total_tokens),
                "X-Jev-Tok-S": f"{tok_s:.1f}",
            },
        )
    except Exception as e:
        print(f"[JevService] Error during decide_many: {e}", file=sys.stderr, flush=True)
        traceback.print_exc()
        try:
            eng = _ensure_worker_alive(eng)
        except Exception as reinit_err:
            print(f"[JevService] Failed to recover worker: {reinit_err}", file=sys.stderr, flush=True)
        raise HTTPException(status_code=500, detail="Internal inference error")
    finally:
        pool.put(eng)
