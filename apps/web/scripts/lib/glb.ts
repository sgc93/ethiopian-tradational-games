// Reads what the head build needs from a .glb: every triangle, with its node's transform applied,
// and the embedded images. Plain glTF 2.0 only: no Draco, no meshopt compression.
import { readFileSync } from 'node:fs';

interface Accessor {
  bufferView: number;
  byteOffset?: number;
  componentType: number;
  count: number;
  type: 'SCALAR' | 'VEC2' | 'VEC3' | 'VEC4' | 'MAT4';
  normalized?: boolean;
}
interface BufferView {
  byteOffset?: number;
  byteLength: number;
  byteStride?: number;
}
interface Primitive {
  attributes: Record<string, number>;
  indices?: number;
  mode?: number;
}
interface Node {
  mesh?: number;
  children?: number[];
  matrix?: number[];
  rotation?: number[];
  scale?: number[];
  translation?: number[];
}
interface Gltf {
  accessors: Accessor[];
  bufferViews: BufferView[];
  meshes: { primitives: Primitive[] }[];
  nodes: Node[];
  scenes: { nodes: number[] }[];
  scene?: number;
  images?: { bufferView: number; mimeType: string }[];
  extensionsRequired?: string[];
}

export interface Glb {
  json: Gltf;
  bin: Uint8Array;
}

export interface SourceMesh {
  position: Float32Array;
  uv: Float32Array;
  index: Uint32Array;
}

const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 } as const;
const BYTES: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };

export function readGlb(file: string): Glb {
  const buf = readFileSync(file);
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error(`${file} is not a .glb`);
  let at = 12;
  let json: Gltf | null = null;
  let bin: Uint8Array | null = null;
  while (at < buf.length) {
    const len = buf.readUInt32LE(at);
    const type = buf.readUInt32LE(at + 4);
    const body = buf.subarray(at + 8, at + 8 + len);
    if (type === 0x4e4f534a) json = JSON.parse(body.toString('utf8')) as Gltf;
    else if (type === 0x004e4942) bin = body;
    at += 8 + len;
  }
  if (!json || !bin) throw new Error(`${file} has no JSON or no binary chunk`);
  if (json.extensionsRequired?.length) throw new Error(`${file} needs ${json.extensionsRequired.join(', ')}, which this reader does not do`);
  return { json, bin };
}

function accessor({ json, bin }: Glb, index: number): { data: Float64Array; count: number; width: number } {
  const a = json.accessors[index]!;
  const view = json.bufferViews[a.bufferView]!;
  const width = WIDTH[a.type];
  const size = BYTES[a.componentType]!;
  const start = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const stride = view.byteStride ?? size * width;
  const dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  const read: Record<number, (o: number) => number> = {
    5120: (o) => dv.getInt8(o),
    5121: (o) => dv.getUint8(o),
    5122: (o) => dv.getInt16(o, true),
    5123: (o) => dv.getUint16(o, true),
    5125: (o) => dv.getUint32(o, true),
    5126: (o) => dv.getFloat32(o, true),
  };
  const get = read[a.componentType]!;
  const unit = a.normalized ? ({ 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 } as Record<number, number>)[a.componentType]! : 0;
  const data = new Float64Array(a.count * width);
  for (let i = 0; i < a.count; i++) {
    for (let k = 0; k < width; k++) {
      const v = get(start + i * stride + k * size);
      data[i * width + k] = unit ? Math.max(-1, v / unit) : v;
    }
  }
  return { data, count: a.count, width };
}

/** Column-major 4 × 4 product. */
function mul(a: number[], b: number[]): number[] {
  const o = new Array<number>(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] = o[c * 4 + r]! + a[k * 4 + r]! * b[c * 4 + k]!;
  return o;
}

function local(node: Node): number[] {
  if (node.matrix) return node.matrix;
  const [x, y, z, w] = (node.rotation ?? [0, 0, 0, 1]) as [number, number, number, number];
  const [sx, sy, sz] = (node.scale ?? [1, 1, 1]) as [number, number, number];
  const [tx, ty, tz] = (node.translation ?? [0, 0, 0]) as [number, number, number];
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1,
  ];
}

/** Every triangle of the file as one indexed mesh, in the file's own space. Every primitive must have uvs. */
export function meshOf(glb: Glb): SourceMesh {
  const { json } = glb;
  const parts: { prim: Primitive; m: number[] }[] = [];
  const walk = (index: number, parent: number[]) => {
    const node = json.nodes[index]!;
    const m = mul(parent, local(node));
    if (node.mesh !== undefined) for (const prim of json.meshes[node.mesh]!.primitives) parts.push({ prim, m });
    for (const child of node.children ?? []) walk(child, m);
  };
  for (const root of json.scenes[json.scene ?? 0]!.nodes) walk(root, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (const { prim, m } of parts) {
    if (prim.mode !== undefined && prim.mode !== 4) continue;
    const p = accessor(glb, prim.attributes.POSITION!);
    const base = position.length / 3;
    for (let i = 0; i < p.count; i++) {
      const x = p.data[i * 3]!;
      const y = p.data[i * 3 + 1]!;
      const z = p.data[i * 3 + 2]!;
      position.push(m[0]! * x + m[4]! * y + m[8]! * z + m[12]!, m[1]! * x + m[5]! * y + m[9]! * z + m[13]!, m[2]! * x + m[6]! * y + m[10]! * z + m[14]!);
    }
    if (prim.attributes.TEXCOORD_0 === undefined) throw new Error('a primitive has no uvs');
    const t = accessor(glb, prim.attributes.TEXCOORD_0);
    for (let i = 0; i < t.count * 2; i++) uv.push(t.data[i]!);
    if (prim.indices !== undefined) {
      const ix = accessor(glb, prim.indices);
      for (let i = 0; i < ix.count; i++) index.push(base + ix.data[i]!);
    } else for (let i = 0; i < p.count; i++) index.push(base + i);
  }
  return { position: new Float32Array(position), uv: new Float32Array(uv), index: new Uint32Array(index) };
}

/** The bytes of the file's nth embedded image (a JPEG, PNG or WebP as stored). */
export function imageOf({ json, bin }: Glb, n = 0): Uint8Array {
  const img = json.images?.[n];
  if (!img) throw new Error(`the file has no image ${n}`);
  const view = json.bufferViews[img.bufferView]!;
  return bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
}
