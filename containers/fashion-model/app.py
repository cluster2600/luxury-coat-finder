"""Fashion zero-shot classifier: Marqo FashionSigLIP behind a tiny HTTP API.

Runs inside a Cloudflare Container (no internet access): the model weights are
baked into the image at build time and images arrive base64-encoded from the
Worker.

POST /classify
  {"images": ["<base64 jpeg/png/webp>", ...],
   "classes": {"short": ["a photo of a hip-length jacket", ...], "long": [...]}}
-> {"results": [{"scores": {"short": 0.12, "long": 0.71}, "best": "long", "margin": 0.59}, ...]}

Each class scores its best-matching phrase; scores are a softmax over classes.
"""
import base64
import io
import os
import threading
from functools import lru_cache

import open_clip
import torch
from fastapi import FastAPI, HTTPException
from PIL import Image
from pydantic import BaseModel

MODEL_ID = "hf-hub:Marqo/marqo-fashionSigLIP"
torch.set_num_threads(max(1, int(os.environ.get("TORCH_THREADS", "1"))))

app = FastAPI()
_state = {"ready": False, "error": None}


def _load() -> None:
    try:
        model, _, preprocess = open_clip.create_model_and_transforms(MODEL_ID)
        model.eval()
        _state.update(model=model, preprocess=preprocess, tokenizer=open_clip.get_tokenizer(MODEL_ID), ready=True)
    except Exception as error:  # noqa: BLE001 - surfaced through /health
        _state["error"] = repr(error)


threading.Thread(target=_load, daemon=True).start()


class ClassifyRequest(BaseModel):
    images: list[str]
    classes: dict[str, list[str]]


@app.get("/health")
def health():
    if _state["error"]:
        raise HTTPException(status_code=500, detail=_state["error"])
    if not _state["ready"]:
        raise HTTPException(status_code=503, detail="loading")
    return {"ok": True, "model": MODEL_ID}


@lru_cache(maxsize=256)
def _text_embedding(prompt: str) -> torch.Tensor:
    tokens = _state["tokenizer"]([prompt])
    with torch.no_grad():
        features = _state["model"].encode_text(tokens, normalize=True)
    return features[0]


def _image_embedding(data: str) -> torch.Tensor:
    raw = base64.b64decode(data.split(",", 1)[-1])
    image = Image.open(io.BytesIO(raw)).convert("RGB")
    tensor = _state["preprocess"](image).unsqueeze(0)
    with torch.no_grad():
        features = _state["model"].encode_image(tensor, normalize=True)
    return features[0]


@app.post("/classify")
def classify(request: ClassifyRequest):
    if not _state["ready"]:
        raise HTTPException(status_code=503, detail="loading")
    if not request.images or not request.classes:
        raise HTTPException(status_code=400, detail="images and classes are required")
    model = _state["model"]
    scale = model.logit_scale.exp().item()
    prompts = {label: torch.stack([_text_embedding(p) for p in phrases]) for label, phrases in request.classes.items()}

    results = []
    for data in request.images[:8]:
        try:
            image = _image_embedding(data)
        except Exception as error:  # noqa: BLE001 - per-image failure
            results.append({"error": repr(error)})
            continue
        # SigLIP's per-pair sigmoid saturates near 1 for every class here, so rank
        # by similarity and compare classes with a softmax over each class's best
        # phrase (CLIP-style zero-shot).
        cosines = {label: (text @ image).max().item() for label, text in prompts.items()}
        labels = list(cosines)
        probs = torch.softmax(torch.tensor([cosines[label] for label in labels]) * scale, dim=0)
        scores = {label: round(probs[i].item(), 4) for i, label in enumerate(labels)}
        cosines = {label: round(value, 4) for label, value in cosines.items()}
        ranked = sorted(scores.items(), key=lambda item: item[1], reverse=True)
        results.append({
            "scores": scores,
            "cosines": cosines,
            "best": ranked[0][0],
            "margin": round(ranked[0][1] - (ranked[1][1] if len(ranked) > 1 else 0.0), 4),
        })
    return {"results": results}
