import * as THREE from 'three';
import { CHAPTER_META, LEVELS } from '../core/levels.ts';
import {
  createCozyClayMaterial,
  createCozyMetalMaterial,
  createCozyPlushMaterial,
  createCozyWoodMaterial,
} from './cozyMaterials.ts';
import {
  createCobblestoneTextures,
  createGrassMossTextures,
} from './roomTextures.ts';

export interface BiomeWorldSpec {
  biomeIndex: number; // 1..6
  titleEn: string;
  titleRu: string;
  center: readonly [number, number, number];
  islandRadius: number;
  islandColor: string;
  mossColor: string;
  accentColor: string;
  skyHex: string;
}

export const BIOME_WORLD_SPECS: readonly BiomeWorldSpec[] = [
  {
    biomeIndex: 1,
    titleEn: 'Sunny Attic Meadows',
    titleRu: 'Солнечные луга чердака',
    center: [13.8, 0.2, 5.8],
    islandRadius: 6.1,
    islandColor: '#88c97a',
    mossColor: '#66a85c',
    accentColor: '#ffbe26',
    skyHex: '#84cef5',
  },
  {
    biomeIndex: 2,
    titleEn: 'Matcha Veranda Grove',
    titleRu: 'Роща Матча-веранды',
    center: [19.8, 0.75, -7.8],
    islandRadius: 6.1,
    islandColor: '#76bf8a',
    mossColor: '#4c9966',
    accentColor: '#27d493',
    skyHex: '#9ee0ce',
  },
  {
    biomeIndex: 3,
    titleEn: 'Berry Patisserie Plaza',
    titleRu: 'Ягодная площадь',
    center: [11.6, 1.35, -20.2],
    islandRadius: 6.2,
    islandColor: '#e8b6c7',
    mossColor: '#cf8ca3',
    accentColor: '#ff5ca1',
    skyHex: '#ffc7db',
  },
  {
    biomeIndex: 4,
    titleEn: 'Cloud Rooftop Skyway',
    titleRu: 'Облачный променад крыш',
    center: [-9.8, 1.9, -20.6],
    islandRadius: 6.2,
    islandColor: '#a8d3f2',
    mossColor: '#7fb5de',
    accentColor: '#359bff',
    skyHex: '#bfe4ff',
  },
  {
    biomeIndex: 5,
    titleEn: 'Midnight Bakery Quarter',
    titleRu: 'Квартал полночной пекарни',
    center: [-19.8, 2.45, -8.2],
    islandRadius: 6.1,
    islandColor: '#b58d79',
    mossColor: '#8a6250',
    accentColor: '#ff7d4d',
    skyHex: '#4f3b66',
  },
  {
    biomeIndex: 6,
    titleEn: 'Starlight Observatory Peak',
    titleRu: 'Звёздный пик обсерватории',
    center: [-13.8, 3.1, 6.0],
    islandRadius: 6.2,
    islandColor: '#5a4d8a',
    mossColor: '#3c3166',
    accentColor: '#9d68ff',
    skyHex: '#1f1947',
  },
];

export interface BiomeMapStateInput {
  highestUnlockedLevel: number;
  levelStars: Record<number, 1 | 2 | 3>;
  biomeBossCleared: Record<number, boolean>;
}

export interface MapLevelNodeEntry {
  levelId: number;
  biomeIndex: number;
  group: THREE.Group;
  discMesh: THREE.Mesh;
  discMat: THREE.MeshStandardMaterial;
  ringMesh: THREE.Mesh;
  ringMat: THREE.MeshStandardMaterial;
  starMeshes: THREE.Mesh[];
  starMats: THREE.MeshStandardMaterial[];
  hitbox: THREE.Mesh;
  baseY: number;
}

export interface MapBossPedestalEntry {
  biomeIndex: number;
  group: THREE.Group;
  pedestalMat: THREE.MeshStandardMaterial;
  crystalMesh: THREE.Mesh;
  crystalMat: THREE.MeshStandardMaterial;
  ringMesh: THREE.Mesh;
  ringMat: THREE.MeshStandardMaterial;
  hitbox: THREE.Mesh;
  baseY: number;
}

export interface BiomeWorldMapBuildResult {
  group: THREE.Group;
  homeIslandGroup: THREE.Group;
  homeHitbox: THREE.Mesh;
  biomeGroups: THREE.Group[];
  levelNodes: MapLevelNodeEntry[];
  bossPedestals: MapBossPedestalEntry[];
  interactiveObjects: THREE.Object3D[];
  biomeCenters: Map<number, THREE.Vector3>;
  syncState: (state: BiomeMapStateInput) => void;
  update: (dtSec: number, elapsedSec: number) => void;
  dispose: () => void;
}

function tagSubtreeUserData(
  obj: THREE.Object3D,
  key: 'mapHomeEnter' | 'mapNodeLevelId' | 'mapBossBiome',
  value: boolean | number,
): void {
  obj.userData[key] = value;
  obj.traverse((child) => {
    child.userData[key] = value;
  });
}

function buildBiomeLandmark(
  biome: BiomeWorldSpec,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T,
): THREE.Group {
  const landmark = new THREE.Group();
  landmark.name = `biome_${biome.biomeIndex}_landmark`;

  const woodMat = trackMat(createCozyWoodMaterial({ color: '#9c6238', roughness: 0.5 }));
  const stoneMat = trackMat(createCozyClayMaterial({ color: '#c4b8ab', roughness: 0.78 }));
  const accentMat = trackMat(
    createCozyClayMaterial({
      color: biome.accentColor,
      emissive: biome.accentColor,
      emissiveIntensity: 0.25,
    }),
  );
  const foliageMat = trackMat(createCozyPlushMaterial({ color: '#58b373', roughness: 0.68 }));

  if (biome.biomeIndex === 1) {
    // Sunny Attic Meadows: cozy wooden signpost + miniature attic gazebo + sunflowers
    const gazeboBase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.1, 1.25, 0.24, 12)), woodMat);
    gazeboBase.position.y = 0.12;
    const roof = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(1.35, 0.95, 6)), accentMat);
    roof.position.y = 1.68;
    landmark.add(gazeboBase, roof);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
      const post = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.06, 0.06, 1.25, 6)), woodMat);
      post.position.set(Math.cos(a) * 0.85, 0.72, Math.sin(a) * 0.85);
      landmark.add(post);
    }
    for (const [tx, tz] of [[-2.4, 1.6], [2.2, -1.8]] as const) {
      const trunk = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.10, 0.14, 0.7, 8)), woodMat);
      trunk.position.set(tx, 0.35, tz);
      const crown = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.55, 10, 8)), foliageMat);
      crown.position.set(tx, 0.92, tz);
      landmark.add(trunk, crown);
    }
  } else if (biome.biomeIndex === 2) {
    // Matcha Veranda Grove: bamboo clusters + wooden torii gate + stone lantern
    const gateMat = trackMat(createCozyWoodMaterial({ color: '#4c8f64', roughness: 0.48 }));
    for (const px of [-0.75, 0.75]) {
      const pillar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.09, 0.11, 1.75, 10)), gateMat);
      pillar.position.set(px, 0.88, 0);
      landmark.add(pillar);
    }
    const topBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.15, 0.18, 0.24)), gateMat);
    topBar.position.set(0, 1.72, 0);
    const subBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.75, 0.12, 0.16)), woodMat);
    subBar.position.set(0, 1.38, 0);
    landmark.add(topBar, subBar);

    for (let i = 0; i < 4; i++) {
      const bx = -2.2 + i * 0.32;
      const bz = 1.3 + (i % 2) * 0.45;
      const stalk = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.06, 0.075, 1.55 + (i % 2) * 0.4, 8)), accentMat);
      stalk.position.set(bx, 0.82, bz);
      landmark.add(stalk);
    }
  } else if (biome.biomeIndex === 3) {
    // Berry Patisserie Plaza: striped dessert kiosk + giant berry macaron prop
    const kioskBase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.95, 1.05, 0.9, 16)), stoneMat);
    kioskBase.position.y = 0.45;
    const awning = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(1.32, 0.75, 12)), accentMat);
    awning.position.y = 1.55;
    const creamMat = trackMat(createCozyClayMaterial({ color: '#fff0dc' }));
    const macTop = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.45, 14, 10)), accentMat);
    macTop.scale.set(1, 0.48, 1);
    macTop.position.set(-1.95, 0.48, 1.3);
    const macFill = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.44, 0.44, 0.14, 14)), creamMat);
    macFill.position.set(-1.95, 0.32, 1.3);
    landmark.add(kioskBase, awning, macTop, macFill);
  } else if (biome.biomeIndex === 4) {
    // Cloud Rooftop Skyway: fluffy 3D clouds + weathervane spire
    const cloudMat = trackMat(createCozyPlushMaterial({ color: '#f7f9fc', roughness: 0.9 }));
    for (const [cx, cy, cz, cs] of [
      [-1.8, 0.35, 1.2, 0.55],
      [1.9, 0.42, -1.4, 0.52],
      [0.1, 0.25, -2.0, 0.6],
    ] as const) {
      const puffA = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(cs, 10, 8)), cloudMat);
      puffA.position.set(cx, cy, cz);
      const puffB = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(cs * 0.72, 10, 8)), cloudMat);
      puffB.position.set(cx + cs * 0.75, cy - 0.08, cz);
      landmark.add(puffA, puffB);
    }
    const spire = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.55, 1.85, 8)), accentMat);
    spire.position.y = 0.92;
    landmark.add(spire);
  } else if (biome.biomeIndex === 5) {
    // Midnight Bakery Quarter: warm glowing brick oven chimney + streetlamps
    const brickMat = trackMat(createCozyClayMaterial({ color: '#9c4c3e', roughness: 0.75 }));
    const oven = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.85, 1.05, 1.15, 12)), brickMat);
    oven.position.y = 0.58;
    const chimney = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.28, 0.34, 1.15, 10)), brickMat);
    chimney.position.set(0.2, 1.55, -0.2);
    const hearthGlow = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.32, 10, 8)),
      trackMat(createCozyClayMaterial({ color: '#ffbb55', emissive: '#ff7d26', emissiveIntensity: 0.95 })),
    );
    hearthGlow.position.set(0, 0.42, 0.85);
    landmark.add(oven, chimney, hearthGlow);
  } else {
    // Starlight Observatory Peak: brass dome + golden star crystal spire
    const domeMat = trackMat(createCozyMetalMaterial({ color: '#8f72cf', roughness: 0.32 }));
    const goldMat = trackMat(createCozyMetalMaterial({ color: '#ffd35e', roughness: 0.24 }));
    const base = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.0, 1.12, 0.75, 16)), stoneMat);
    base.position.y = 0.38;
    const dome = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.96, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.52)), domeMat);
    dome.position.y = 0.74;
    const star = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.36, 0)), goldMat);
    star.position.y = 2.08;
    landmark.add(base, dome, star);
  }

  return landmark;
}

export function buildBiomeWorldMap(): BiomeWorldMapBuildResult {
  const group = new THREE.Group();
  group.name = 'biome_world_map';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // -------------------------------------------------------------------------
  // 1. Landscaped Center-South Cat Home Island Hub at (0, 0, 0)
  // -------------------------------------------------------------------------
  const homeIslandGroup = new THREE.Group();
  homeIslandGroup.name = 'home_island_hub';

  const homeGrassTex = createGrassMossTextures('#7ec478', '#5aa360', 3, 3);
  textures.push(homeGrassTex.map, homeGrassTex.bumpMap, homeGrassTex.roughnessMap);
  const homeGrassMat = trackMat(
    createCozyClayMaterial({ color: '#ffffff', roughness: 0.82 }),
  );
  homeGrassMat.map = homeGrassTex.map;
  homeGrassMat.bumpMap = homeGrassTex.bumpMap;
  homeGrassMat.bumpScale = 0.04;
  homeGrassMat.roughnessMap = homeGrassTex.roughnessMap;

  const cobbleTex = createCobblestoneTextures('#cbb89e', '#75614e', 3, 3);
  textures.push(cobbleTex.map, cobbleTex.bumpMap, cobbleTex.roughnessMap);
  const cobbleMat = trackMat(
    createCozyClayMaterial({ color: '#ffffff', roughness: 0.72 }),
  );
  cobbleMat.map = cobbleTex.map;
  cobbleMat.bumpMap = cobbleTex.bumpMap;
  cobbleMat.bumpScale = 0.035;
  cobbleMat.roughnessMap = cobbleTex.roughnessMap;

  const earthMat = trackMat(createCozyClayMaterial({ color: '#8a5a3a', roughness: 0.88 }));

  // Elevated terraced home island base sitting cleanly beneath the house floor (top at y = -0.34)
  const homeTerrainTop = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(7.2, 7.6, 0.56, 32)),
    homeGrassMat,
  );
  homeTerrainTop.position.set(0, -0.62, 0.45);
  homeTerrainTop.receiveShadow = true;

  const homeTerrainCliff = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(7.5, 5.4, 1.85, 28)),
    earthMat,
  );
  homeTerrainCliff.position.set(0, -1.78, 0.45);

  // Cobblestone front courtyard patio & path leading south-east toward Biome 1
  const frontPatio = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(3.2, 3.3, 0.14, 24)),
    cobbleMat,
  );
  frontPatio.position.set(0, -0.31, 4.1);
  frontPatio.receiveShadow = true;

  // Decorative perimeter trees & garden lanterns on home island
  const treeWood = trackMat(createCozyWoodMaterial({ color: '#7a4a2a' }));
  const treeLeaf = trackMat(createCozyPlushMaterial({ color: '#56b574' }));
  for (const [tx, tz, scale] of [
    [-5.4, -2.1, 1.05],
    [5.3, -1.8, 1.0],
    [-5.1, 3.2, 0.9],
    [5.2, 3.1, 0.95],
  ] as const) {
    const trunk = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.16, 0.22, 1.2 * scale, 8)), treeWood);
    trunk.position.set(tx, -0.34 + 0.6 * scale, tz);
    const canopyA = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.82 * scale, 10, 8)), treeLeaf);
    canopyA.position.set(tx, -0.34 + 1.55 * scale, tz);
    const canopyB = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.62 * scale, 10, 8)), treeLeaf);
    canopyB.position.set(tx + 0.45 * scale, -0.34 + 1.28 * scale, tz + 0.2 * scale);
    homeIslandGroup.add(trunk, canopyA, canopyB);
  }

  // Interactive 3D House Hitbox covering the Cat Home footprint
  const homeHitboxMat = trackMat(
    new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    }),
  );
  const homeHitbox = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(7.8, 8.2, 7.2)),
    homeHitboxMat,
  );
  homeHitbox.name = 'map_home_hitbox';
  homeHitbox.position.set(0, 3.8, 0.2);
  tagSubtreeUserData(homeHitbox, 'mapHomeEnter', true);

  homeIslandGroup.add(homeTerrainTop, homeTerrainCliff, frontPatio, homeHitbox);
  group.add(homeIslandGroup);

  // -------------------------------------------------------------------------
  // 2. Build the 6 Biome Islands & Landmarks
  // -------------------------------------------------------------------------
  const biomeGroups: THREE.Group[] = [];
  const biomeCenters = new Map<number, THREE.Vector3>();
  const interactiveObjects: THREE.Object3D[] = [homeHitbox];

  for (const spec of BIOME_WORLD_SPECS) {
    const bGroup = new THREE.Group();
    bGroup.name = `biome_island_${spec.biomeIndex}`;
    const [bx, by, bz] = spec.center;
    biomeCenters.set(spec.biomeIndex, new THREE.Vector3(bx, by, bz));

    const grassTex = createGrassMossTextures(spec.islandColor, spec.mossColor, 3, 3);
    textures.push(grassTex.map, grassTex.bumpMap, grassTex.roughnessMap);
    const topMat = trackMat(createCozyClayMaterial({ color: '#ffffff', roughness: 0.80 }));
    topMat.map = grassTex.map;
    topMat.bumpMap = grassTex.bumpMap;
    topMat.bumpScale = 0.04;
    topMat.roughnessMap = grassTex.roughnessMap;

    const topPlate = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(spec.islandRadius, spec.islandRadius + 0.35, 0.6, 28)),
      topMat,
    );
    topPlate.position.set(bx, by - 0.3, bz);
    topPlate.receiveShadow = true;

    const underRock = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(spec.islandRadius + 0.2, spec.islandRadius * 0.52, 2.8, 22)),
      earthMat,
    );
    underRock.position.set(bx, by - 1.95, bz);

    // Subtle floating cloud puffs tucked around the lower rim of every island!
    const cloudPuffMat = trackMat(createCozyPlushMaterial({ color: '#f7fbff', roughness: 0.95 }));
    for (let ci = 0; ci < 3; ci++) {
      const ca = (ci / 3) * Math.PI * 2 + spec.biomeIndex * 0.7;
      const puff = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(1.45 + (ci % 2) * 0.4, 10, 8)),
        cloudPuffMat,
      );
      puff.scale.set(1.45, 0.52, 1.15);
      puff.position.set(
        bx + Math.cos(ca) * (spec.islandRadius + 0.1),
        by - 2.25 - (ci % 2) * 0.25,
        bz + Math.sin(ca) * (spec.islandRadius + 0.1),
      );
      bGroup.add(puff);
    }

    const landmark = buildBiomeLandmark(spec, trackGeo, trackMat);
    landmark.position.set(bx, by, bz);

    bGroup.add(topPlate, underRock, landmark);
    group.add(bGroup);
    biomeGroups.push(bGroup);
  }

  // Dreamy pastel sky-sea cloud bed far below the floating island archipelago!
  const skySeaGeo = trackGeo(new THREE.CircleGeometry(65, 36));
  const skySeaMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#bfe8ff',
      transparent: true,
      opacity: 0.58,
    }),
  );
  const skySea = new THREE.Mesh(skySeaGeo, skySeaMat);
  skySea.rotation.x = -Math.PI / 2;
  skySea.position.set(0, -4.4, -7.5);
  group.add(skySea);

  // -------------------------------------------------------------------------
  // 3. Elevated Winding Scenic Cobblestone / Wooden Path Connecting Home -> Biomes 1..6
  // -------------------------------------------------------------------------
  const pathControlPoints: THREE.Vector3[] = [
    new THREE.Vector3(0, -0.22, 5.2),
    new THREE.Vector3(5.6, 0.05, 5.8),
  ];
  for (const spec of BIOME_WORLD_SPECS) {
    pathControlPoints.push(new THREE.Vector3(spec.center[0], spec.center[1] + 0.05, spec.center[2]));
  }

  const scenicCurve = new THREE.CatmullRomCurve3(pathControlPoints, false, 'catmullrom', 0.45);
  const steppingStoneGeo = trackGeo(new THREE.CylinderGeometry(0.46, 0.52, 0.12, 12));
  const woodBridgePlankGeo = trackGeo(new THREE.BoxGeometry(1.15, 0.12, 0.48));
  const bridgeWoodMat = trackMat(createCozyWoodMaterial({ color: '#b87644', roughness: 0.55 }));

  const stoneStepsCount = 84;
  for (let i = 0; i <= stoneStepsCount; i++) {
    const u = i / stoneStepsCount;
    const pt = scenicCurve.getPoint(u);
    const tangent = scenicCurve.getTangent(u);
    const useWoodBridge = i % 9 >= 6;
    const step = new THREE.Mesh(
      useWoodBridge ? woodBridgePlankGeo : steppingStoneGeo,
      useWoodBridge ? bridgeWoodMat : cobbleMat,
    );
    step.position.copy(pt);
    step.rotation.y = Math.atan2(tangent.x, tangent.z);
    step.receiveShadow = true;
    group.add(step);
  }

  // -------------------------------------------------------------------------
  // 4. 60 Interactive Level Nodes (10 per Biome) + 6 Biome Boss Pedestals
  // -------------------------------------------------------------------------
  const levelNodes: MapLevelNodeEntry[] = [];
  const bossPedestals: MapBossPedestalEntry[] = [];

  const discGeo = trackGeo(new THREE.CylinderGeometry(0.56, 0.64, 0.24, 18));
  const ringGeo = trackGeo(new THREE.TorusGeometry(0.66, 0.055, 8, 22));
  const starGeo = trackGeo(new THREE.OctahedronGeometry(0.11, 0));
  const nodeHitboxGeo = trackGeo(new THREE.CylinderGeometry(0.76, 0.76, 0.9, 12));
  const nodeHitboxMat = trackMat(
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
  );

  for (let b = 0; b < BIOME_WORLD_SPECS.length; b++) {
    const spec = BIOME_WORLD_SPECS[b];
    const [bx, by, bz] = spec.center;
    const chapterLevels = LEVELS.filter((l) => (l.chapter ?? 1) === spec.biomeIndex);

    // Arrange 10 level nodes cleanly around the outer scenic ring of each biome island
    for (let idx = 0; idx < chapterLevels.length; idx++) {
      const level = chapterLevels[idx];
      const angle = -Math.PI * 0.75 + (idx / Math.max(1, chapterLevels.length - 1)) * Math.PI * 1.55;
      const ringR = spec.islandRadius * 0.66;
      const nx = bx + Math.cos(angle) * ringR;
      const nz = bz + Math.sin(angle) * ringR;
      const ny = by + 0.14;

      const nodeGroup = new THREE.Group();
      nodeGroup.name = `map_level_node_${level.id}`;
      nodeGroup.position.set(nx, ny, nz);

      const discMat = trackMat(
        createCozyClayMaterial({ color: spec.accentColor, roughness: 0.44 }),
      );
      const discMesh = new THREE.Mesh(discGeo, discMat);
      discMesh.castShadow = true;
      discMesh.receiveShadow = true;

      const ringMat = trackMat(
        createCozyClayMaterial({
          color: '#fff2c2',
          emissive: '#ffd257',
          emissiveIntensity: 0.25,
        }),
      );
      const ringMesh = new THREE.Mesh(ringGeo, ringMat);
      ringMesh.rotation.x = Math.PI / 2;
      ringMesh.position.y = 0.08;

      const starMeshes: THREE.Mesh[] = [];
      const starMats: THREE.MeshStandardMaterial[] = [];
      for (let s = 0; s < 3; s++) {
        const sMat = trackMat(
          createCozyClayMaterial({
            color: '#6b6f80',
            roughness: 0.35,
          }),
        );
        const sMesh = new THREE.Mesh(starGeo, sMat);
        sMesh.position.set((s - 1) * 0.24, 0.28, 0);
        nodeGroup.add(sMesh);
        starMeshes.push(sMesh);
        starMats.push(sMat);
      }

      const hitbox = new THREE.Mesh(nodeHitboxGeo, nodeHitboxMat);
      hitbox.position.y = 0.35;

      nodeGroup.add(discMesh, ringMesh, hitbox);
      tagSubtreeUserData(nodeGroup, 'mapNodeLevelId', level.id);
      group.add(nodeGroup);
      interactiveObjects.push(hitbox);

      levelNodes.push({
        levelId: level.id,
        biomeIndex: spec.biomeIndex,
        group: nodeGroup,
        discMesh,
        discMat,
        ringMesh,
        ringMat,
        starMeshes,
        starMats,
        hitbox,
        baseY: ny,
      });
    }

    // Build 1 Biome Boss Pedestal at the crest/overlook of each biome
    const bossAngle = Math.PI * 0.96;
    const bossR = spec.islandRadius * 0.42;
    const bossX = bx + Math.cos(bossAngle) * bossR;
    const bossZ = bz + Math.sin(bossAngle) * bossR;
    const bossY = by + 0.16;

    const bossGroup = new THREE.Group();
    bossGroup.name = `map_boss_pedestal_${spec.biomeIndex}`;
    bossGroup.position.set(bossX, bossY, bossZ);

    const pedestalMat = trackMat(
      createCozyClayMaterial({ color: '#d45a79', roughness: 0.42 }),
    );
    const pedestalBase = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.88, 1.05, 0.44, 16)),
      pedestalMat,
    );
    pedestalBase.position.y = 0.22;
    pedestalBase.castShadow = true;

    const crystalMat = trackMat(
      createCozyClayMaterial({
        color: spec.accentColor,
        emissive: spec.accentColor,
        emissiveIntensity: 0.65,
        roughness: 0.22,
      }),
    );
    const crystalMesh = new THREE.Mesh(
      trackGeo(new THREE.OctahedronGeometry(0.46, 0)),
      crystalMat,
    );
    crystalMesh.position.y = 1.08;

    const bossRingMat = trackMat(
      createCozyClayMaterial({
        color: '#ffd966',
        emissive: '#ffaa33',
        emissiveIntensity: 0.55,
      }),
    );
    const bossRing = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.96, 0.075, 8, 24)),
      bossRingMat,
    );
    bossRing.rotation.x = Math.PI / 2;
    bossRing.position.y = 0.14;

    const bossHitbox = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(1.15, 1.15, 1.9, 12)),
      nodeHitboxMat,
    );
    bossHitbox.position.y = 0.9;

    bossGroup.add(pedestalBase, crystalMesh, bossRing, bossHitbox);
    tagSubtreeUserData(bossGroup, 'mapBossBiome', spec.biomeIndex);
    group.add(bossGroup);
    interactiveObjects.push(bossHitbox);

    bossPedestals.push({
      biomeIndex: spec.biomeIndex,
      group: bossGroup,
      pedestalMat,
      crystalMesh,
      crystalMat,
      ringMesh: bossRing,
      ringMat: bossRingMat,
      hitbox: bossHitbox,
      baseY: bossY,
    });
  }

  let currentFrontierLevel = 1;

  const syncState = (state: BiomeMapStateInput): void => {
    currentFrontierLevel = Math.max(1, state.highestUnlockedLevel);

    for (const node of levelNodes) {
      const spec = BIOME_WORLD_SPECS[node.biomeIndex - 1];
      const stars = state.levelStars[node.levelId] ?? 0;
      const isCleared = stars > 0 || node.levelId < currentFrontierLevel;
      const isFrontier = node.levelId === currentFrontierLevel;
      const isLocked = node.levelId > currentFrontierLevel;

      if (isLocked) {
        node.discMat.color.set('#7a8296');
        node.discMat.emissive.set('#000000');
        node.discMat.emissiveIntensity = 0;
        node.ringMat.color.set('#5c6273');
        node.ringMat.emissiveIntensity = 0;
      } else if (isFrontier) {
        node.discMat.color.set(spec?.accentColor ?? '#ffbe26');
        node.discMat.emissive.set(spec?.accentColor ?? '#ffbe26');
        node.discMat.emissiveIntensity = 0.45;
        node.ringMat.color.set('#fff5b8');
        node.ringMat.emissive.set('#ffd24d');
        node.ringMat.emissiveIntensity = 0.8;
      } else if (isCleared) {
        node.discMat.color.set('#62cf92');
        node.discMat.emissive.set('#2aa664');
        node.discMat.emissiveIntensity = 0.22;
        node.ringMat.color.set('#ffd86b');
        node.ringMat.emissive.set('#ffb838');
        node.ringMat.emissiveIntensity = 0.4;
      }

      for (let s = 0; s < 3; s++) {
        const lit = s < stars;
        node.starMats[s].color.set(lit ? '#ffd859' : '#5e6475');
        node.starMats[s].emissive.set(lit ? '#ffae2b' : '#000000');
        node.starMats[s].emissiveIntensity = lit ? 0.65 : 0;
      }
    }

    for (const boss of bossPedestals) {
      const chapterMeta = CHAPTER_META[boss.biomeIndex - 1];
      const bossLevelThreshold = chapterMeta ? chapterMeta.endLevel : boss.biomeIndex * 10;
      const defeated = Boolean(state.biomeBossCleared[boss.biomeIndex]);
      const unlocked = currentFrontierLevel >= bossLevelThreshold || defeated;

      if (defeated) {
        boss.pedestalMat.color.set('#5cc98f');
        boss.crystalMat.color.set('#ffe27a');
        boss.crystalMat.emissive.set('#ffbe33');
        boss.crystalMat.emissiveIntensity = 0.55;
        boss.ringMat.color.set('#96f7c2');
        boss.ringMat.emissiveIntensity = 0.5;
      } else if (unlocked) {
        boss.pedestalMat.color.set('#d9486f');
        boss.crystalMat.color.set('#ff5c8a');
        boss.crystalMat.emissive.set('#ff2b63');
        boss.crystalMat.emissiveIntensity = 0.85;
        boss.ringMat.color.set('#ffd257');
        boss.ringMat.emissiveIntensity = 0.75;
      } else {
        boss.pedestalMat.color.set('#6d7387');
        boss.crystalMat.color.set('#7a8296');
        boss.crystalMat.emissive.set('#000000');
        boss.crystalMat.emissiveIntensity = 0;
        boss.ringMat.color.set('#545a6e');
        boss.ringMat.emissiveIntensity = 0;
      }
    }
  };

  syncState({
    highestUnlockedLevel: 1,
    levelStars: {},
    biomeBossCleared: {},
  });

  const update = (_dtSec: number, elapsedSec: number): void => {
    for (const boss of bossPedestals) {
      boss.crystalMesh.rotation.y = elapsedSec * 1.1 + boss.biomeIndex;
      boss.crystalMesh.position.y =
        1.08 + Math.sin(elapsedSec * 2.2 + boss.biomeIndex) * 0.1;
    }

    for (const node of levelNodes) {
      if (node.levelId === currentFrontierLevel) {
        const pulse = 1 + Math.sin(elapsedSec * 4.2) * 0.08;
        node.ringMesh.scale.setScalar(pulse);
      } else {
        node.ringMesh.scale.setScalar(1);
      }
    }
  };

  return {
    group,
    homeIslandGroup,
    homeHitbox,
    biomeGroups,
    levelNodes,
    bossPedestals,
    interactiveObjects,
    biomeCenters,
    syncState,
    update,
    dispose: () => {
      group.removeFromParent();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of textures) t.dispose();
    },
  };
}
