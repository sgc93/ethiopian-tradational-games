import { useTexture } from '@react-three/drei';
import { Component, Suspense, useMemo, type ReactNode } from 'react';
import * as THREE from 'three';
import { BLUEPRINT } from '../../../scene/board/blueprint';
import { GROUND_Y } from '../../../scene/layout';
import { MECH_FILES } from '../assets';
import { SKY } from './sky';

const GROUND_RADIUS = 2600;
/** One tile of the rock picture covers this many board units (0.65 m): its slabs come out a hand or two across. */
const ROCK_TILE = 13;
/** The pad the board stands on: half its length and width, its corner radius and its thickness. */
export const PAD = { x: 10.5, z: 5.6, corner: 0.9, thickness: 0.09 };
const HORIZON_RADIUS = 1750;
/** The horizon picture is four times as wide as it is tall and goes round a quarter of the sky, a little flattened: far mesas sit low. */
const HORIZON_HEIGHT = ((Math.PI * HORIZON_RADIUS) / 8) * 0.85;
/** How far the picture's own ground line sits above its bottom edge, as a share of its height. */
const HORIZON_FOOT = 0.37;

/**
 * The desert floor: cracked red rock out to the haze. The picture tiles, so two sizes of it are
 * blended by a slow noise and the colour drifts from rust to pale sand in broad patches, which
 * keeps the repeat from showing.
 */
function Ground() {
  const tex = useTexture({ map: `${MECH_FILES}/rock-color.webp`, normalMap: `${MECH_FILES}/rock-normal.webp` });
  const material = useMemo(() => {
    for (const t of Object.values(tex)) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set((GROUND_RADIUS * 2) / ROCK_TILE, (GROUND_RADIUS * 2) / ROCK_TILE);
      t.anisotropy = 8;
    }
    tex.map.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.MeshStandardMaterial({ map: tex.map, normalMap: tex.normalMap, normalScale: new THREE.Vector2(1.0, 1.0), roughness: 0.95, metalness: 0 });
    m.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\n  varying vec2 vGround;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vGround = position.xy;');
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
  varying vec2 vGround;
  float groundHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float groundNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(groundHash(i), groundHash(i + vec2(1.0, 0.0)), f.x), mix(groundHash(i + vec2(0.0, 1.0)), groundHash(i + vec2(1.0, 1.0)), f.x), f.y);
  }`,
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
  // The same rock three times as large, turned a quarter, where a slow noise says so.
  vec3 wide = texture2D(map, vMapUv.yx * 0.43 + 0.37).rgb;
  float patch_ = smoothstep(0.35, 0.65, groundNoise(vGround * 0.021));
  diffuseColor.rgb = mix(diffuseColor.rgb, wide, patch_ * 0.6);
  // Broad drifts of pale sand over the rust.
  float drift = groundNoise(vGround * 0.006 + 9.0) * 0.65 + groundNoise(vGround * 0.05) * 0.35;
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.32, 1.16, 0.96), smoothstep(0.45, 0.8, drift));
  diffuseColor.rgb *= 0.9 + 0.2 * groundNoise(vGround * 0.13);
  // The floor is the stage, not the play: a step down in brightness and in colour, most of all near the pad.
  float nearPad = 1.0 - smoothstep(14.0, 60.0, length(vGround));
  float grey = dot(diffuseColor.rgb, vec3(0.3, 0.5, 0.2));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(grey) * vec3(1.08, 0.97, 0.9), 0.16 + 0.12 * nearPad) * (0.86 - 0.1 * nearPad);`,
        );
    };
    m.customProgramCacheKey = () => 'mech-ground-2';
    return m;
  }, [tex]);
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={GROUND_Y} material={material} receiveShadow>
      <circleGeometry args={[GROUND_RADIUS, 64]} />
    </mesh>
  );
}

function padShape(): THREE.Shape {
  const { x, z, corner: r } = PAD;
  const s = new THREE.Shape();
  s.moveTo(-x + r, -z);
  s.lineTo(x - r, -z);
  s.absarc(x - r, -z + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x, z - r);
  s.absarc(x - r, z - r, r, 0, Math.PI / 2, false);
  s.lineTo(-x + r, z);
  s.absarc(-x + r, z - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(-x, -z + r);
  s.absarc(-x + r, -z + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

/**
 * The pad the board stands on, in place of the woven mat: a mat still, woven of dark bronze
 * strips (the straw mat's own weave, in metal), in a frame of armour plate with a brass line
 * inlaid in it and the mat's zigzag border cut into the frame. The weave is kept quiet and
 * darkens toward the frame, and the band's amber light pools on it round the board.
 */
function Pad() {
  const tex = useTexture({
    weave: '/textures/mat-color.webp',
    weaveNormal: '/textures/mat-normal.webp',
    plate: `${MECH_FILES}/plate-color.webp`,
  });
  const geometry = useMemo(() => {
    const g = new THREE.ExtrudeGeometry(padShape(), { depth: PAD.thickness, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.03, bevelSegments: 2, curveSegments: 10 });
    g.rotateX(-Math.PI / 2);
    return g;
  }, []);
  const material = useMemo(() => {
    for (const t of Object.values(tex)) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 8;
    }
    tex.weave.colorSpace = THREE.SRGBColorSpace;
    tex.plate.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.MeshStandardMaterial({ map: tex.weave, normalMap: tex.weaveNormal, normalScale: new THREE.Vector2(0.8, 0.8), roughness: 0.5, metalness: 0.7 });
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uPlate = { value: tex.plate };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\n  varying vec3 vPad;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vPad = position;')
        // The weave is laid by where a point is, not by the extrusion's own uvs: 3 units a repeat.
        .replace('#include <uv_vertex>', '#include <uv_vertex>\n  vMapUv = position.xz / 4.5;\n  vNormalMapUv = position.xz / 4.5;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n  varying vec3 vPad;\n  uniform sampler2D uPlate;')
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
  // How far inside the pad's edge this point is (a rounded rectangle).
  vec2 q = abs(vPad.xz) - vec2(${(PAD.x - PAD.corner).toFixed(3)}, ${(PAD.z - PAD.corner).toFixed(3)});
  float inside = ${PAD.corner.toFixed(3)} - (length(max(q, 0.0)) + min(max(q.x, q.y), 0.0));
  float frame = 1.0 - smoothstep(1.02, 1.05, inside);
  vec3 plate = texture2D(uPlate, vPad.xz / 3.0).rgb;
  // The weave in dark bronze.
  float woven = dot(diffuseColor.rgb, vec3(0.3, 0.5, 0.2));
  // The weave is kept low in contrast: it is the ground the board is read against.
  vec3 bronze = vec3(0.3, 0.215, 0.145) * (0.62 + 0.62 * woven);
  // Darker toward the frame, lighter where the board stands: the eye is led in.
  bronze *= mix(0.72, 1.0, smoothstep(1.0, 4.2, inside));
  vec3 colour = mix(bronze, plate * vec3(0.82, 0.78, 0.72), frame);
  // In the frame: a brass line, and the mat's zigzag cut dark between two fine lines.
  float along = abs(q.x) < abs(q.y) ? vPad.x : vPad.z;
  float zig = abs(fract(along / 0.9) - 0.5) * 2.0;
  float cut = 1.0 - smoothstep(0.03, 0.05, abs((inside - 0.58) - (zig - 0.5) * 0.3));
  float lines = (1.0 - smoothstep(0.012, 0.022, abs(inside - 0.3))) + (1.0 - smoothstep(0.012, 0.022, abs(inside - 0.86)));
  float brass = 1.0 - smoothstep(0.02, 0.035, abs(inside - 0.97));
  colour = mix(colour, vec3(0.13, 0.11, 0.09), clamp(cut + lines, 0.0, 1.0) * frame * 0.85);
  colour = mix(colour, vec3(0.72, 0.55, 0.3), brass);
  diffuseColor.rgb = colour;
  float padMetal = mix(0.6, 0.3, frame);
  float padRough = mix(0.6, 0.62, frame);
  // How far this point is from the board's outline, for the light its band throws down.
  float fromBoard = length(vec2(max(abs(vPad.x) - ${(BLUEPRINT.body.halfLength - BLUEPRINT.body.halfWidth).toFixed(3)}, 0.0), vPad.z)) - ${BLUEPRINT.body.halfWidth.toFixed(3)};
  float spill = exp(-abs(fromBoard) * 1.7) * (1.0 - frame) * (0.55 + 0.9 * woven);`,
        )
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = padRough;')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n  metalnessFactor = padMetal;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += vec3(1.0, 0.55, 0.16) * spill * 0.2;')
        // The frame is plate, not weave: flatten the weave's relief there.
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  normal = normalize(mix(normal, nonPerturbedNormal, frame));');
    };
    m.customProgramCacheKey = () => 'mech-pad-2';
    return m;
  }, [tex]);
  return <mesh geometry={geometry} material={material} position-y={GROUND_Y} receiveShadow />;
}

/**
 * The mesas on the horizon: one picture, a quarter of the way round, laid four times with every
 * other copy mirrored so the ends meet. Its sky was cut away when it was built, so the game's sky
 * and suns show above it; the haze at its foot is tinted to the game's.
 */
function Horizon() {
  const map = useTexture(`${MECH_FILES}/horizon.webp`);
  const material = useMemo(() => {
    map.wrapS = THREE.MirroredRepeatWrapping;
    map.wrapT = THREE.ClampToEdgeWrapping;
    map.repeat.set(4, 1);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    const m = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, fog: false, side: THREE.BackSide });
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uHaze = { value: SKY.haze };
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n  uniform vec3 uHaze;')
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
  // Far things take the colour of the air: most at their feet, less at their tops.
  float low = 1.0 - smoothstep(${(HORIZON_FOOT - 0.02).toFixed(2)}, ${(HORIZON_FOOT + 0.13).toFixed(2)}, vMapUv.y);
  diffuseColor.rgb = mix(diffuseColor.rgb, uHaze, 0.22 + 0.62 * low);`,
        );
    };
    m.customProgramCacheKey = () => 'mech-horizon-2';
    return m;
  }, [map]);
  return (
    <mesh material={material} position-y={GROUND_Y + HORIZON_HEIGHT * (0.5 - HORIZON_FOOT)} renderOrder={-1} frustumCulled={false}>
      <cylinderGeometry args={[HORIZON_RADIUS, HORIZON_RADIUS, HORIZON_HEIGHT, 96, 1, true]} />
    </mesh>
  );
}

/** The ringed structure standing on the horizon, pale with distance: to the right of the board as the home screen first shows it. */
function Ring() {
  const map = useTexture(`${MECH_FILES}/ring.webp`);
  const { width, height } = useMemo(() => {
    map.colorSpace = THREE.SRGBColorSpace;
    const image = map.image as { width: number; height: number };
    const w = 300;
    return { width: w, height: (w * image.height) / image.width };
  }, [map]);
  const bearing = 0.86;
  const far = 1600;
  const x = Math.sin(bearing) * far;
  const z = -Math.cos(bearing) * far;
  return (
    <mesh position={[x, GROUND_Y + height * 0.46, z]} rotation-y={-bearing} renderOrder={-1}>
      <planeGeometry args={[width, height]} />
      <meshBasicMaterial map={map} transparent depthWrite={false} fog={false} opacity={0.7} color="#f0d2b4" />
    </mesh>
  );
}

/** Draws nothing when its picture cannot be loaded: the far scenery is not worth the floor. */
class Optional extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? null : <Suspense fallback={null}>{this.props.children}</Suspense>;
  }
}

/** Everything of the desert world that loads a picture: the floor, the pad, the mesas and the ring. */
export function Terrain() {
  return (
    <>
      <Ground />
      <Pad />
      <Optional>
        <Horizon />
      </Optional>
      <Optional>
        <Ring />
      </Optional>
    </>
  );
}
