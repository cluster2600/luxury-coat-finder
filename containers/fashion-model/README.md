# lcf-fashion-model

Marqo FashionSigLIP zero-shot classifier in a Cloudflare Container, as its own Worker.

- **Built by Workers Builds** (Worker `lcf-fashion-model`, root directory `/containers/fashion-model`,
  deploy command `npx wrangler deploy`). The image (~4 GB, CPU PyTorch + baked-in weights) is built on Cloudflare.
- **No public URL** (`workers_dev = false`): the main `luxury-coat-finder` Worker calls it through its
  `FASHION_MODEL` service binding.
- One container instance (`standard-1`: ½ vCPU, 4 GiB), started on demand, asleep after 5 idle minutes.

API (inside the container, port 8080):

- `GET /health`: 503 while the model loads, 500 if loading failed.
- `POST /classify {images: [base64...], classes: {label: [prompts...]}}`: per image, softmax over each
  class's best-matching prompt (`scores`), raw cosines, `best` and `margin`.
