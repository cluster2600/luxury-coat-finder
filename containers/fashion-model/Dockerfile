# Marqo FashionSigLIP zero-shot classifier for Cloudflare Containers (linux/amd64).
FROM python:3.11-slim

ENV PIP_NO_CACHE_DIR=1 \
    PYTHONUNBUFFERED=1 \
    HF_HOME=/models \
    HF_HUB_OFFLINE=0

# CPU-only PyTorch keeps the image far smaller than the CUDA build.
RUN pip install --index-url https://download.pytorch.org/whl/cpu torch==2.5.1 \
 && pip install open_clip_torch==2.29.0 fastapi==0.115.6 uvicorn==0.32.1 pillow==11.0.0 \
    transformers==4.46.3 sentencepiece==0.2.0 protobuf==5.29.1

# Bake the model weights into the image: the container runs without internet access.
RUN python -c "import open_clip; open_clip.create_model_and_transforms('hf-hub:Marqo/marqo-fashionSigLIP'); open_clip.get_tokenizer('hf-hub:Marqo/marqo-fashionSigLIP')"
ENV HF_HUB_OFFLINE=1

WORKDIR /app
COPY app.py .

EXPOSE 8080
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8080", "--workers", "1"]
