import { describe, expect, it, vi } from 'vitest';
import { servePhoto } from '../src/worker/services/photos';

const ORIGINAL = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

function fakeEnv({ transformFails = false, objectMissing = false } = {}) {
  const object = objectMissing
    ? null
    : {
        body: new ReadableStream(),
        httpMetadata: { contentType: 'image/jpeg' },
        arrayBuffer: async () => ORIGINAL.slice().buffer,
      };
  return {
    PHOTOS: { get: vi.fn(async () => object) },
    IMAGES: {
      input: () => ({
        transform: () => ({
          output: () => {
            if (transformFails) throw new Error('transform boom');
            return {
              response: (init?: ResponseInit) => new Response(new Uint8Array([9, 9, 9]), {
                headers: init?.headers,
                status: init?.status,
              }),
            };
          },
        }),
      }),
    },
  } as any;
}

const ctx = { waitUntil: () => {} } as any;
const req = () => new Request('https://example.com/img/grailed%3A1/0?w=480');

describe('servePhoto', () => {
  it('serves the stored original when resizing fails (never a 500)', async () => {
    (globalThis as any).caches = { default: { match: async () => null, put: async () => {} } };
    const res = await servePhoto(req(), fakeEnv({ transformFails: true }), ctx);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/jpeg');
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(ORIGINAL);
  });

  it('serves the resized photo on the happy path', async () => {
    (globalThis as any).caches = { default: { match: async () => null, put: async () => {} } };
    const res = await servePhoto(req(), fakeEnv(), ctx);
    expect(res.status).toBe(200);
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array([9, 9, 9]));
  });

  it('404s when nothing is stored', async () => {
    (globalThis as any).caches = { default: { match: async () => null, put: async () => {} } };
    const res = await servePhoto(req(), fakeEnv({ objectMissing: true }), ctx);
    expect(res.status).toBe(404);
  });
});
