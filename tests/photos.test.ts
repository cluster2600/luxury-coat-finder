import { afterEach, describe, expect, it, vi } from 'vitest';
import { servePhoto, sniffImageType, storedPhotoIndex } from '../src/worker/services/photos';
import { formatProductResponse } from '../src/worker/utils/format';

const ORIGINAL = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

function fakeEnv({ transformFails = false, objectMissing = false, heal = false } = {}) {
  const object = objectMissing
    ? null
    : {
        body: new ReadableStream(),
        httpMetadata: { contentType: 'image/jpeg' },
        customMetadata: { source: 'https://cdn.example/coat.jpg' },
        arrayBuffer: async () => ORIGINAL.slice().buffer,
      };
  const env: Record<string, unknown> = {
    PHOTOS: { get: vi.fn(async () => object), put: vi.fn(async () => undefined) },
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
  };
  if (heal) {
    env.DB = {
      prepare: () => ({
        bind: () => ({
          first: async () => ({
            image_urls: JSON.stringify(['https://cdn.example/coat.jpg']),
            thumbnail_url: null,
            stored_photos: null,
          }),
          run: async () => ({ meta: { changes: 1 } }),
        }),
      }),
    };
  }
  return env as any;
}

const ctx = { waitUntil: () => {} } as any;
const req = () => new Request('https://example.com/img/grailed%3A1/0?w=480');

describe('servePhoto', () => {
  const stubTransform = (fail = false) => vi.stubGlobal('fetch', vi.fn(async () => {
    if (fail) throw new Error('transform boom');
    return new Response(new Uint8Array([9, 9, 9]), { headers: { 'Content-Type': 'image/webp' } });
  }));

  it('serves the stored original when resizing fails (never a 500)', async () => {
    (globalThis as any).caches = { default: { match: async () => null, put: async () => {} } };
    stubTransform(true);
    const res = await servePhoto(req(), fakeEnv(), ctx);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/jpeg');
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(ORIGINAL);
  });

  it('serves the resized photo on the happy path', async () => {
    (globalThis as any).caches = { default: { match: async () => null, put: async () => {} } };
    stubTransform();
    const res = await servePhoto(req(), fakeEnv(), ctx);
    expect(res.status).toBe(200);
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array([9, 9, 9]));
  });

  it('404s when nothing is stored', async () => {
    (globalThis as any).caches = { default: { match: async () => null, put: async () => {} } };
    const res = await servePhoto(req(), fakeEnv({ objectMissing: true }), ctx);
    expect(res.status).toBe(404);
  });

  it('still serves when the cache lookup throws', async () => {
    (globalThis as any).caches = {
      default: {
        match: async () => { throw new Error('cache boom'); },
        put: async () => {},
      },
    };
    stubTransform();
    const res = await servePhoto(req(), fakeEnv(), ctx);
    expect(res.status).toBe(200);
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array([9, 9, 9]));
  });

  it('still serves without an execution context', async () => {
    (globalThis as any).caches = { default: { match: async () => null, put: async () => {} } };
    stubTransform();
    const res = await servePhoto(req(), fakeEnv(), undefined as any);
    expect(res.status).toBe(200);
  });

  it('serves the stored original without fetching when no source is known', async () => {
    (globalThis as any).caches = { default: { match: async () => null, put: async () => {} } };
    const fetchMock = vi.fn(async () => { throw new Error('must not fetch'); });
    vi.stubGlobal('fetch', fetchMock);
    const env = {
      PHOTOS: {
        get: async () => ({
          httpMetadata: { contentType: 'image/jpeg' },
          arrayBuffer: async () => ORIGINAL.slice().buffer,
        }),
      },
    } as any;
    const res = await servePhoto(req(), env, ctx);
    expect(res.status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(ORIGINAL);
  });

  it('fetches and stores the source photo when R2 has no copy', async () => {
    (globalThis as any).caches = { default: { match: async () => null, put: async () => {} } };
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (
      String(url).includes('raw=1')
        ? new Response(new Uint8Array([9, 9, 9]), { headers: { 'Content-Type': 'image/webp' } })
        : new Response(ORIGINAL.slice().buffer, { headers: { 'Content-Type': 'image/jpeg' } })
    )));
    const env = fakeEnv({ objectMissing: true, heal: true });
    const res = await servePhoto(req(), env, ctx);
    expect(res.status).toBe(200);
    expect(env.PHOTOS.put).toHaveBeenCalledWith(
      'photos/grailed:1/0',
      expect.anything(),
      expect.objectContaining({ httpMetadata: { contentType: 'image/jpeg' } }),
    );
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('sniffImageType', () => {
  it('reads the real type from magic bytes', () => {
    expect(sniffImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(sniffImageType(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBe('image/png');
    expect(sniffImageType(new Uint8Array([...[0x52, 0x49, 0x46, 0x46], 0, 0, 0, 0, ...[0x57, 0x45, 0x42, 0x50]]))).toBe('image/webp');
    expect(sniffImageType(new Uint8Array([0x47, 0x49, 0x46, 0x38]))).toBe('image/gif');
    expect(sniffImageType(new Uint8Array([0, 0, 0, 0, ...[0x66, 0x74, 0x79, 0x70], ...[0x61, 0x76, 0x69, 0x66]]))).toBe('image/avif');
    expect(sniffImageType(new Uint8Array([0, 1, 2]))).toBeNull();
    expect(sniffImageType(new Uint8Array([]))).toBeNull();
  });

});

describe('storedPhotoIndex', () => {
  it('reads the source index from a stored key', () => {
    expect(storedPhotoIndex('photos/vestiaire:9/2')).toBe(2);
    expect(storedPhotoIndex('photos/vestiaire:9/0')).toBe(0);
    expect(storedPhotoIndex('photos/vestiaire:9')).toBeNull();
  });
});

describe('formatProductResponse image URLs', () => {
  it('uses the real index of sparse stored photos', () => {
    const out = formatProductResponse({
      id: 'vestiaire:9',
      stored_photos: JSON.stringify(['photos/vestiaire:9/2']),
      image_urls: JSON.stringify(['https://img/0', 'https://img/1', 'https://img/2']),
      thumbnail_url: 'https://img/0',
    } as any);
    expect(out.imageUrls).toEqual(['/img/vestiaire%3A9/2?w=1200&v=8']);
    expect(out.thumbnailUrl).toBe('/img/vestiaire%3A9/2?w=480&v=8');
    expect(out.sourceImageUrls[0]).toBe('https://img/0');
  });

  it('routes unstored listings through /img by source index', () => {
    const out = formatProductResponse({
      id: 'grailed:1',
      stored_photos: null,
      image_urls: JSON.stringify(['https://img/0', 'https://img/1']),
      thumbnail_url: 'https://img/0',
    } as any);
    expect(out.thumbnailUrl).toBe('/img/grailed%3A1/0?w=480&v=8');
    expect(out.imageUrls).toEqual([
      '/img/grailed%3A1/0?w=1200&v=8',
      '/img/grailed%3A1/1?w=1200&v=8',
    ]);
  });

  it('flags mislabeled when the photo label contradicts the seller', () => {
    const out = formatProductResponse({
      id: 'vestiaire:9',
      label_corrections: JSON.stringify([{ field: 'materials', from: { cashmere: -1 }, to: { wool: 100 } }]),
    } as any);
    expect(out.mislabeled).toBe(true);
    expect(out.labelCorrections).toEqual([{ field: 'materials', from: { cashmere: -1 }, to: { wool: 100 } }]);
  });

  it('does not flag mislabeled when the label only fills missing data', () => {
    const fills = formatProductResponse({
      id: 'vestiaire:9',
      label_corrections: JSON.stringify([
        { field: 'materials', from: {}, to: { wool: 100 } },
        { field: 'size_eu', from: null, to: '52' },
        { field: 'brand', to: 'Kiton' },
        { field: 'gender', from: null, to: 'women' },
      ]),
    } as any);
    expect(fills.mislabeled).toBe(false);
  });

  it('flags mislabeled when a correction contradicts a seller value or finds hidden vicuna', () => {
    const genderFlip = formatProductResponse({
      id: 'vestiaire:9',
      label_corrections: JSON.stringify([{ field: 'gender', from: 'men', to: 'women' }]),
    } as any);
    expect(genderFlip.mislabeled).toBe(true);

    const vicuna = formatProductResponse({
      id: 'vestiaire:9',
      label_corrections: JSON.stringify([{ field: 'vicuna_hidden', from: null, to: true }]),
    } as any);
    expect(vicuna.mislabeled).toBe(true);
  });

  it('does not flag mislabeled for a Milano Vice find alone, or without corrections', () => {
    const milano = formatProductResponse({
      id: 'vestiaire:9',
      label_corrections: JSON.stringify([{ field: 'milano_vice', from: null, to: true }]),
    } as any);
    expect(milano.mislabeled).toBe(false);

    const none = formatProductResponse({ id: 'vestiaire:9', label_corrections: null } as any);
    expect(none.mislabeled).toBe(false);
    expect(none.labelCorrections).toEqual([]);
  });

  it('exposes the text read from the photos', () => {
    const out = formatProductResponse({
      id: 'grailed:1',
      label_facts: JSON.stringify({ composition_text: '100% cashmere', size_text: 'IT 52', brand_text: 'Kiton', text: 'IT 52', photos: [1] }),
    } as any);
    expect(out.labelFacts).toEqual({ composition_text: '100% cashmere', size_text: 'IT 52', brand_text: 'Kiton', text: 'IT 52', photos: [1] });
  });
});
