import { TOTAL_STONES } from '@etg/gebeta-rules';
import { useFrame } from '@react-three/fiber';
import { useMemo, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { STONE_SIZE, type Vec3 } from '../../scene/layout';
import { stoneMatrices } from '../../scene/Stones';
import { crystalMaterial } from './materials';

/** The crystals differ a little in the depth of their amber. */
const TINTS = ['#ffffff', '#ffe2b0', '#fff4de', '#ffd9a0', '#ffecc8'];

/**
 * The 48 stones as cut crystals with a core of light, drawn as one instanced mesh. They are
 * placed and turned each frame exactly as the carved board's pebbles are, from the same positions.
 */
export function MechStones({ positions, spins }: { positions: MutableRefObject<Vec3[]>; spins?: MutableRefObject<number[]> }) {
  const mesh = useMemo(() => {
    // A cut stone: twenty-sided, each face split in four and left flat, a little lower than it is wide.
    const geometry = new THREE.IcosahedronGeometry(STONE_SIZE * 0.5, 1);
    geometry.scale(1, 0.84, 0.93);
    geometry.computeVertexNormals();
    const m = new THREE.InstancedMesh(geometry, crystalMaterial(), TOTAL_STONES);
    m.castShadow = true;
    m.receiveShadow = true;
    m.frustumCulled = false; // instances move far from the shape's own bounds
    const tint = new THREE.Color();
    for (let id = 0; id < TOTAL_STONES; id++) m.setColorAt(id, tint.set(TINTS[id % TINTS.length]!));
    return m;
  }, []);
  const hidden = useMemo(() => new THREE.Matrix4().makeScale(0, 0, 0), []);

  useFrame(() => {
    const matrices = stoneMatrices(positions.current, TOTAL_STONES, spins?.current);
    for (let id = 0; id < TOTAL_STONES; id++) mesh.setMatrixAt(id, matrices[id] ?? hidden);
    mesh.instanceMatrix.needsUpdate = true;
  });

  return <primitive object={mesh} />;
}
