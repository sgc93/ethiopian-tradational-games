import { useProgress } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { useScene } from './sceneStore';

/**
 * Mounts only once every sibling in its Suspense boundary has resolved, then waits for the board
 * (`built`) and for the frames to be quick again: the first frames with everything in the scene
 * upload the buffers and compile the shaders, a stall of a second or two that must not land in
 * the reveal. Each theme mounts one, beside whatever of its world loads pictures.
 */
export function WorldReady({ built }: { built: boolean }) {
  const probe = useRef({ idle: 0, quick: 0 });
  useEffect(() => {
    probe.current = { idle: 0, quick: 0 };
  }, [built]);
  useFrame((_, delta) => {
    if (!built || useScene.getState().worldReady) return;
    const p = probe.current;
    // The loaders flip busy and idle in bursts as textures arrive (the board's follow its geometry),
    // so wait for a continuous idle stretch, read here and not through a lagging render.
    if (useProgress.getState().active) {
      p.idle = 0;
      p.quick = 0;
      return;
    }
    p.idle += delta;
    // Then three quick frames in a row: enough for React to commit what arrived and draw it once.
    // A machine that never manages a quick frame still gets its game after three idle seconds.
    p.quick = delta < 0.1 ? p.quick + 1 : 0;
    if ((p.idle > 0.3 && p.quick >= 3) || p.idle > 3) useScene.setState({ worldReady: true });
  });
  return null;
}
