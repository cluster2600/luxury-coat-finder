// Bundle shared TypeScript services into Node without loading a Workers runtime.
import { build } from 'esbuild';
import { mkdir } from 'node:fs/promises';
await mkdir('.cache/finder', { recursive: true });
await build({ entryPoints: ['scripts/local/main.mjs'], platform: 'node', format: 'esm',
  bundle: true, packages: 'external', outfile: '.cache/finder/runner.mjs' });
await import('../.cache/finder/runner.mjs');
