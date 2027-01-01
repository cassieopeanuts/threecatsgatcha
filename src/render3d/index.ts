export {
  BoardScene3D,
  type BoardScene3DOptions,
  type CompanionSkillCastOptions,
  type FlipStateSnapshot,
  type TileScreenRect,
  type WebGLMetrics,
} from './BoardScene3D.ts';
export {
  ATTIC_BENCH_BOTTOM_Y,
  ATTIC_BENCH_DEPTH,
  ATTIC_BENCH_TOP_Y,
  ATTIC_BENCH_WIDTH,
  ATTIC_BENCH_Z,
  ATTIC_STAGE_MAX_Y,
  BOARD_TRAY_TOP_Y,
  COMPANION_CUSHION_Z,
  COMPANION_DOUBLE_OFFSET_X,
  COMPANION_SINGLE_X,
  COMPANION_TARGET_HEIGHT,
  COMPANION_WORLD_Y,
  createAtticBenchAndBackdrop,
  createPlushCushion,
  CUSHION_TOP_Y,
  type AtticBenchBuildResult,
  type PlushCushionBuildResult,
} from './atticStageProps.ts';
export {
  createPawGeometries,
  disposePawGeometries,
  type PawGeometries,
} from './pawGeometry.ts';
export {
  createCatPawMaterialBank,
  createPawMaterialBank,
  disposePawMaterialBank,
  PAW_VISUAL_SPECS,
  type CatPawMaterialBank,
  type HazardOverlayMaterials,
  type PawMaterialBank,
  type PawMaterialSet,
  type PawVisualSpec,
  type SpecialIndicatorMaterials,
} from './pawMaterials.ts';
export {
  createPawCoatTextureBank,
  disposePawCoatTextureBank,
  ELEMENT_COLOR_ANCHORS,
  PAW_COAT_TEXTURE_SIZE,
  resolveCatRecipe,
  type ElementColorAnchor,
  type PawCoatDescriptor,
  type PawCoatTextureBank,
  type PawCoatTexturePair,
} from './pawCoatTextures.ts';
export {
  createPawTextureBank,
  disposePawTextureBank,
  type PawTextureBank,
} from './pawTextures.ts';
export {
  crossFadeActorClip,
  loadStandaloneGlb,
  spawnActor3D,
  spawnProceduralActor3D,
  SpringValue,
  trySpawnActor3D,
  type AnimatedActor3D,
  type SpawnActorOptions,
} from './catActor3D.ts';
export { gyroTilt, type TiltSample } from './gyroTilt.ts';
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
  CAT_BASE_BODY_HEIGHT,
  CAT_VISUAL_RECIPES,
  getCatBodyHeight,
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
  BIOME_WORLD_SPECS,
  buildBiomeWorldMap,
  type BiomeMapStateInput,
  type BiomeWorldMapBuildResult,
  type BiomeWorldSpec,
  type MapBossPedestalEntry,
  type MapLevelNodeEntry,
} from './biomeWorldProps.ts';
export {
  CatHomeScene3D,
  computeEdgeBlurStrength,
  computeExteriorOpacity,
  type CatHomeProjectedCatOverlay,
  type CatHomeProjectedOverlays,
  type CatHomeProjectedSlotOverlay,
  type CatHomeSceneCallbacks,
  type CatHomeSceneMetrics,
  type MapPickTarget,
} from './CatHomeScene3D.ts';
export {
  BattleScene3D,
  type BattleSceneMetrics,
} from './BattleScene3D.ts';
export {
  DiscCarousel3D,
  type DiscCarouselMetrics,
} from './DiscCarousel3D.ts';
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
