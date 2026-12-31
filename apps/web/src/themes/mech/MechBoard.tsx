import { HOLES, type HoleIndex, type Player } from '@etg/gebeta-rules';
import { useFrame } from '@react-three/fiber';
import { Component, Suspense, useMemo, useRef, type MutableRefObject, type ReactNode } from 'react';
import * as THREE from 'three';
import { BLUEPRINT } from '../../scene/board/blueprint';
import type { Detail } from '../../scene/board/bodyGeometry';
import { headPlacement } from '../../scene/board/headGeometry';
import { now, useFeedback } from '../../scene/feedback/feedbackStore';
import type { HandCue } from '../../scene/handCue';
import type { Vec3 } from '../../scene/layout';
import { deviceEnv } from '../../state/settings';
import { useHeadTextures, useMechGeometry, useMechTextures, type MechGeometry } from './assets';
import { makeBandTextures } from './band';
import { cupGlow } from './glow';
import { CUPS, bowlLight, eyeLevel, headYaw, watched } from './life';
import { alloyMaterial, bandMaterial, bowlMaterial, deckMaterial, headMaterial, type BandLife } from './materials';

/** The head at end A stands over player 0's store, the one at end B over player 1's. */
const ENDS = (['A', 'B'] as const).map((end, player) => ({ end, player: player as Player, ...headPlacement(end, BLUEPRINT) }));
const STILL = typeof window !== 'undefined' && deviceEnv().reducedMotion;
const damp = (rate: number, delta: number) => 1 - Math.exp(-rate * delta);

interface Life {
  positions: MutableRefObject<Vec3[]>;
  hand: MutableRefObject<HandCue>;
  /** Whose move it is, or null between games. */
  mover: Player | null;
}

interface Props extends Life {
  detail: Detail;
  playable: ReadonlySet<HoleIndex>;
  suggested: HoleIndex | null;
}

/**
 * Keeps the deck's lights in step with the game: the contact studs round a cup that can be played
 * burn low and breathe, a cup a stone has just landed in flares, and a store flares as a capture
 * reaches it. Written straight into the array the deck's shader reads.
 */
function useDeckGlow(glow: Float32Array, playable: ReadonlySet<HoleIndex>, suggested: HoleIndex | null) {
  useFrame(({ clock }) => {
    const t = now();
    const { events, hover } = useFeedback.getState();
    for (let cup = 0; cup < HOLES + 2; cup++) {
      glow[cup] = cupGlow(cup, { playable, suggested, hover, events, at: t, clock: clock.elapsedTime });
    }
  });
}

/** The cups' walls take the light of the stones lying in them, easing as stones come and go. */
function useBowlLight(light: Float32Array, positions: MutableRefObject<Vec3[]>) {
  const want = useMemo(() => new Float32Array(CUPS), []);
  useFrame((_, dt) => {
    bowlLight(positions.current, want);
    const k = damp(7, Math.min(dt, 0.05));
    for (let i = 0; i < CUPS; i++) light[i] = light[i]! + (want[i]! - light[i]!) * k;
  });
}

/** The band's light runs round its channel, and the side of whoever is to move burns higher. Player 0 sits on the +z side. */
function useBandLife(life: BandLife, mover: Player | null) {
  useFrame((_, dt) => {
    const delta = Math.min(dt, 0.05);
    if (!STILL) life.flow.value = (life.flow.value + delta * 1.5) % (Math.PI * 2);
    const want = mover === null ? 0 : mover === 0 ? 1 : -1;
    life.turn.value += (want - life.turn.value) * damp(3, delta);
  });
}

function Heads({ geometry, material }: { geometry: THREE.BufferGeometry; material: THREE.Material }) {
  return (
    <>
      {ENDS.map((h) => (
        <mesh key={h.end} geometry={geometry} material={material} position={h.position} rotation-y={h.turn} castShadow receiveShadow />
      ))}
    </>
  );
}

/** The heads in their own paint, which is fetched apart from the plate so that neither waits for the other. */
function PaintedHeads({ geometry, detail, positions, hand, mover }: Life & { geometry: THREE.BufferGeometry; detail: Detail }) {
  const tex = useHeadTextures(detail);
  const eyes = useMemo(() => ENDS.map(() => ({ value: 0.6 })), []);
  const materials = useMemo(() => eyes.map((eye) => headMaterial(tex, eye)), [tex, eyes]);
  const meshes = useRef<(THREE.Mesh | null)[]>([]);
  const yaw = useRef(ENDS.map(() => 0));
  useFrame(({ clock }, dt) => {
    const delta = Math.min(dt, 0.05);
    const at = now();
    const { events } = useFeedback.getState();
    const target = STILL ? null : watched(hand.current, positions.current);
    ENDS.forEach((h, i) => {
      // The eyes: low while its player waits, breathing while it is to move, a flare when it captures.
      let sinceCapture: number | null = null;
      for (const e of events) if (e.kind === 'captured' && e.by === h.player) sinceCapture = at - e.at;
      const level = eyeLevel({ toMove: mover === h.player, sinceCapture, clock: STILL ? 0 : clock.elapsedTime });
      eyes[i]!.value += (level - eyes[i]!.value) * damp(9, delta);
      // The head glances at what the arm is doing, and is never quite still otherwise.
      const idle = STILL ? 0 : 0.012 * Math.sin(clock.elapsedTime * 0.5 + i * 2.1);
      const want = headYaw(h.position[0], h.turn, target) + idle;
      yaw.current[i] = yaw.current[i]! + (want - yaw.current[i]!) * damp(3.5, delta);
      const mesh = meshes.current[i];
      if (mesh) mesh.rotation.y = h.turn + yaw.current[i]!;
    });
  });
  return (
    <>
      {ENDS.map((h, i) => (
        <mesh key={h.end} ref={(m) => void (meshes.current[i] = m)} geometry={geometry} material={materials[i]} position={h.position} rotation-y={h.turn} castShadow receiveShadow />
      ))}
    </>
  );
}

function Armoured({ geometry, detail, playable, suggested, positions, hand, mover }: Props & { geometry: MechGeometry }) {
  const tex = useMechTextures();
  const glow = useMemo(() => new Float32Array(CUPS), []);
  const light = useMemo(() => new Float32Array(CUPS), []);
  const life = useMemo<BandLife>(() => ({ flow: { value: 0 }, turn: { value: 0 } }), []);
  const band = useMemo(makeBandTextures, []);
  const body = useMemo(() => [deckMaterial(tex, glow), bandMaterial(tex, band, life), bowlMaterial(light)], [tex, glow, band, life, light]);
  const bare = useMemo(() => alloyMaterial(tex), [tex]);
  useDeckGlow(glow, playable, suggested);
  useBowlLight(light, positions);
  useBandLife(life, mover);
  return (
    <group>
      <mesh geometry={geometry.body} material={body} castShadow receiveShadow />
      {geometry.head && (
        <Boundary fallback={<Heads geometry={geometry.head} material={bare} />}>
          <Suspense fallback={null}>
            <PaintedHeads geometry={geometry.head} detail={detail} positions={positions} hand={hand} mover={mover} />
          </Suspense>
        </Boundary>
      )}
    </group>
  );
}

/** Bare alloy, for when the theme's pictures cannot be loaded: the board is still there to play on. */
function Bare({ geometry }: { geometry: MechGeometry }) {
  const materials = useMemo(() => {
    const alloy = new THREE.MeshStandardMaterial({ color: '#cbbb9c', roughness: 0.6, metalness: 0.25 });
    const bowls = new THREE.MeshStandardMaterial({ color: '#b9ad95', roughness: 0.35 });
    return { body: [alloy, alloy, bowls], head: alloy };
  }, []);
  return (
    <group>
      <mesh geometry={geometry.body} material={materials.body} castShadow receiveShadow />
      {geometry.head && <Heads geometry={geometry.head} material={materials.head} />}
    </group>
  );
}

class Boundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/**
 * The board as a machine: the same body as the carved board, cup for cup, in armour plate, with
 * the band's zigzag as a channel of light round its side and a mechanical ibex head at each end.
 * Nothing until the geometry is built.
 */
export function MechBoard(props: Props) {
  const geometry = useMechGeometry(props.detail);
  if (!geometry) return null;
  return (
    <Boundary fallback={<Bare geometry={geometry} />}>
      <Suspense fallback={<Bare geometry={geometry} />}>
        <Armoured geometry={geometry} {...props} />
      </Suspense>
    </Boundary>
  );
}
