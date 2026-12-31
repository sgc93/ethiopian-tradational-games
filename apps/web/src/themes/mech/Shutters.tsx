import type { Player } from '@etg/gebeta-rules';
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { latest, now, useFeedback } from '../../scene/feedback/feedbackStore';
import { STORE_RADIUS, storeCenter, type Vec3 } from '../../scene/layout';
import { useScene } from '../../scene/sceneStore';
import { LEAVES, REST_OPEN, leafSwing, shutterTarget } from './iris';
import { leafMaterial } from './materials';

/** The leaves lie this far below the board's top, under the cup's lip. */
const LEAF_Y = -0.05;
/** Each leaf is tipped a little about its own radius, so each one's edge lies over the next. */
const LEAF_TILT = 0.05;
/** How quickly the leaves answer, per second. */
const RESPONSE = 9;

/**
 * One leaf, drawn about its pin (the origin): a wedge of the cup's disc whose point is the cup's
 * centre when shut. A little wider than a ninth of the circle, so neighbours overlap.
 */
function leafGeometry(radius: number): THREE.BufferGeometry {
  const sweep = ((Math.PI * 2) / LEAVES) * 1.45;
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(-radius, 0);
  const steps = 10;
  for (let i = steps; i >= 0; i--) {
    const t = (sweep * i) / steps;
    shape.lineTo(radius * Math.cos(t) - radius, radius * Math.sin(t));
  }
  const g = new THREE.ShapeGeometry(shape);
  g.rotateX(-Math.PI / 2);
  return g;
}

function Shutter({ player, positions }: { player: Player; positions: MutableRefObject<Vec3[]> }) {
  const [cx, , cz] = storeCenter(player);
  const radius = STORE_RADIUS + 0.01;
  const geometry = useMemo(() => leafGeometry(radius), [radius]);
  const material = useMemo(() => leafMaterial(new THREE.Vector2(cx, cz), radius), [cx, cz, radius]);
  const leaves = useRef<(THREE.Mesh | null)[]>([]);
  const open = useRef(REST_OPEN);

  useFrame((_, delta) => {
    const captured = latest(useFeedback.getState().events, 'captured');
    const since = captured && captured.by === player ? now() - captured.at : -1;
    const mode = useScene.getState().mode;
    let atLeaves = false;
    for (const p of positions.current) {
      if (!p || p[1] < LEAF_Y - 0.1) continue;
      if (Math.hypot(p[0] - cx, p[2] - cz) < radius * 1.05) {
        atLeaves = true;
        break;
      }
    }
    const target = shutterTarget(since, atLeaves, mode === 'round-end' || mode === 'result');
    open.current += (target - open.current) * Math.min(1, delta * RESPONSE);
    const swing = leafSwing(open.current);
    for (const leaf of leaves.current) if (leaf) leaf.rotation.y = -swing;
  });

  return (
    <group position={[cx, LEAF_Y, cz]}>
      {Array.from({ length: LEAVES }, (_, i) => (
        <group key={i} rotation-y={(i * Math.PI * 2) / LEAVES}>
          <mesh ref={(m) => void (leaves.current[i] = m)} geometry={geometry} material={material} position={[radius, 0, 0]} rotation-x={-LEAF_TILT} receiveShadow />
        </group>
      ))}
    </group>
  );
}

/**
 * The iris shutters over the two stores. Each rests a little open, so the stones inside can be
 * glimpsed, opens wide as a capture comes in (or while anything is passing through it), and stays
 * open while a round's holdings are being shown.
 */
export function Shutters({ positions }: { positions: MutableRefObject<Vec3[]> }) {
  return (
    <>
      <Shutter player={0} positions={positions} />
      <Shutter player={1} positions={positions} />
    </>
  );
}
