import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const ENV_TARGETS_BY_TEXTURE = new WeakMap<THREE.Texture, THREE.WebGLRenderTarget>();
let sharedShadowTexture: THREE.Texture | null = null;

export interface CozyLightRigOptions {
  keyColor?: THREE.ColorRepresentation;
  keyIntensity?: number;
  keyPosition?: readonly [number, number, number];
  hemiSkyColor?: THREE.ColorRepresentation;
  hemiGroundColor?: THREE.ColorRepresentation;
  hemiIntensity?: number;
  rimColor?: THREE.ColorRepresentation;
  rimIntensity?: number;
  rimPosition?: readonly [number, number, number];
  environmentIntensity?: number;
  castShadow?: boolean;
}

export interface CozyLightRig {
  group: THREE.Group;
  keyLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  rimLight: THREE.DirectionalLight;
  dispose: () => void;
}

export interface CozyMaterialOptions {
  color: THREE.ColorRepresentation;
  maxChannel?: number;
  roughness?: number;
  metalness?: number;
  clearcoat?: number;
  clearcoatRoughness?: number;
  sheen?: number;
  sheenRoughness?: number;
  sheenColor?: THREE.ColorRepresentation;
  emissive?: THREE.ColorRepresentation;
  emissiveIntensity?: number;
  envMapIntensity?: number;
  opacity?: number;
  transparent?: boolean;
  side?: THREE.Side;
  map?: THREE.Texture | null;
}

export function configureCozyRenderer(renderer: THREE.WebGLRenderer): THREE.WebGLRenderer {
  THREE.ColorManagement.enabled = true;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  return renderer;
}

export function createCozyRoomEnv(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
  roomEnv.dispose();
  pmremGenerator.dispose();
  ENV_TARGETS_BY_TEXTURE.set(envTarget.texture, envTarget);
  return envTarget.texture;
}

export function disposeCozyRoomEnv(texture: THREE.Texture | null | undefined): void {
  if (!texture) return;
  const target = ENV_TARGETS_BY_TEXTURE.get(texture);
  if (target) {
    target.dispose();
    ENV_TARGETS_BY_TEXTURE.delete(texture);
  } else {
    texture.dispose();
  }
}

export function createCozyLightRig(
  scene: THREE.Scene,
  options: CozyLightRigOptions = {},
): CozyLightRig {
  const group = new THREE.Group();
  group.name = 'cozy-light-rig';

  const keyLight = new THREE.DirectionalLight(
    options.keyColor ?? '#fff5e4',
    options.keyIntensity ?? 0.92,
  );
  const keyPos = options.keyPosition ?? [3.6, 5.8, 5.2];
  keyLight.position.set(keyPos[0], keyPos[1], keyPos[2]);
  if (options.castShadow) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 28;
    keyLight.shadow.camera.left = -5.5;
    keyLight.shadow.camera.right = 5.5;
    keyLight.shadow.camera.top = 5.5;
    keyLight.shadow.camera.bottom = -5.5;
    keyLight.shadow.bias = -0.0006;
    keyLight.shadow.normalBias = 0.03;
  }

  const hemiLight = new THREE.HemisphereLight(
    options.hemiSkyColor ?? '#fff8ef',
    options.hemiGroundColor ?? '#7a523c',
    options.hemiIntensity ?? 0.58,
  );

  const rimLight = new THREE.DirectionalLight(
    options.rimColor ?? '#cfe8ff',
    options.rimIntensity ?? 0.42,
  );
  const rimPos = options.rimPosition ?? [-4.0, 3.6, -4.5];
  rimLight.position.set(rimPos[0], rimPos[1], rimPos[2]);

  group.add(keyLight, hemiLight, rimLight);
  scene.add(group);

  if (options.environmentIntensity !== undefined) {
    scene.environmentIntensity = options.environmentIntensity;
  } else if (scene.environment) {
    scene.environmentIntensity = 0.28;
  }

  return {
    group,
    keyLight,
    hemiLight,
    rimLight,
    dispose: () => {
      group.removeFromParent();
      keyLight.dispose();
      hemiLight.dispose();
      rimLight.dispose();
    },
  };
}

/**
 * Clamps diffuse/albedo luminance so highlights stay creamy storybook pastel
 * and never blow out to harsh `#ffffff` under sunlit lighting.
 */
export function clampCozyColor(
  hexOrColor: THREE.ColorRepresentation,
  maxChannel = 0.88,
): THREE.Color {
  const color = hexOrColor instanceof THREE.Color
    ? hexOrColor.clone()
    : new THREE.Color(hexOrColor);

  const ceiling = Math.max(0.05, Math.min(1.0, maxChannel));
  const peak = Math.max(color.r, color.g, color.b);
  if (peak > ceiling && peak > 1e-6) {
    color.multiplyScalar(ceiling / peak);
  }
  return color;
}

export function createCozyClayMaterial(
  options: CozyMaterialOptions,
): THREE.MeshStandardMaterial {
  const maxChannel = options.maxChannel ?? 0.88;
  return new THREE.MeshStandardMaterial({
    color: clampCozyColor(options.color, maxChannel),
    roughness: options.roughness ?? 0.56,
    metalness: options.metalness ?? 0.02,
    envMapIntensity: options.envMapIntensity ?? 0.28,
    emissive: options.emissive ? clampCozyColor(options.emissive, maxChannel) : new THREE.Color(0x000000),
    emissiveIntensity: options.emissiveIntensity ?? 0.0,
    opacity: options.opacity ?? 1.0,
    transparent: options.transparent ?? false,
    side: options.side ?? THREE.FrontSide,
    map: options.map ?? null,
  });
}

export function createCozyWoodMaterial(
  options: CozyMaterialOptions,
): THREE.MeshPhysicalMaterial {
  const maxChannel = options.maxChannel ?? 0.85;
  return new THREE.MeshPhysicalMaterial({
    color: clampCozyColor(options.color, maxChannel),
    roughness: options.roughness ?? 0.44,
    metalness: options.metalness ?? 0.04,
    clearcoat: options.clearcoat ?? 0.36,
    clearcoatRoughness: options.clearcoatRoughness ?? 0.24,
    envMapIntensity: options.envMapIntensity ?? 0.32,
    emissive: options.emissive ? clampCozyColor(options.emissive, maxChannel) : new THREE.Color(0x000000),
    emissiveIntensity: options.emissiveIntensity ?? 0.0,
    side: options.side ?? THREE.FrontSide,
    map: options.map ?? null,
  });
}

export function createCozyPlushMaterial(
  options: CozyMaterialOptions,
): THREE.MeshPhysicalMaterial {
  const maxChannel = options.maxChannel ?? 0.88;
  const baseColor = clampCozyColor(options.color, maxChannel);
  const sheenColor = options.sheenColor
    ? clampCozyColor(options.sheenColor, maxChannel)
    : baseColor.clone().lerp(new THREE.Color('#fff5e6'), 0.45);
  return new THREE.MeshPhysicalMaterial({
    color: baseColor,
    roughness: options.roughness ?? 0.72,
    metalness: options.metalness ?? 0.0,
    sheen: options.sheen ?? 0.55,
    sheenRoughness: options.sheenRoughness ?? 0.46,
    sheenColor,
    envMapIntensity: options.envMapIntensity ?? 0.24,
    emissive: options.emissive ? clampCozyColor(options.emissive, maxChannel) : new THREE.Color(0x000000),
    emissiveIntensity: options.emissiveIntensity ?? 0.0,
    opacity: options.opacity ?? 1.0,
    transparent: options.transparent ?? false,
    side: options.side ?? THREE.FrontSide,
    map: options.map ?? null,
  });
}

export function createCozyGlassMaterial(
  options: Partial<CozyMaterialOptions> = {},
): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: clampCozyColor(options.color ?? '#eaf7ff', 0.88),
    roughness: options.roughness ?? 0.08,
    metalness: options.metalness ?? 0.0,
    clearcoat: options.clearcoat ?? 1.0,
    clearcoatRoughness: options.clearcoatRoughness ?? 0.06,
    transparent: true,
    opacity: options.opacity ?? 0.34,
    depthWrite: false,
    envMapIntensity: options.envMapIntensity ?? 0.72,
    side: options.side ?? THREE.FrontSide,
  });
}

export function createCozyMetalMaterial(
  options: CozyMaterialOptions,
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: clampCozyColor(options.color, options.maxChannel ?? 0.88),
    roughness: options.roughness ?? 0.26,
    metalness: options.metalness ?? 0.78,
    envMapIntensity: options.envMapIntensity ?? 0.68,
    emissive: options.emissive ? clampCozyColor(options.emissive, 0.88) : new THREE.Color(0x000000),
    emissiveIntensity: options.emissiveIntensity ?? 0.0,
    side: options.side ?? THREE.FrontSide,
  });
}

function getContactShadowTexture(): THREE.Texture | null {
  if (sharedShadowTexture) return sharedShadowTexture;
  if (typeof document === 'undefined') return null;

  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, size * 0.08, half, half, half);
  grad.addColorStop(0, 'rgba(54, 30, 18, 0.52)');
  grad.addColorStop(0.55, 'rgba(54, 30, 18, 0.22)');
  grad.addColorStop(1, 'rgba(54, 30, 18, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  sharedShadowTexture = texture;
  return texture;
}

/**
 * Soft radial contact shadow disc lifted at `y = 0.003` with `polygonOffset`
 * and `depthWrite: false` so grounded actors never z-fight or float.
 */
export function createContactShadowDisc(
  radius = 0.45,
  opacity = 0.42,
): THREE.Mesh {
  const geo = new THREE.CircleGeometry(radius, 24);
  const shadowTex = getContactShadowTexture();
  const mat = new THREE.MeshBasicMaterial({
    color: shadowTex ? '#ffffff' : '#3a2012',
    map: shadowTex,
    transparent: true,
    opacity: shadowTex ? opacity : opacity * 0.45,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const disc = new THREE.Mesh(geo, mat);
  disc.name = 'contact-shadow-disc';
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = 0.003;
  disc.renderOrder = -1;
  return disc;
}

/**
 * Adds a thin inverted-hull warm-umber ink outline (`#4a2818`) for crisp
 * storybook silhouette separation on hero meshes.
 */
export function addWarmUmberOutline(
  mesh: THREE.Mesh,
  scale = 1.045,
  color: THREE.ColorRepresentation = '#4a2818',
): THREE.Mesh {
  const outlineMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(color),
    side: THREE.BackSide,
  });
  const outline = new THREE.Mesh(mesh.geometry, outlineMat);
  outline.name = `${mesh.name || 'mesh'}_outline`;
  outline.scale.setScalar(scale);
  outline.castShadow = false;
  outline.receiveShadow = false;
  outline.userData.isOutline = true;
  outline.userData.sharedGeometry = true;
  mesh.add(outline);
  return outline;
}
