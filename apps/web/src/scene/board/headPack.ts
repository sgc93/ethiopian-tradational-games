import type { GeometryData } from './headGeometry';

/** A mesh ready to pack: positions, unit normals, uvs and triangle indices. */
export interface PackedMesh {
  position: Float32Array;
  normal: Float32Array;
  uv: Float32Array;
  index: Uint32Array;
}

const MAGIC = 0x33584249; // "IBX3"

/**
 * The prebuilt ibex head (horns and all, one mesh) as one small binary: a magic word, the counts,
 * the bounds, positions as 16-bit fractions of the bounds, normals as signed bytes, uvs as 16-bit
 * fractions, and 16- or 32-bit indices.
 */
export function encodeHead(m: PackedMesh): ArrayBuffer {
  const verts = m.position.length / 3;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < verts; i++) {
    for (let k = 0; k < 3; k++) {
      const x = m.position[i * 3 + k]!;
      min[k] = Math.min(min[k]!, x);
      max[k] = Math.max(max[k]!, x);
    }
  }
  const wide = verts > 65535;
  const header = new ArrayBuffer(4 + 8 + 24);
  const dv = new DataView(header);
  dv.setUint32(0, MAGIC, true);
  dv.setUint32(4, verts, true);
  dv.setUint32(8, (m.index.length << 1) | (wide ? 1 : 0), true);
  for (let k = 0; k < 3; k++) {
    dv.setFloat32(12 + k * 4, min[k]!, true);
    dv.setFloat32(24 + k * 4, max[k]! - min[k]! || 1, true);
  }
  const pos = new Uint16Array(verts * 3);
  for (let i = 0; i < verts; i++) {
    for (let k = 0; k < 3; k++) {
      const span = max[k]! - min[k]! || 1;
      pos[i * 3 + k] = Math.round(((m.position[i * 3 + k]! - min[k]!) / span) * 65535);
    }
  }
  const nrm = new Int8Array(verts * 3);
  for (let i = 0; i < nrm.length; i++) nrm[i] = Math.round(Math.max(-1, Math.min(1, m.normal[i]!)) * 127);
  const uv = new Uint16Array(verts * 2);
  for (let i = 0; i < uv.length; i++) uv[i] = Math.round(Math.min(1, Math.max(0, m.uv[i]!)) * 65535);
  const index = wide ? new Uint32Array(m.index) : new Uint16Array(m.index);
  // Each array padded to a 4-byte boundary.
  const chunks = [header, pad(pos.buffer), pad(nrm.buffer), pad(uv.buffer), pad(index.buffer)];
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.byteLength, 0));
  let at = 0;
  for (const c of chunks) {
    out.set(new Uint8Array(c), at);
    at += c.byteLength;
  }
  return out.buffer;
}

function pad(buffer: ArrayBufferLike): ArrayBuffer {
  const rem = buffer.byteLength % 4;
  if (rem === 0) return buffer as ArrayBuffer;
  const out = new Uint8Array(buffer.byteLength + 4 - rem);
  out.set(new Uint8Array(buffer));
  return out.buffer;
}

const align = (n: number) => n + ((4 - (n % 4)) % 4);

/** Reads a head back into geometry data. Throws on anything that is not one. */
export function decodeHead(buffer: ArrayBuffer): GeometryData {
  const dv = new DataView(buffer);
  if (buffer.byteLength < 36 || dv.getUint32(0, true) !== MAGIC) throw new Error('not an ibex head');
  const verts = dv.getUint32(4, true);
  const packedIndex = dv.getUint32(8, true);
  const indexCount = packedIndex >>> 1;
  const wide = (packedIndex & 1) === 1;
  const min = [0, 1, 2].map((k) => dv.getFloat32(12 + k * 4, true));
  const span = [0, 1, 2].map((k) => dv.getFloat32(24 + k * 4, true));
  let at = 36;
  const pos = new Uint16Array(buffer, at, verts * 3);
  at += align(verts * 3 * 2);
  const nrm = new Int8Array(buffer, at, verts * 3);
  at += align(verts * 3);
  const uvq = new Uint16Array(buffer, at, verts * 2);
  at += align(verts * 2 * 2);
  const index = wide ? new Uint32Array(new Uint32Array(buffer, at, indexCount)) : new Uint32Array(new Uint16Array(buffer, at, indexCount));
  const position = new Float32Array(verts * 3);
  for (let i = 0; i < verts; i++) for (let k = 0; k < 3; k++) position[i * 3 + k] = min[k]! + (pos[i * 3 + k]! / 65535) * span[k]!;
  const normal = new Float32Array(verts * 3);
  for (let i = 0; i < verts; i++) {
    const x = nrm[i * 3]!;
    const y = nrm[i * 3 + 1]!;
    const z = nrm[i * 3 + 2]!;
    const l = Math.hypot(x, y, z) || 1;
    normal[i * 3] = x / l;
    normal[i * 3 + 1] = y / l;
    normal[i * 3 + 2] = z / l;
  }
  const uv = new Float32Array(verts * 2);
  for (let i = 0; i < uv.length; i++) uv[i] = uvq[i]! / 65535;
  return { position, normal, uv, index };
}
