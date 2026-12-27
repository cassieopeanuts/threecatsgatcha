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
  spawnActor3D,
  spawnProceduralActor3D,
  SpringValue,
  trySpawnActor3D,
  type AnimatedActor3D,
  type SpawnActorOptions,
} from './catActor3D.ts';
export {
  addWarmUmberOutline,
  clampCozyColor,
  configureCozyRenderer,
  createContactShadowDisc,
  createCozyClayMaterial,
  createCozyGlassMaterial,
  createCozyLightRig,
  createCozyMetalMaterial,
  createCozyPlushMaterial,
  createCozyRoomEnv,
  createCozyWoodMaterial,
  disposeCozyRoomEnv,
  type CozyLightRig,
  type CozyLightRigOptions,
  type CozyMaterialOptions,
} from './cozyMaterials.ts';
export {
  getSharedSecondaryStage,
  SharedSecondaryStage3D,
  type SecondaryStageController,
  type SecondaryStageMetrics,
  type SecondaryStageMode,
} from './stageManager.ts';
export {
  buildProceduralCat,
  CAT_VISUAL_RECIPES,
  type CatAccessoryKind,
  type CatCoatPattern,
  type CatEarStyle,
  type CatVisualRecipe,
  type ProceduralCatBuildResult,
  type ProceduralCatOptions,
} from './proceduralCats.ts';
export {
  buildProceduralProp,
  type ProceduralPropBuildResult,
} from './proceduralProps.ts';
export {
  buildProceduralPaw,
  type ProceduralPawBuildResult,
} from './proceduralPaws.ts';
export {
  CatHomeScene3D,
  type CatHomeProjectedCatOverlay,
  type CatHomeProjectedOverlays,
  type CatHomeProjectedSlotOverlay,
  type CatHomeSceneMetrics,
} from './CatHomeScene3D.ts';
export {
  GachaScene3D,
  type GachaCrankProjection,
  type GachaPullAnimationOptions,
  type GachaSceneMetrics,
} from './GachaScene3D.ts';
export {
  CollectionHero3D,
  type CollectionHeroMetrics,
  type CollectionHeroSyncState,
} from './CollectionHero3D.ts';
