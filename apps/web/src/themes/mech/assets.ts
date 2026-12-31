import { useTexture } from '@react-three/drei';
import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import type { Detail } from '../../scene/board/bodyGeometry';
import { toBufferGeometry } from '../../scene/board/headGeometry';
import { decodeHead } from '../../scene/board/headPack';
import { loadBody } from '../../scene/board/useBoardGeometry';

/**
 * Where the machine theme's files are served from. They sit apart from the first download: the
 * service worker does not fetch them ahead of time, and they are counted against their own budget
 * (`scripts/check-size.mjs`), so someone who only ever plays the carved board never pays for them.
 */
export const MECH_FILES = '/themes/mech';

const PLATE = {
  plate: `${MECH_FILES}/plate-color.webp`,
  plateNormal: `${MECH_FILES}/plate-normal.webp`,
  plateRough: `${MECH_FILES}/plate-rough.webp`,
};

export type MechTextures = Record<keyof typeof PLATE, THREE.Texture>;

/** The armour plate the board and the arm are made of: colour, relief and roughness, all of which tile. */
export function useMechTextures(): MechTextures {
  const tex = useTexture(PLATE) as MechTextures;
  return useMemo(() => {
    for (const t of Object.values(tex)) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 8;
    }
    tex.plate.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }, [tex]);
}

export interface HeadTextures {
  head: THREE.Texture;
  headNormal: THREE.Texture;
}

/** A head's own painted colour and its relief as normals in the head's own space, at a detail level's size. */
export function useHeadTextures(detail: Detail): HeadTextures {
  const tex = useTexture({ head: `${MECH_FILES}/head-color-${detail}.webp`, headNormal: `${MECH_FILES}/head-normal-${detail}.webp` }) as HeadTextures;
  return useMemo(() => {
    tex.head.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }, [tex]);
}

export interface MechGeometry {
  body: THREE.BufferGeometry;
  /** One mechanical ibex head in its own space, or null when it could not be fetched. */
  head: THREE.BufferGeometry | null;
}

const heads = new Map<Detail, Promise<THREE.BufferGeometry | null>>();

function loadMechHead(detail: Detail): Promise<THREE.BufferGeometry | null> {
  let pending = heads.get(detail);
  if (!pending) {
    pending = fetch(`${MECH_FILES}/head-${detail}.bin`)
      .then((res) => {
        if (!res.ok) throw new Error(`machine head: ${res.status}`);
        return res.arrayBuffer();
      })
      .then((buffer) => toBufferGeometry(decodeHead(buffer)))
      .catch((e: unknown) => {
        console.warn('the machine board’s heads could not be loaded', e);
        return null;
      });
    heads.set(detail, pending);
  }
  return pending;
}

/** The machine board's geometry: the shared body and its own head. */
export function loadMechGeometry(detail: Detail): Promise<MechGeometry> {
  return Promise.all([loadBody(detail), loadMechHead(detail)]).then(([body, head]) => ({ body, head }));
}

/** The machine board's geometry, or null until it is ready. */
export function useMechGeometry(detail: Detail): MechGeometry | null {
  const [geometry, setGeometry] = useState<MechGeometry | null>(null);
  useEffect(() => {
    let live = true;
    setGeometry(null);
    loadMechGeometry(detail).then((g) => {
      if (live) setGeometry(g);
    });
    return () => {
      live = false;
    };
  }, [detail]);
  return geometry;
}
