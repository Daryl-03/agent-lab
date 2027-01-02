// Minimal shim for the vendored three.module.min.js (three@0.170.0).
// Named exports only, each `any`. No @types/three.
// The import path is ../../vendor from src/ so that, once compiled to
// dist/src/, it resolves to rose-3d/vendor/three.module.min.js.
declare module '../../vendor/*.js' {
  export const WebGLRenderer: any;
  export const Scene: any;
  export const PerspectiveCamera: any;
  export const BufferGeometry: any;
  export const Float32BufferAttribute: any;
  export const ShaderMaterial: any;
  export const Points: any;
  export const CanvasTexture: any;
  export const Color: any;
  export const AdditiveBlending: any;
  export const SRGBColorSpace: any;
  export const LinearMipmapLinearFilter: any;
  export const LinearFilter: any;
  export const MathUtils: any;
  export const Raycaster: any;
  export const Vector2: any;
}
