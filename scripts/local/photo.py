"""Local photo processing. No network or external model code."""
import io
import json
from pathlib import Path
import subprocess
import sys
import warnings

from PIL import Image, ImageOps

Image.MAX_IMAGE_PIXELS = 30_000_000
warnings.simplefilter("error", Image.DecompressionBombWarning)
MODELS = Path(".cache/fashion")


def normalized_image(data):
    with Image.open(io.BytesIO(data), formats=["JPEG", "PNG", "WEBP", "AVIF"]) as img:
        img.thumbnail((1800, 1800))
        return ImageOps.exif_transpose(img).convert("RGB")


def difference_hash(img):
    small = img.convert("L").resize((9, 8)).tobytes()
    bits = [small[i] > small[i + 1] for i in range(72) if i % 9 != 8]
    return f"{sum(bit << n for n, bit in enumerate(bits)):016x}"


def ticket_crop(img):
    """Find a light ticket on a dark garment and straighten its text rows."""
    import numpy as np

    gray = img.convert("L")
    light = np.asarray(gray) > 170
    ys = np.flatnonzero(light.mean(axis=1) > .09)
    xs = np.flatnonzero(light.mean(axis=0) > .09)
    if not len(xs) or not len(ys):
        return None
    width, height = xs[-1] - xs[0], ys[-1] - ys[0]
    if min(width, height) < 80 or width * height > gray.width * gray.height * .8:
        return None
    crop = gray.crop((xs[0]-3, ys[0]-3, xs[-1]+4, ys[-1]+4))
    thumb = ImageOps.contain(crop, (400, 400))
    if np.asarray(thumb).mean() < 130:
        return None

    def alignment(deg):
        rotated = thumb.rotate(deg, Image.Resampling.BILINEAR, fillcolor=255)
        rows = (np.asarray(rotated) < 130).mean(axis=1)
        return np.mean(np.diff(rows) ** 2)

    angle = max(range(-12, 13), key=alignment)
    frame = crop.rotate(angle, Image.Resampling.BICUBIC, expand=True, fillcolor=255)
    return ImageOps.autocontrast(ImageOps.contain(frame, (1800, 1800), Image.Resampling.LANCZOS), cutoff=1)


def ocr(img):
    gray = ImageOps.autocontrast(img.convert("L"), cutoff=1)
    if max(gray.size) < 900:
        gray = gray.resize((gray.width * 2, gray.height * 2), Image.Resampling.LANCZOS)

    def recognize(frame, lang, layout='11'):
        buf = io.BytesIO()
        frame.save(buf, "PNG")
        result = subprocess.run(["tesseract", "stdin", "stdout", "-l", lang, "--psm", layout],
                                input=buf.getvalue(), capture_output=True, check=True, timeout=20)
        return " ".join(result.stdout.decode("utf-8", "replace").split())[:1000]

    text = recognize(gray, "eng+ita")
    # Keep the wider view too: the maker's name may be on a separate label.
    crop = ticket_crop(img)
    if crop is not None:
        text = recognize(crop, "eng", "6") + " | " + text
    return text


# Similarity comparisons are leads only. Neither a silhouette nor a high
# cosine score is an attribution, stock check, or proof of a complete suit.
def visual_leads(images):
    import numpy as np
    import onnxruntime as ort
    from tokenizers import Tokenizer

    prompts = [
        "a mens double breasted suit jacket with two columns of buttons and peak lapels",
        "a mens single breasted suit jacket with a single row of buttons and notch lapels",
        "a tailored long wool overcoat",
        "a jacket and matching trousers laid out together",
        "a close up of a printed woven clothing label",
        "a soft unstructured tailored jacket with sloping shoulders and patch pockets",
        "a close up detail of fabric",
        "a tape measure showing garment dimensions",
        "an unrelated object",
    ]
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2

    def encode(kind, key, batch):
        path = MODELS / (kind + "_model_quantized.onnx")
        model = ort.InferenceSession(str(path), options, providers=["CPUExecutionProvider"])
        vectors = model.run(None, {key: batch})[0]
        return vectors / np.maximum(np.linalg.norm(vectors, axis=1, keepdims=True), 1e-8)

    # The repository's standalone spiece.model uses a different vocabulary.
    tokenizer = Tokenizer.from_file(str(MODELS / "tokenizer.json"))
    ids = np.array([tokenizer.encode(p).ids for p in prompts], dtype=np.int64)
    text = encode("text", "input_ids", ids)
    pixels = np.stack([np.asarray(im.resize((224, 224), Image.Resampling.BICUBIC), dtype=np.float32)
                       for im in images]).transpose(0, 3, 1, 2) / 127.5 - 1
    scores = encode("vision", "pixel_values", pixels) @ text.T
    # Abstain on weak/tied matches. Scores rank prompts, not authenticity.
    return [prompts[int(row.argmax())] if row.max() >= .09 and row.max() - np.partition(row, -2)[-2] >= .02
            else None for row in scores]


if __name__ == "__main__":
    if sys.argv[1] == "convert":
        normalized_image(sys.stdin.buffer.read()).save(sys.stdout.buffer, "JPEG", quality=91)
    else:
        images = [normalized_image(Path(path).read_bytes()) for path in sys.argv[2:]]
        leads = visual_leads(images) if sys.argv[1] == "visual" else [None] * len(images)
        print(json.dumps([{"hash": difference_hash(img), "text": ocr(img), "lead": lead}
                          for img, lead in zip(images, leads)]))
