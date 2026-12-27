export {
  BoardScene3D,
  type BoardScene3DOptions,
  type FlipStateSnapshot,
  type TileScreenRect,
  type WebGLMetrics,
} from './BoardScene3D.ts';
export {
  createPawGeometries,
  disposePawGeometries,
  type PawGeometries,
} from './pawGeometry.ts';
export {
  createPawMaterialBank,
  disposePawMaterialBank,
  PAW_VISUAL_SPECS,
  type PawMaterialBank,
  type PawMaterialSet,
  type PawVisualSpec,
} from './pawMaterials.ts';
export {
  createPawTextureBank,
  disposePawTextureBank,
  type PawTextureBank,
} from './pawTextures.ts';
export {
  crossFadeActorClip,
  SpringValue,
  trySpawnActor3D,
  type AnimatedActor3D,
} from './catActor3D.ts';
