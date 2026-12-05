import json
import os
import sys
import threading
import traceback
from pathlib import Path
from fastapi import FastAPI, HTTPException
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

model_engine: Optional[JevStyleDecisionGGUF] = None
_engine_lock = threading.Lock()
MAX_QUESTIONS_PER_REQUEST = 32
MAX_STATE_BYTES = 32768

def _init_engine_unlocked():
    global model_engine
    gguf_path = MODEL_DIR / "Jev-Style-0.8B-Decision-v3-Q4_K_M.gguf"
    binary_path = Path("/app/bin/jev-score")
    
    if not gguf_path.exists():
        raise RuntimeError(f"GGUF weights not found at: {gguf_path}")
    if not binary_path.exists():
        raise RuntimeError(f"jev-score binary not found at: {binary_path}")

    if model_engine is not None:
        try:
            model_engine.close()
        except Exception:
            pass
        model_engine = None

    gpu_layers = int(os.getenv("JEV_GPU_LAYERS", "99"))
    num_threads = int(os.getenv("OMP_NUM_THREADS", "6"))
    print(f"[JevService] Loading model from {MODEL_DIR} with {num_threads} threads, {gpu_layers} GPU layers (many_mode=exact)...", flush=True)
    model_engine = JevStyleDecisionGGUF(
        model_dir=str(MODEL_DIR),
        quant="Q4_K_M",
        gguf=str(gguf_path),
        binary=str(binary_path),
        n_gpu_layers=gpu_layers,
        threads=num_threads,
        many_mode="exact",
        stderr=sys.stderr
    )
    print("[JevService] Jev-Style-0.8B ready for inference (mode=exact)!", flush=True)

def init_engine():
    with _engine_lock:
        _init_engine_unlocked()

@app.on_event("startup")
def load_model():
    init_engine()

@app.on_event("shutdown")
def unload_model():
    global model_engine
    with _engine_lock:
        if model_engine:
            model_engine.close()
            model_engine = None

def ensure_engine_healthy():
    with _engine_lock:
        if model_engine is None or getattr(model_engine, "proc", None) is None or model_engine.proc.poll() is not None:
            print("[JevService] Scorer process dead or uninitialized, restarting engine...", flush=True)
            _init_engine_unlocked()
        return model_engine

class ScoreManyRequest(BaseModel):
    state: Dict[str, Any]
    questions: List[Dict[str, Any]]

@app.get("/health")
def health():
    ensure_engine_healthy()
    return {"status": "ok", "model": "Jev-Style-0.8B-Decision-v3"}

@app.post("/decide_many")
def decide_many(req: ScoreManyRequest):
    if len(req.questions) > MAX_QUESTIONS_PER_REQUEST:
        raise HTTPException(status_code=400, detail=f"Too many questions (max {MAX_QUESTIONS_PER_REQUEST})")
    if len(json.dumps(req.state, ensure_ascii=False).encode("utf-8")) > MAX_STATE_BYTES:
        raise HTTPException(status_code=400, detail="State payload too large")

    engine = ensure_engine_healthy()
    
    try:
        # Валидация вопросов
        formatted_questions = [make_question(q) for q in req.questions]
        
        # Выполнение скоринга
        results = engine.decide_many(req.state, formatted_questions)
        
        # Формирование ответа по ID вопросов
        response_data = {}
        for q_meta, res in zip(req.questions, results):
            q_id = q_meta.get("id", q_meta.get("ins"))
            response_data[q_id] = {
                "answer": res.get("answer"),
                "probabilities": res.get("probabilities"),
                "top_probability": res.get("top_probability")
            }
        return response_data
    except Exception as e:
        print(f"[JevService] Error during decide_many: {e}", file=sys.stderr, flush=True)
        traceback.print_exc()
        # Если процесс упал, перезапускаем для следующих запросов
        with _engine_lock:
            if model_engine is not None and getattr(model_engine, "proc", None) is not None and model_engine.proc.poll() is not None:
                try:
                    _init_engine_unlocked()
                except Exception as reinit_err:
                    print(f"[JevService] Failed to auto-recover engine: {reinit_err}", file=sys.stderr, flush=True)
        raise HTTPException(status_code=500, detail="Internal inference error")
