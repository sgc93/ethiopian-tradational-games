import * as THREE from 'three';
import { WOOD_SATURATION, WOOD_TINT } from './woodGrade';

export interface BoardTextures {
  /** The long grain (reference image 17), drawn with the grain along u. */
  map: THREE.Texture;
  /** The long grain's relief and its roughness about mid-grey, extracted from the same photograph. */
  woodNormal: THREE.Texture;
  woodRough: THREE.Texture;
  /** The end grain (reference image 18): growth rings about the centre. */
  end: THREE.Texture;
  /** The carved band round the sides: its normals and its height (white raised, black cut). */
  band: THREE.Texture;
  bandHeight: THREE.Texture;
  /** The ibex head's own colour and its carving's normals (in the head's own space), on the head's uvs. */
  head: THREE.Texture;
  headNormal: THREE.Texture;
}

/** Board units across one tile of the long-grain photograph: 250 mm of wood. */
export const WOOD_TILE = 5;
/** Board units across the end-grain photograph. */
export const END_TILE = 4.5;

interface WoodOptions {
  /** How much of the end grain shows on the faces across the grain (the board's ends). */
  endGrain: number;
  /** Shade a bowl's inside darker with depth: 0 off, 1 on. */
  cupShade: number;
  /** Shade the band's cut parts darker: 0 off, 1 on (the material then needs the band's maps). */
  bandCavity: number;
}

/** The hand-rubbed oil finish every part of the board shares: satin, with the soft sheen wood has at a grazing angle. Not a varnish. */
const FINISH = {
  roughness: 0.6,
  metalness: 0,
  clearcoat: 0.1,
  clearcoatRoughness: 0.55,
  sheen: 0.35,
  sheenRoughness: 0.5,
} as const;
const SHEEN = '#b9824e';

const VARYINGS = /* glsl */ `
  varying vec3 vBlockPosition;
  varying vec3 vBlockNormal;
`;

const UNIFORMS = /* glsl */ `
  uniform sampler2D endMap;
  uniform sampler2D bandHeight;
  uniform sampler2D woodNormalMap;
  uniform sampler2D woodRoughMap;
  uniform mat3 normalMatrix;
  uniform float woodScale;
  uniform float endScale;
  uniform float endGrain;
  uniform float cupShade;
  uniform float bandCavity;
  uniform vec3 woodTint;
  uniform float woodSaturation;
  uniform float woodRelief;

  float woodHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

  // The wood's open pores: short dark dashes lying along the grain, at two sizes. Here g is in board
  // units, x along the grain. Each size fades out before it would be smaller than a pixel.
  float woodPoreLayer(vec2 g, vec2 density) {
    vec2 cell = g * density;
    vec2 id = floor(cell);
    vec2 f = fract(cell);
    float on = step(0.6, woodHash(id));
    float len = 0.3 + 0.6 * woodHash(id + 7.3);
    float along = smoothstep(0.0, 0.1, f.x) * (1.0 - smoothstep(len, len + 0.1, f.x));
    float across = 1.0 - smoothstep(0.22, 0.48, abs(f.y - 0.5));
    float seen = 1.0 - smoothstep(0.35, 0.9, fwidth(cell.y));
    return on * along * across * seen;
  }
  float woodPores(vec2 g) {
    return max(woodPoreLayer(g, vec2(7.0, 130.0)), 0.5 * woodPoreLayer(g + 3.7, vec2(4.0, 64.0)));
  }
`;

/**
 * The wood's colour at a point of the block. The board is carved from one block with the grain
 * running along its length (x), so the photograph of the long grain is laid on the faces that
 * look up, down and sideways, and the end grain on the faces that look along the grain: the
 * rounded ends show their rings, and the lines on the top run on down the sides. No uvs are
 * involved, so the grain is the same size everywhere and has no seams.
 */
const WOOD_FRAGMENT = /* glsl */ `
  vec3 blockWeight = pow(abs(normalize(vBlockNormal)), vec3(8.0));
  blockWeight /= (blockWeight.x + blockWeight.y + blockWeight.z);
  vec3 blockAt = vBlockPosition * woodScale;
  // Where the long-grain photograph (and its relief and roughness) is read for each of the three ways a face can look.
  vec2 uvTop = blockAt.xz;
  vec2 uvSide = blockAt.xy + vec2(0.31, 0.57);
  vec2 uvAcross = blockAt.zy * vec2(0.4, 1.0) + vec2(0.73, 0.19);
  vec3 woodEnd = texture2D(endMap, vBlockPosition.zy * endScale + vec2(0.5, 0.95)).rgb;
  vec3 woodColour = texture2D(map, uvTop).rgb * blockWeight.y + texture2D(map, uvSide).rgb * blockWeight.z + mix(texture2D(map, uvAcross).rgb, woodEnd, endGrain) * blockWeight.x;
  float pores = woodPores(vBlockPosition.xz) * blockWeight.y + woodPores(vBlockPosition.xy) * blockWeight.z + woodPores(vBlockPosition.zy) * blockWeight.x * (1.0 - endGrain);
  // The oiled wood's own colour: browner and less orange than the photograph's light.
  woodColour = mix(vec3(dot(woodColour, vec3(0.3, 0.5, 0.2))), woodColour, woodSaturation) * woodTint;
  woodColour *= 1.0 - 0.17 * pores;
  // A bowl is darker the deeper it goes, where less of the sky reaches.
  float bowlDepth = clamp(-vBlockPosition.y / 0.45, 0.0, 1.0);
  woodColour *= mix(1.0, 0.55, bowlDepth * bowlDepth * cupShade);
  #ifdef USE_NORMALMAP
    // The carving's cut parts hold shade and old oil.
    float carved = texture2D(bandHeight, vNormalMapUv).r;
    woodColour *= mix(1.0, mix(0.4, 1.0, smoothstep(0.05, 0.75, carved)), bandCavity);
  #endif
  diffuseColor.rgb *= woodColour;
`;

/**
 * How dull or shiny the wood is at a point: the photograph's own roughness, the dull pores, and
 * the rubbing itself, which is uneven, shinier in some places than others.
 */
const WOOD_ROUGHNESS = /* glsl */ `
  float woodRough = texture2D(woodRoughMap, uvTop).r * blockWeight.y + texture2D(woodRoughMap, uvSide).r * blockWeight.z + texture2D(woodRoughMap, uvAcross).r * blockWeight.x * (1.0 - endGrain) + 0.5 * blockWeight.x * endGrain;
  float rubbed = texture2D(map, blockAt.xz * 0.21 + blockAt.y * 0.17, 3.0).g;
  roughnessFactor = clamp(roughnessFactor + (woodRough - 0.5) * 0.7 + pores * 0.3 + (rubbed - 0.45) * 0.35, 0.32, 1.0);
`;

/**
 * The grain's relief: the normal map extracted from the wood photograph, read the same three
 * ways as the colour and turned into the block's own space (a face looking up has the map's x
 * along the board and its y across it, and so on round).
 */
const WOOD_RELIEF = /* glsl */ `
  {
    vec2 reliefTop = texture2D(woodNormalMap, uvTop).xy * 2.0 - 1.0;
    vec2 reliefSide = texture2D(woodNormalMap, uvSide).xy * 2.0 - 1.0;
    vec2 reliefAcross = (texture2D(woodNormalMap, uvAcross).xy * 2.0 - 1.0) * (1.0 - endGrain);
    vec3 turn = vec3(reliefTop.x, 0.0, reliefTop.y) * blockWeight.y + vec3(reliefSide.x, reliefSide.y, 0.0) * blockWeight.z + vec3(0.0, reliefAcross.y, reliefAcross.x) * blockWeight.x;
    normal = normalize(normal + normalMatrix * turn * woodRelief);
  }
`;

function wanza(tex: BoardTextures, options: WoodOptions, band = false): THREE.MeshPhysicalMaterial {
  const material = new THREE.MeshPhysicalMaterial({
    map: tex.map,
    ...FINISH,
    sheenColor: new THREE.Color(SHEEN),
    ...(band ? { normalMap: tex.band, normalScale: new THREE.Vector2(1.25, 1.25) } : {}),
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      endMap: { value: tex.end },
      bandHeight: { value: tex.bandHeight },
      woodNormalMap: { value: tex.woodNormal },
      woodRoughMap: { value: tex.woodRough },
      woodScale: { value: 1 / WOOD_TILE },
      endScale: { value: 1 / END_TILE },
      endGrain: { value: options.endGrain },
      cupShade: { value: options.cupShade },
      bandCavity: { value: options.bandCavity },
      woodTint: { value: new THREE.Color(...WOOD_TINT) },
      woodSaturation: { value: WOOD_SATURATION },
      woodRelief: { value: 0.9 },
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VARYINGS}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n  vBlockPosition = position;\n  vBlockNormal = normal;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${VARYINGS}${UNIFORMS}`)
      .replace('#include <map_fragment>', WOOD_FRAGMENT)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${WOOD_ROUGHNESS}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${WOOD_RELIEF}`);
  };
  // One program for all three: they differ in uniforms (and the band's normal map, which three keys itself).
  material.customProgramCacheKey = () => 'wanza-block-4';
  return material;
}

/**
 * An ibex head: the carved model's own colour, already graded to the board's wood when the head
 * was built, and its carving as a normal map in the head's own space, so every cut answers the
 * light. The same oil finish as the board.
 */
function carvedHead(tex: BoardTextures): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    map: tex.head,
    normalMap: tex.headNormal,
    normalMapType: THREE.ObjectSpaceNormalMap,
    ...FINISH,
    sheenColor: new THREE.Color(SHEEN),
  });
}

/**
 * The board's materials: the body's three in its group order (wood for the top, bottom and feet;
 * the sides with the carved band; the bowls), all the same block of wanza with a hand-rubbed oil
 * finish, and the fourth for the ibex heads.
 */
export type WoodMaterials = [THREE.MeshPhysicalMaterial, THREE.MeshPhysicalMaterial, THREE.MeshPhysicalMaterial, THREE.MeshPhysicalMaterial];

export function woodMaterial(tex: BoardTextures): WoodMaterials {
  const wood = wanza(tex, { endGrain: 1, cupShade: 0, bandCavity: 0 });
  const sides = wanza(tex, { endGrain: 1, cupShade: 0, bandCavity: 1 }, true);
  const bowls = wanza(tex, { endGrain: 0, cupShade: 1, bandCavity: 0 });
  return [wood, sides, bowls, carvedHead(tex)];
}
