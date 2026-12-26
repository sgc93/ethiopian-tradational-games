import { afterEach, expect, test, vi } from 'vitest';
import { loadHead } from './headMesh';
import { encodeHead } from './headPack';

const tri = { position: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), normal: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]), uv: new Float32Array([0, 0, 1, 0, 0, 1]), index: new Uint32Array([0, 1, 2]) };

afterEach(() => vi.unstubAllGlobals());

test('loads and decodes the prebuilt head for a detail level', async () => {
  const bytes = encodeHead(tri);
  const fetchMock = vi.fn(async (url: string) => ({ ok: true, arrayBuffer: async () => bytes, url }));
  vi.stubGlobal('fetch', fetchMock);
  const head = await loadHead('half');
  expect(fetchMock.mock.calls[0]![0]).toBe('/models/ibex-head-half.bin');
  expect(head.index).toEqual(tri.index);
  expect(head.normal).toHaveLength(9);
});

test('a missing file rejects rather than returning rubbish', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) })));
  await expect(loadHead('full')).rejects.toThrow(/404/);
});
