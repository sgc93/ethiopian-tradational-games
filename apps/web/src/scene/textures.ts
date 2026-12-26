import { useTexture } from '@react-three/drei';
import { useMemo } from 'react';
import * as THREE from 'three';
import { BLUEPRINT } from './board/blueprint';
import type { Detail } from './board/bodyGeometry';
import type { BoardTextures } from './board/woodMaterial';

const boardFiles = (detail: Detail) => ({
  map: '/textures/wood-color.webp',
  woodNormal: '/textures/wood-normal.webp',
  woodRough: '/textures/wood-rough.webp',
  end: '/textures/endgrain-color.webp',
  band: '/textures/band-normal.webp',
  bandHeight: '/textures/band-height.webp',
  head: `/textures/ibex-head-color-${detail}.webp`,
  headNormal: `/textures/ibex-head-normal-${detail}.webp`,
});

/**
 * The board's textures, loaded once: the long grain (with its relief and roughness) and the end
 * grain, which the wood's shader lays through the block itself; the carved band's normals and
 * height, which repeat round the side on its uvs; and the ibex head's colour and normals, at the
 * size the detail level calls for.
 */
export function useBoardTextures(detail: Detail): BoardTextures {
  const tex = useTexture(boardFiles(detail)) as Record<keyof ReturnType<typeof boardFiles>, THREE.Texture>;
  return useMemo(() => {
    for (const t of Object.values(tex)) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 8;
    }
    // The head's maps are an atlas on its own uvs: they do not repeat.
    tex.head.wrapS = tex.head.wrapT = tex.headNormal.wrapS = tex.headNormal.wrapT = THREE.ClampToEdgeWrapping;
    tex.head.colorSpace = THREE.SRGBColorSpace;
    tex.map.colorSpace = THREE.SRGBColorSpace;
    tex.end.colorSpace = THREE.SRGBColorSpace;
    // The end grain's rings are about its centre and do not tile: mirror it rather than cut it.
    tex.end.wrapS = tex.end.wrapT = THREE.MirroredRepeatWrapping;
    tex.band.repeat.set(BLUEPRINT.band.repeats, 1);
    tex.bandHeight.repeat.set(BLUEPRINT.band.repeats, 1);
    return tex;
  }, [tex]);
}
