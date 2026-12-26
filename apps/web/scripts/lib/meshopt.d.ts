// The part of three's bundled meshoptimizer simplifier the head build uses (it ships without types).
declare module 'three/examples/jsm/libs/meshopt_simplifier.module.js' {
  export const MeshoptSimplifier: {
    ready: Promise<void>;
    /**
     * Trims a mesh to a number of indices, weighing each vertex's attributes (here its uvs) as
     * well as its position. Returns the kept triangles' indices and the error reached, relative
     * to the mesh's size.
     */
    simplifyWithAttributes(
      indices: Uint32Array,
      positions: Float32Array,
      positionStride: number,
      attributes: Float32Array,
      attributeStride: number,
      attributeWeights: number[],
      vertexLock: Uint8Array | null,
      targetIndexCount: number,
      targetError: number,
      flags?: string[],
    ): [Uint32Array, number];
  };
}
