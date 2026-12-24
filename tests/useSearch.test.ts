import { createElement } from 'react';
import { act, create } from 'react-test-renderer';
import { afterEach, expect, it, vi } from 'vitest';
import { useSearch } from '../frontend/src/hooks/useSearch';
import { api } from '../frontend/src/utils/api';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('never appends a new query to previous results after a failed filter change', async () => {
  vi.stubGlobal('window', { location: { origin: 'http://localhost' }, history: { replaceState: vi.fn() } });
  const page = (id: string, page: number) => ({
    data: { products: [{ id }], page, total: 2, totalPages: 2 }, error: null,
  });
  const request = vi.spyOn(api, 'searchProducts')
    .mockResolvedValueOnce(page('coat', 1))
    .mockResolvedValueOnce({ error: 'Offline', data: null })
    .mockResolvedValueOnce(page('suit-1', 1))
    .mockRejectedValueOnce(new Error('Retry this page'))
    .mockResolvedValueOnce(page('suit-2', 2));
  let state: ReturnType<typeof useSearch>;
  function Harness() {
    state = useSearch();
    return null;
  }
  let view: ReturnType<typeof create>;
  act(() => { view = create(createElement(Harness)); });
  try {
    await act(() => state.search({ garment: 'coat' }));
    expect(state.results?.products[0].id).toBe('coat');
    await act(() => state.search({ garment: 'suit' }));
    expect(state.error).toBe('Offline');
    expect(state.results).toBeNull();
    await act(() => state.loadMore());
    expect(request).toHaveBeenCalledTimes(2);

    await act(() => state.search());
    await act(() => state.loadMore());
    expect(state.results?.products.map(p => p.id)).toEqual(['suit-1']);
    expect(state.error).toBe('Retry this page');
    await act(() => state.loadMore());
    expect(state.error).toBeNull();
    expect(request.mock.calls[4][0]).toMatchObject({ garment: 'suit', page: 2 });
    expect(state.results?.products.map(p => p.id)).toEqual(['suit-1', 'suit-2']);
  } finally {
    act(() => view.unmount());
  }
});
