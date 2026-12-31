import { useFrame } from '@react-three/fiber';
import { useMemo, useRef, type MutableRefObject } from 'react';
import * as THREE from 'three';
import type { HandCue } from '../../scene/handCue';
import type { Vec3 } from '../../scene/layout';
import { useScene } from '../../scene/sceneStore';
import { deviceEnv } from '../../state/settings';
import { ARM, REST_TIP, farSide, slideFor, solveArm, stowStep, type Side } from './arm/ik';
import type { MechTextures } from './assets';
import { AMBER, alloyMaterial, brassMaterial, steelMaterial } from './materials';

/** How quickly the fingertips close on where they are asked to be, per second: tight while holding stones, easier when travelling empty. */
const FOLLOW = { holding: 30, reaching: 11, resting: 5 };
/** How quickly the carriage runs along its rail to stay abreast of the fingertips. */
const SLIDE_RATE = 7;
const FINGERS = 3;
/** The fingers' spread from the gripper's axis, in radians: open, and closed about a handful. */
const SPREAD = { open: 0.62, closed: 0.3 };
/** Stowed, the carriage has sunk this far: under the board's body, between its feet. */
const STOW_DROP = 1.55;

const STILL = typeof window !== 'undefined' && deviceEnv().reducedMotion;

const damp = (rate: number, delta: number) => 1 - Math.exp(-rate * delta);
const ease = (t: number) => t * t * (3 - 2 * t);

/** Where the fingertips should be: the middle of the stones held, the place asked for, or the rest. */
function wanted(cue: HandCue, positions: readonly (Vec3 | undefined)[], out: THREE.Vector3): 'holding' | 'reaching' | 'resting' {
  if (cue.held.length > 0) {
    let n = 0;
    let top = -Infinity;
    out.set(0, 0, 0);
    for (const id of cue.held) {
      const p = positions[id];
      if (!p) continue;
      out.x += p[0];
      out.z += p[2];
      top = Math.max(top, p[1]);
      n++;
    }
    if (n > 0) {
      // The fingertips reach to the middle of the handful, a little below its topmost stone.
      out.set(out.x / n, top - 0.06, out.z / n);
      return 'holding';
    }
  }
  if (cue.reach) {
    out.set(...cue.reach);
    return 'reaching';
  }
  return 'resting';
}

/**
 * The sowing arm. It does what a player's hand does on the carved board: travels to the cup,
 * closes on the stones, carries them along and lets them go one by one, then folds away. It is
 * told nothing but what the hand holds and where it is wanted (`HandCue`); the stones themselves
 * are moved by the same playback as ever, and the arm keeps its fingers about them.
 *
 * It works from the side of the board away from the camera, so it never stands between a player
 * and the cups: when the seats change it folds, sinks under the board and comes up on the other
 * rail. It is modelled on the −z side; on the other it is the same arm mirrored.
 */
export function Arm({ tex, hand, positions }: { tex: MechTextures; hand: MutableRefObject<HandCue>; positions: MutableRefObject<Vec3[]> }) {
  const alloy = useMemo(() => alloyMaterial(tex), [tex]);
  const pale = useMemo(() => alloyMaterial(tex, '#e9dfcb'), [tex]);
  const steel = useMemo(steelMaterial, []);
  const brass = useMemo(brassMaterial, []);
  const lamp = useMemo(() => new THREE.MeshBasicMaterial({ color: AMBER.clone().multiplyScalar(0.25), toneMapped: false }), []);

  const root = useRef<THREE.Group>(null);
  const carriage = useRef<THREE.Group>(null);
  const turret = useRef<THREE.Group>(null);
  const upper = useRef<THREE.Group>(null);
  const fore = useRef<THREE.Group>(null);
  const wrist = useRef<THREE.Group>(null);
  const fingers = useRef<(THREE.Group | null)[]>([]);
  const state = useRef({
    /** The fingertips, in the arm's own (unmirrored) space. */
    tip: new THREE.Vector3(...REST_TIP),
    slide: 0,
    grip: 1,
    side: farSide(useScene.getState().seat),
    stow: 0,
    target: new THREE.Vector3(),
    /** A clock of its own, for the small movements it makes at rest. */
    idle: 0,
  });

  useFrame((_, dt) => {
    const delta = Math.min(dt, 0.05);
    const s = state.current;
    const want = farSide(useScene.getState().seat);
    const next = stowStep({ side: s.side, stow: s.stow }, want, delta);
    s.side = next.side;
    s.stow = next.stow;

    let doing = wanted(hand.current, positions.current, s.target);
    // The arm's own space is the −z side's; on the +z side the world is mirrored in z.
    if (doing !== 'resting') s.target.z *= -s.side;
    // Folding away or coming up, it does nothing else.
    if (doing === 'resting' || s.stow > 0) {
      s.target.set(...REST_TIP);
      // At rest it is never dead still: it hovers a little, and drifts along its rail, like a thing kept powered.
      if (s.stow === 0 && !STILL) {
        s.idle += delta;
        s.target.y += 0.035 * Math.sin(s.idle * 1.15);
        s.target.x += 0.22 * Math.sin(s.idle * 0.31);
      }
      if (s.stow > 0) {
        s.target.y -= 0.55 * ease(s.stow);
        doing = 'resting';
      }
    }
    s.tip.lerp(s.target, damp(s.stow > 0 ? 9 : FOLLOW[doing], delta));
    s.slide += (slideFor(s.stow > 0 ? 0 : s.tip.x) - s.slide) * damp(SLIDE_RATE, delta);
    s.grip += ((doing === 'holding' ? 0 : 1) - s.grip) * damp(16, delta);

    const pose = solveArm([s.tip.x, s.tip.y, s.tip.z], s.slide);
    if (root.current) {
      root.current.scale.z = -s.side;
      root.current.position.y = -STOW_DROP * ease(s.stow);
    }
    if (carriage.current) carriage.current.position.x = pose.slide;
    if (turret.current) turret.current.rotation.y = pose.yaw;
    if (upper.current) upper.current.rotation.x = -pose.shoulder;
    if (fore.current) fore.current.rotation.x = pose.elbow;
    if (wrist.current) wrist.current.rotation.x = pose.wrist;
    const spread = SPREAD.closed + (SPREAD.open - SPREAD.closed) * s.grip;
    for (const finger of fingers.current) if (finger) finger.rotation.x = -spread;
    // The wrist's lamp burns while the arm holds stones.
    lamp.color.copy(AMBER).multiplyScalar(0.25 + 2.2 * (1 - s.grip));
  });

  const railLength = ARM.travel * 2 + 0.9;
  return (
    <group>
      {/* A rail along each side of the board, just under the top's edge: the arm rides whichever is far from the camera. */}
      {([-1, 1] as Side[]).map((side) => (
        <group key={side} scale-z={-side}>
          <mesh position={[0, ARM.railY, ARM.railZ]} material={steel} castShadow receiveShadow>
            <boxGeometry args={[railLength, 0.05, 0.1]} />
          </mesh>
          {[-railLength / 2 + 0.06, -railLength / 6, railLength / 6, railLength / 2 - 0.06].map((x) => (
            <mesh key={x} position={[x, ARM.railY - 0.01, ARM.railZ + 0.035]} material={alloy} castShadow>
              <boxGeometry args={[0.12, 0.11, 0.1]} />
            </mesh>
          ))}
        </group>
      ))}

      <group ref={root}>
        <group ref={carriage}>
          {/* The carriage that rides the rail, and the turntable on it, standing clear of the board. */}
          <mesh position={[0, ARM.railY + 0.02, ARM.shoulderZ + 0.02]} material={alloy} castShadow>
            <boxGeometry args={[0.5, 0.26, 0.3]} />
          </mesh>
          <mesh position={[0, ARM.railY + 0.2, ARM.shoulderZ]} material={steel} castShadow>
            <cylinderGeometry args={[0.17, 0.2, 0.1, 20]} />
          </mesh>
          <group ref={turret} position={[0, ARM.shoulderY, ARM.shoulderZ]}>
            <mesh position={[0, -0.1, 0]} material={pale} castShadow>
              <cylinderGeometry args={[0.17, 0.21, 0.2, 24]} />
            </mesh>
            <mesh rotation-z={Math.PI / 2} material={steel} castShadow>
              <cylinderGeometry args={[0.15, 0.15, 0.4, 24]} />
            </mesh>
            {/* The shoulder's two brass caps, the same brass as the cups' studs. */}
            {[-0.21, 0.21].map((x) => (
              <mesh key={x} position={[x, 0, 0]} rotation-z={Math.PI / 2} material={brass}>
                <cylinderGeometry args={[0.085, 0.085, 0.03, 20]} />
              </mesh>
            ))}

            <group ref={upper}>
              {/* The upper arm: two side plates and a piston between them. */}
              {[-0.125, 0.125].map((x) => (
                <mesh key={x} position={[x, 0, ARM.upper / 2]} material={alloy} castShadow>
                  <boxGeometry args={[0.055, 0.22, ARM.upper]} />
                </mesh>
              ))}
              <mesh position={[0, 0.015, ARM.upper / 2]} material={pale} castShadow>
                <boxGeometry args={[0.2, 0.11, ARM.upper * 0.74]} />
              </mesh>
              <mesh position={[0, -0.1, ARM.upper * 0.42]} rotation-x={Math.PI / 2} material={steel} castShadow>
                <cylinderGeometry args={[0.036, 0.036, ARM.upper * 0.7, 12]} />
              </mesh>

              <group ref={fore} position={[0, 0, ARM.upper]}>
                <mesh rotation-z={Math.PI / 2} material={steel} castShadow>
                  <cylinderGeometry args={[0.13, 0.13, 0.36, 22]} />
                </mesh>
                <mesh position={[0, 0, ARM.fore / 2]} material={pale} castShadow>
                  <boxGeometry args={[0.17, 0.15, ARM.fore]} />
                </mesh>
                <mesh position={[0, 0.095, ARM.fore * 0.5]} rotation-x={Math.PI / 2} material={steel} castShadow>
                  <cylinderGeometry args={[0.026, 0.026, ARM.fore * 0.8, 10]} />
                </mesh>

                <group ref={wrist} position={[0, 0, ARM.fore]}>
                  <mesh rotation-z={Math.PI / 2} material={steel} castShadow>
                    <cylinderGeometry args={[0.1, 0.1, 0.26, 18]} />
                  </mesh>
                  {/* The gripper: a palm on the wrist's axis and three two-jointed fingers round it. */}
                  <mesh position={[0, 0, 0.1]} rotation-x={Math.PI / 2} material={alloy} castShadow>
                    <cylinderGeometry args={[0.12, 0.14, 0.1, 20]} />
                  </mesh>
                  <mesh position={[0, 0, 0.165]} rotation-x={Math.PI / 2} material={lamp}>
                    <cylinderGeometry args={[0.07, 0.07, 0.02, 18]} />
                  </mesh>
                  {Array.from({ length: FINGERS }, (_, i) => (
                    <group key={i} rotation-z={(i * Math.PI * 2) / FINGERS} position={[0, 0, 0.14]}>
                      <group ref={(g) => void (fingers.current[i] = g)} position={[0, 0.1, 0]}>
                        <mesh position={[0, 0, 0.09]} material={steel} castShadow>
                          <boxGeometry args={[0.065, 0.045, 0.18]} />
                        </mesh>
                        <group position={[0, 0, 0.18]} rotation-x={0.75}>
                          <mesh position={[0, 0, 0.08]} material={pale} castShadow>
                            <boxGeometry args={[0.055, 0.04, 0.16]} />
                          </mesh>
                        </group>
                      </group>
                    </group>
                  ))}
                </group>
              </group>
            </group>
          </group>
        </group>
      </group>
    </group>
  );
}
