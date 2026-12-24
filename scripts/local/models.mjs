import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

// Apache-2.0 Marqo FashionSigLIP. Only data files, pinned and checksum verified.
const base = 'https://huggingface.co/Marqo/marqo-fashionSigLIP/resolve/c56244cc94f92419e8369fa71efdaf403b124ce8/';
const files = {
  'tokenizer.json': '5bc9b16db0e7adf5c9a2bd57f8f9c8e6ebdaabe75679cc956d007f78036d5b4a',
  'onnx/vision_model_quantized.onnx': 'f1009cfce0eedd409f601e8351eedab72e8529641105eee6517821a9a634a2f4',
  'onnx/text_model_quantized.onnx': 'f5a7995e029c6ee9346fa46857661c4a171d28b164fa7703b85a527d73adf170',
};
await mkdir('.cache/fashion', { recursive: true });
for (const [name, digest] of Object.entries(files)) {
  const path = '.cache/fashion/' + name.split('/').pop();
  let bytes = await readFile(path).catch(() => null);
  if (!bytes) {
    const response = await fetch(base + name, { signal: AbortSignal.timeout(180000) });
    if (!response.ok) throw Error('Model download: ' + response.status);
    bytes = Buffer.from(await response.arrayBuffer());
  }
  if (createHash('sha256').update(bytes).digest('hex') !== digest) throw Error('Checksum mismatch: ' + name);
  await writeFile(path, bytes, { flag: 'wx' }).catch(err => { if (err.code !== 'EEXIST') throw err; });
  console.log('Verified', name);
}
