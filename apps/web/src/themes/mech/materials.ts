import * as THREE from 'three';
import { BLUEPRINT } from '../../scene/board/blueprint';
import type { HeadTextures, MechTextures } from './assets';
import type { BandTextures } from './band';

/** The machine's one colour of light: the amber of its channels, its eyes and its stones' cores. */
export const AMBER = new THREE.Color('#ffa838');
const AMBER_GLSL = 'vec3(1.0, 0.60, 0.17)';

/** Board units across one tile of the armour plate picture. */
export const PLATE_TILE = 3;

/** A copy of a tiling texture with its own repeat: the picture is shared, only the mapping differs. */
function tiled(source: THREE.Texture, x: number, y: number): THREE.Texture {
  const t = source.clone();
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(x, y);
  t.needsUpdate = true;
  return t;
}

const f = (n: number) => n.toFixed(4);
const { cups, stores, body } = BLUEPRINT;

const DECK_PARS = /* glsl */ `
  varying vec3 vDeck;
  varying vec3 vDeckX;
  varying vec3 vDeckZ;
  uniform float uGlow[14];
  float deckHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float deckNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(deckHash(i), deckHash(i + vec2(1.0, 0.0)), f.x), mix(deckHash(i + vec2(0.0, 1.0)), deckHash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  // The relief machined into the deck, in board units: collars and their studs stand proud, the
  // seams between plates are cut in, the fasteners are domed.
  float deckHeight(vec2 p) {
    vec2 c;
    float R;
    float N;
    if (abs(p.x) > 3.02) {
      c = vec2(sign(p.x) * ${f(stores.x)}, 0.0);
      R = ${f(stores.diameter / 2)};
      N = 18.0;
    } else {
      c = vec2(clamp(floor(p.x + 3.0), 0.0, 5.0) - 2.5, (p.y > 0.0 ? 1.0 : -1.0) * ${f(cups.rowZ)});
      R = ${f(cups.diameter / 2)};
      N = 12.0;
    }
    float d = length(p - c);
    float h = 0.014 * (smoothstep(R + 0.012, R + 0.04, d) - smoothstep(R + 0.13, R + 0.158, d));
    float seg = (fract(atan(p.y - c.y, p.x - c.x) / 6.2831853 * N) - 0.5) * 6.2831853 / N * d;
    h += 0.01 * (1.0 - smoothstep(0.0, 0.03, length(vec2(seg, d - (R + 0.085)))));
    float clear = smoothstep(R + 0.19, R + 0.21, d);
    float sx = abs(fract(p.x + 0.5) - 0.5);
    float across = (1.0 - smoothstep(0.0, 0.016, sx)) * (1.0 - smoothstep(3.03, 3.05, abs(p.x)));
    float along = (1.0 - smoothstep(0.0, 0.016, abs(p.y))) * (1.0 - smoothstep(3.0, 3.02, abs(p.x)));
    h -= 0.012 * max(across, along) * clear;
    vec2 bq = vec2(abs(sx - 0.1), min(abs(abs(p.y) - 0.1), abs(abs(p.y) - 1.05)));
    h += 0.008 * (1.0 - smoothstep(0.0, 0.022, length(bq))) * (1.0 - smoothstep(3.12, 3.14, abs(p.x))) * clear;
    return h;
  }
`;

/**
 * What is machined into the deck, worked out for each point from where it is on the board: which
 * cup it is nearest, that cup's collar with its ring of contact studs and its channel of light,
 * the seams between the plates (one plate a cup), the fasteners at their corners and the
 * oxidised copper along them. Then what makes it a thing and not a drawing: each plate its own
 * shade, the seams' lips and the deck's rim worn bright, shade pooled round the collars and at the
 * foot of each head, and the slope of the relief, which the light is then made to fall across.
 */
const DECK_COLOUR = /* glsl */ `
  float deckTop = step(-0.02, vDeck.y);
  vec2 dp = vDeck.xz;
  vec2 dc;
  float dR;
  float dN;
  int dI;
  if (abs(dp.x) > 3.02) {
    dc = vec2(sign(dp.x) * ${f(stores.x)}, 0.0);
    dR = ${f(stores.diameter / 2)};
    dN = 18.0;
    dI = dp.x > 0.0 ? 12 : 13;
  } else {
    float col = clamp(floor(dp.x + 3.0), 0.0, 5.0);
    float row = dp.y > 0.0 ? 1.0 : -1.0;
    dc = vec2(col - 2.5, row * ${f(cups.rowZ)});
    dR = ${f(cups.diameter / 2)};
    dN = 12.0;
    dI = row > 0.0 ? int(col) : 11 - int(col);
  }
  float dd = length(dp - dc);
  float dAng = atan(dp.y - dc.y, dp.x - dc.x);
  float aa = fwidth(dd) * 1.2 + 0.0015;
  float collar = smoothstep(dR + 0.02 - aa, dR + 0.02 + aa, dd) * (1.0 - smoothstep(dR + 0.15 - aa, dR + 0.15 + aa, dd));
  float seg = (fract(dAng / 6.2831853 * dN) - 0.5) * 6.2831853 / dN * dd;
  float stud = 1.0 - smoothstep(0.027 - aa, 0.027 + aa, length(vec2(seg, dd - (dR + 0.085))));
  float halo = smoothstep(dR + 0.152 - aa, dR + 0.158 + aa, dd) * (1.0 - smoothstep(dR + 0.178 - aa, dR + 0.184 + aa, dd));
  float clear = smoothstep(dR + 0.19, dR + 0.21, dd);
  float inField = 1.0 - smoothstep(3.0, 3.02, abs(dp.x));
  float sx = abs(fract(dp.x + 0.5) - 0.5);
  float seamAcross = (1.0 - smoothstep(0.007, 0.007 + aa * 1.5, sx)) * (1.0 - smoothstep(3.03, 3.05, abs(dp.x)));
  float seamAlong = (1.0 - smoothstep(0.007, 0.007 + aa * 1.5, abs(dp.y))) * inField;
  float seam = max(seamAcross, seamAlong) * clear;
  vec2 bq = vec2(abs(sx - 0.1), min(abs(abs(dp.y) - 0.1), abs(abs(dp.y) - 1.05)));
  float bolt = (1.0 - smoothstep(0.019 - aa, 0.019 + aa, length(bq))) * (1.0 - smoothstep(3.12, 3.14, abs(dp.x))) * clear;
  float nearSeam = (1.0 - smoothstep(0.0, 0.1, min(sx, abs(dp.y) + (1.0 - inField)))) * clear;
  float teal = smoothstep(0.22, 0.5, deckNoise(dp * 2.1 + 4.0) * deckNoise(dp * 6.3)) * nearSeam * 0.75;

  vec3 deckColour = diffuseColor.rgb;
  deckColour = mix(deckColour, deckColour * vec3(0.74, 0.7, 0.62), collar);
  deckColour = mix(deckColour, vec3(0.66, 0.52, 0.3), stud);
  deckColour = mix(deckColour, vec3(0.16, 0.13, 0.1), halo * 0.8);
  deckColour = mix(deckColour, vec3(0.3, 0.56, 0.5) * (0.55 + 0.6 * diffuseColor.g), teal);
  deckColour = mix(deckColour, vec3(0.1, 0.085, 0.07), seam * 0.9);
  deckColour = mix(deckColour, vec3(0.32, 0.29, 0.24), bolt);
  // Each plate is its own piece of metal.
  float plateShade = 0.94 + 0.12 * deckHash(vec2(floor(dp.x + 0.5) + 31.0, step(0.0, dp.y) + 7.0));
  deckColour *= mix(1.0, plateShade, inField * clear);
  // The lips of the seams are worn bright; so is the deck's very rim, with grime just inside it.
  float seamAway = min(sx + (1.0 - (1.0 - smoothstep(3.03, 3.05, abs(dp.x)))) * 9.0, abs(dp.y) + (1.0 - inField) * 9.0);
  float lip = (1.0 - smoothstep(0.012, 0.04, seamAway)) * clear * (1.0 - seam);
  float rimIn = ${f(body.halfWidth)} - length(vec2(max(abs(dp.x) - ${f(body.halfLength - body.halfWidth)}, 0.0), dp.y));
  float wornRim = (1.0 - smoothstep(0.0, 0.075, rimIn)) * (0.35 + 0.65 * deckNoise(dp * 11.0));
  float grime = (1.0 - smoothstep(0.06, 0.34, rimIn)) * (0.4 + 0.6 * deckNoise(dp * 3.3 + 2.0));
  float worn = clamp(lip * 0.55 + wornRim, 0.0, 1.0);
  deckColour = mix(deckColour, deckColour * 1.22 + 0.03, worn);
  deckColour *= 1.0 - 0.2 * grime * (1.0 - wornRim);
  // Shade gathers where things meet the deck: round each collar, and at the foot of each head.
  float cupShade = (1.0 - smoothstep(dR + 0.16, dR + 0.38, dd)) * smoothstep(dR + 0.15, dR + 0.17, dd);
  float headShade = 1.0 - smoothstep(0.5, 1.25, length(vec2(abs(dp.x) - ${f(BLUEPRINT.heads.x)}, dp.y * 1.2)));
  deckColour *= 1.0 - min(0.5, 0.2 * cupShade + 0.42 * headShade);
  diffuseColor.rgb = mix(diffuseColor.rgb, deckColour, deckTop);
  // The slope of the relief, from its height a little to each side; let go where it is finer than a pixel.
  const float de = 0.004;
  vec2 deckTilt = vec2(deckHeight(dp + vec2(de, 0.0)) - deckHeight(dp - vec2(de, 0.0)), deckHeight(dp + vec2(0.0, de)) - deckHeight(dp - vec2(0.0, de))) / (2.0 * de);
  deckTilt *= deckTop * (1.0 - smoothstep(0.035, 0.1, fwidth(dp.x) + fwidth(dp.y)));
  float deckWorn = worn * deckTop;
  float deckMetal = min(1.0, stud + collar * 0.55 + bolt) * deckTop;
  float deckGlow = uGlow[dI] * deckTop;
`;

/**
 * The board's top (with the bottom and the feet, which share its group): armour plate, with the
 * collars, studs, seams and fasteners drawn by the shader. `glow` holds how lit each of the
 * fourteen cups' studs and channels are: the twelve cups by hole number, then the two stores.
 */
export function deckMaterial(tex: MechTextures, glow: Float32Array): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    map: tiled(tex.plate, 1 / PLATE_TILE, 1 / PLATE_TILE),
    normalMap: tiled(tex.plateNormal, 1 / PLATE_TILE, 1 / PLATE_TILE),
    roughnessMap: tiled(tex.plateRough, 1 / PLATE_TILE, 1 / PLATE_TILE),
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughness: 1,
    metalness: 0.18,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uGlow = { value: glow };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n  varying vec3 vDeck;\n  varying vec3 vDeckX;\n  varying vec3 vDeckZ;')
      // The board's own x and z as the eye sees them, to lean the deck's normal along.
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vDeck = position;\n  vDeckX = normalMatrix * vec3(1.0, 0.0, 0.0);\n  vDeckZ = normalMatrix * vec3(0.0, 0.0, 1.0);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${DECK_PARS}`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n${DECK_COLOUR}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(mix(roughnessFactor, 0.42, deckWorn * 0.6), 0.34, deckMetal);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n  metalnessFactor = mix(mix(metalnessFactor, 0.6, deckWorn * 0.6), 0.9, deckMetal);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  normal = normalize(normal - (vDeckX * deckTilt.x + vDeckZ * deckTilt.y));')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n  totalEmissiveRadiance += ${AMBER_GLSL} * deckGlow * (stud * 2.4 + halo * 2.0);`);
  };
  material.customProgramCacheKey = () => 'mech-deck-2';
  return material;
}

/**
 * The board's sides: the band drawn in `band.ts`, its zigzag channel alight, with the armour
 * plate's own scuffs laid over it at the plate's true size so the band does not look printed.
 */
export interface BandLife {
  /** The phase of the light running round the channel, in radians. */
  flow: { value: number };
  /** Whose side burns brighter: +1 the +z side (player A's), −1 the other, 0 neither. */
  turn: { value: number };
}

export function bandMaterial(tex: MechTextures, band: BandTextures, life: BandLife): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    map: band.colour,
    normalMap: band.normal,
    normalScale: new THREE.Vector2(1.1, 1.1),
    emissiveMap: band.glow,
    emissive: AMBER,
    emissiveIntensity: 2.3,
    roughness: 0.62,
    metalness: 0.22,
  });
  const scuffs = tiled(tex.plate, 1, 1);
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uScuffs = { value: scuffs };
    shader.uniforms.uFlow = life.flow;
    shader.uniforms.uTurn = life.turn;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n  varying vec2 vSide;\n  varying vec2 vBand;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n  vSide = uv * vec2(${f(body.perimeter / PLATE_TILE)}, ${f(body.thickness / PLATE_TILE)});\n  vBand = vec2(uv.x, position.z / ${f(body.halfWidth)});`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n  varying vec2 vSide;\n  varying vec2 vBand;\n  uniform sampler2D uScuffs;\n  uniform float uFlow;\n  uniform float uTurn;')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
  // Eight beads of brighter light run round the channel, and the side of whoever is to move burns higher.
  float bead = pow(0.5 + 0.5 * sin(vBand.x * 6.2831853 * 8.0 - uFlow), 4.0);
  totalEmissiveRadiance *= (0.78 + 0.6 * bead) * (1.0 + 0.32 * uTurn * clamp(vBand.y * 3.0, -1.0, 1.0));`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
  vec3 scuff = texture2D(uScuffs, vSide).rgb;
  diffuseColor.rgb *= dot(scuff, vec3(0.3, 0.5, 0.2)) / 0.5;`,
      );
  };
  material.customProgramCacheKey = () => 'mech-band-2';
  return material;
}

/**
 * A cup's inside: dark burnished bronze, so the crystals show against it, darker with depth, with
 * the fine turned lines a lathe leaves. `light` is how lit each of the fourteen cups is by the
 * stones lying in it (the twelve cups by hole number, then the two stores): their glow on its walls.
 */
export function bowlMaterial(light: Float32Array): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ color: '#5a4636', roughness: 0.42, metalness: 0.55 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uLight = { value: light };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n  varying float vBowlDepth;\n  varying vec2 vBowl;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vBowlDepth = -position.y;\n  vBowl = position.xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n  varying float vBowlDepth;\n  varying vec2 vBowl;\n  uniform float uLight[14];')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
  int bowl;
  if (abs(vBowl.x) > 3.02) bowl = vBowl.x > 0.0 ? 12 : 13;
  else {
    int col = int(clamp(floor(vBowl.x + 3.0), 0.0, 5.0));
    bowl = vBowl.y > 0.0 ? col : 11 - col;
  }
  // The stones' light on the bronze: strongest low on the wall, beside them.
  totalEmissiveRadiance += vec3(1.0, 0.5, 0.14) * uLight[bowl] * (0.03 + 0.2 * smoothstep(0.08, 0.36, vBowlDepth));`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
  float sunk = clamp(vBowlDepth / 0.45, 0.0, 1.0);
  float turned = 0.5 + 0.5 * sin(vBowlDepth * 260.0);
  diffuseColor.rgb *= mix(1.0, 0.45, sunk * sunk) * (0.94 + 0.06 * turned);
  // A brass liner just inside the lip.
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.72, 0.56, 0.3), 1.0 - smoothstep(0.02, 0.045, vBowlDepth));`,
      );
  };
  material.customProgramCacheKey = () => 'mech-bowl-3';
  return material;
}

/** Plain armour alloy with the plate's scuffs, for the arm, the rail and other fittings. */
export function alloyMaterial(tex: MechTextures, tint = '#ffffff'): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ map: tex.plate, normalMap: tex.plateNormal, normalScale: new THREE.Vector2(0.5, 0.5), color: tint, roughness: 0.6, metalness: 0.25 });
}

/** The brass of the studs and caps. */
export function brassMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: '#b98a45', roughness: 0.36, metalness: 0.9 });
}

/** The dark steel of joints, pins and pistons. */
export function steelMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: '#4a443b', roughness: 0.42, metalness: 0.85 });
}

/**
 * An ibex head: the model's own painted plates, its relief as a normal map in the head's own
 * space, and its eyes alight. The eyes are found from the colour itself: they are the only
 * saturated amber on the head. How brightly they burn is `eye`, which each head is given its own.
 */
export function headMaterial(tex: HeadTextures, eye: { value: number }): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    map: tex.head,
    normalMap: tex.headNormal,
    normalMapType: THREE.ObjectSpaceNormalMap,
    roughness: 0.58,
    metalness: 0.3,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uEye = eye;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n  uniform float uEye;')
      .replace('#include <map_fragment>', '#include <map_fragment>\n  float eye = smoothstep(0.42, 0.6, sampledDiffuseColor.r - sampledDiffuseColor.b) * smoothstep(0.55, 0.8, sampledDiffuseColor.r);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n  totalEmissiveRadiance += ${AMBER_GLSL} * eye * 2.6 * uEye;`);
  };
  material.customProgramCacheKey = () => 'mech-head-2';
  return material;
}

/**
 * A crystal stone: a cut piece of amber glass. Its body is dark where you look through a facet's
 * edge and bright where you look straight in at the core of light, and each facet throws back the
 * sky in its own direction. Opaque, so forty-eight of them cost a phone nothing.
 */
export function crystalMaterial(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ color: '#c98a3a', roughness: 0.05, metalness: 0, envMapIntensity: 2.2 });
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
  float facing = clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0);
  // Glass is darker at its rim, where the light has farther to go through it.
  diffuseColor.rgb *= mix(0.45, 1.0, facing);`,
      )
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n  totalEmissiveRadiance += vec3(1.0, 0.52, 0.1) * (0.12 + 1.15 * pow(facing, 2.6)) + vec3(1.0, 0.9, 0.7) * 0.9 * pow(facing, 14.0);`);
  };
  material.customProgramCacheKey = () => 'mech-crystal-2';
  return material;
}

/** A leaf of a store's iris shutter: brushed dark alloy, lighter along its working edge, cut off at the cup's rim. */
export function leafMaterial(centre: THREE.Vector2, radius: number): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ color: '#8f8168', roughness: 0.52, metalness: 0.7, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uCentre = { value: centre };
    shader.uniforms.uRim = { value: radius };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n  varying vec2 vLeafWorld;\n  varying vec2 vLeaf;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vLeafWorld = (modelMatrix * vec4(position, 1.0)).xz;\n  vLeaf = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n  varying vec2 vLeafWorld;\n  varying vec2 vLeaf;\n  uniform vec2 uCentre;\n  uniform float uRim;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
  if (distance(vLeafWorld, uCentre) > uRim) discard;
  // Brushed along the leaf, and worn bright on the edge that meets the others.
  float brushed = 0.92 + 0.08 * sin(vLeaf.x * 420.0);
  float edge = 1.0 - smoothstep(0.0, 0.035, abs(vLeaf.y));
  diffuseColor.rgb *= brushed * (1.0 + 0.5 * edge);`,
      );
  };
  material.customProgramCacheKey = () => 'mech-leaf-1';
  return material;
}
