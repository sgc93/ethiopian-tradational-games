import type { Detail } from './bodyGeometry';
import type { GeometryData } from './headGeometry';
import { decodeHead } from './headPack';

/**
 * The prebuilt Walia ibex head (horns and all, head-local), made offline by
 * `scripts/build-heads.ts` from the carved model and shipped in `public/models`.
 */
export async function loadHead(detail: Detail): Promise<GeometryData> {
  const url = `/models/ibex-head-${detail}.bin`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`ibex head ${url}: ${res.status}`);
  return decodeHead(await res.arrayBuffer());
}
