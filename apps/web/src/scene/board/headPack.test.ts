import { expect, test } from 'vitest';
import { decodeHead, encodeHead, type PackedMesh } from './headPack';

function mesh(seed: number, verts: number, tris: number): PackedMesh {
  const position = new Float32Array(verts * 3);
  const uv = new Float32Array(verts * 2);
  for (let i = 0; i < position.length; i++) position[i] = Math.sin(seed + i) * 2;
  for (let i = 0; i < uv.length; i++) uv[i] = (Math.cos(seed * 3 + i) + 1) / 2;
  const normal = new Float32Array(verts * 3);
  for (let i = 0; i < verts; i++) {
    const [x, y, z] = [Math.sin(seed + i), Math.cos(seed * 2 + i), Math.sin(seed * 5 + i * 3)];
    const l = Math.hypot(x, y, z);
    normal.set([x / l, y / l, z / l], i * 3);
  }
  const index = new Uint32Array(tris * 3);
  for (let i = 0; i < index.length; i++) index[i] = (i * 7 + seed) % verts;
  return { position, normal, uv, index };
}

test('a head survives encoding and decoding: positions to a tenth of a millimetre, normals to a degree or so', () => {
  const head = mesh(1, 500, 900);
  const bytes = encodeHead(head);
  expect(bytes.byteLength).toBeLessThan(500 * 13 + 900 * 6 + 60);
  const back = decodeHead(bytes);
  expect(back.index).toEqual(head.index);
  expect(back.position.length).toBe(head.position.length);
  for (let i = 0; i < head.position.length; i++) expect(Math.abs(back.position[i]! - head.position[i]!)).toBeLessThan(0.002);
  for (let i = 0; i < head.uv.length; i++) expect(Math.abs(back.uv[i]! - head.uv[i]!)).toBeLessThan(0.001);
  for (let i = 0; i < head.normal.length; i++) expect(Math.abs(back.normal[i]! - head.normal[i]!)).toBeLessThan(0.02);
});

test('a head with more than 65,535 vertices keeps its indices whole', () => {
  const head = mesh(2, 70000, 10);
  head.index.set([0, 69999, 65536]);
  expect(Array.from(decodeHead(encodeHead(head)).index.subarray(0, 3))).toEqual([0, 69999, 65536]);
});

test('decoding refuses bytes that are not a head, the old three-part head set among them', () => {
  expect(() => decodeHead(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]).buffer)).toThrow(/ibex head/);
  const old = new Uint8Array(64);
  new DataView(old.buffer).setUint32(0, 0x32584249, true); // "IBX2"
  expect(() => decodeHead(old.buffer)).toThrow(/ibex head/);
});
