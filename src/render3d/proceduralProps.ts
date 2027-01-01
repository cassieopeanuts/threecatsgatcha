import * as THREE from 'three';
import {
  addWarmUmberOutline,
  createCozyClayMaterial,
  createCozyGlassMaterial,
  createCozyMetalMaterial,
  createCozyPlushMaterial,
  createCozyWoodMaterial,
} from './cozyMaterials.ts';
import {
  createBraidedRugSurfaceMaps,
  createBraidedRugTexture,
  createCornerAoTexture,
  createFramedCatPortraitTexture,
  createLightPoolTexture,
  createPawArtTexture,
  createRoofShingleTextures,
  createSkyGradientTexture,
  createWallpaperSurfaceMaps,
  createWallpaperTexture,
  createWoodPlankSurfaceMaps,
  createWoodPlankTexture,
} from './roomTextures.ts';

export interface ProceduralPropBuildResult {
  group: THREE.Group;
  clips: THREE.AnimationClip[];
  tintableMaterials: THREE.MeshStandardMaterial[];
}

function makeQuatTrack(
  nodeName: string,
  times: number[],
  eulers: Array<[number, number, number]>,
): THREE.QuaternionKeyframeTrack {
  const values: number[] = [];
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  for (const [rx, ry, rz] of eulers) {
    e.set(rx, ry, rz);
    q.setFromEuler(e);
    values.push(q.x, q.y, q.z, q.w);
  }
  return new THREE.QuaternionKeyframeTrack(`${nodeName}.quaternion`, times, values);
}

function buildGenericInteractClips(
  pivotName: string,
  mode: 'interact' | 'roll' | 'sway' | 'wiggle' | 'squish' | 'pulse',
): THREE.AnimationClip[] {
  const idle = new THREE.AnimationClip('idle', 2.6, [
    new THREE.VectorKeyframeTrack(
      `${pivotName}.scale`,
      [0, 1.3, 2.6],
      [1, 1, 1, 1.015, 0.99, 1.015, 1, 1, 1],
    ),
    makeQuatTrack(pivotName, [0, 1.3, 2.6], [
      [0, 0, 0],
      [0, 0.02, 0.015],
      [0, 0, 0],
    ]),
  ]);

  let actionClip: THREE.AnimationClip;
  if (mode === 'roll') {
    actionClip = new THREE.AnimationClip('roll', 0.9, [
      makeQuatTrack(pivotName, [0, 0.225, 0.45, 0.675, 0.9], [
        [0, 0, 0],
        [0, 0, -Math.PI * 0.5],
        [0, 0, -Math.PI],
        [0, 0, -Math.PI * 1.5],
        [0, 0, -Math.PI * 2],
      ]),
      new THREE.VectorKeyframeTrack(
        `${pivotName}.position`,
        [0, 0.225, 0.45, 0.675, 0.9],
        [0, 0, 0, 0.08, 0.04, 0, 0, 0, 0, -0.08, 0.04, 0, 0, 0, 0],
      ),
    ]);
  } else if (mode === 'sway') {
    actionClip = new THREE.AnimationClip('sway', 1.1, [
      makeQuatTrack(pivotName, [0, 0.275, 0.55, 0.825, 1.1], [
        [0, 0, 0],
        [0.08, 0, 0.22],
        [0, 0, 0],
        [-0.08, 0, -0.22],
        [0, 0, 0],
      ]),
    ]);
  } else if (mode === 'wiggle') {
    actionClip = new THREE.AnimationClip('wiggle', 0.8, [
      makeQuatTrack(pivotName, [0, 0.2, 0.4, 0.6, 0.8], [
        [0, 0, 0],
        [0, 0.28, 0.08],
        [0, -0.28, -0.08],
        [0, 0.18, 0.05],
        [0, 0, 0],
      ]),
      new THREE.VectorKeyframeTrack(
        `${pivotName}.position`,
        [0, 0.2, 0.4, 0.6, 0.8],
        [0, 0, 0, 0, 0.05, 0.04, 0, 0, 0, 0, 0.03, 0, 0, 0, 0],
      ),
    ]);
  } else if (mode === 'squish') {
    actionClip = new THREE.AnimationClip('squish', 0.75, [
      new THREE.VectorKeyframeTrack(
        `${pivotName}.scale`,
        [0, 0.18, 0.42, 0.75],
        [1, 1, 1, 1.22, 0.76, 1.22, 0.92, 1.10, 0.92, 1, 1, 1],
      ),
    ]);
  } else if (mode === 'pulse') {
    actionClip = new THREE.AnimationClip('pulse', 0.9, [
      new THREE.VectorKeyframeTrack(
        `${pivotName}.scale`,
        [0, 0.35, 0.65, 0.9],
        [1, 1, 1, 1.16, 1.16, 1.16, 0.96, 0.96, 0.96, 1, 1, 1],
      ),
      makeQuatTrack(pivotName, [0, 0.45, 0.9], [
        [0, 0, 0],
        [0, Math.PI, 0],
        [0, Math.PI * 2, 0],
      ]),
    ]);
  } else {
    actionClip = new THREE.AnimationClip('interact', 0.85, [
      new THREE.VectorKeyframeTrack(
        `${pivotName}.scale`,
        [0, 0.22, 0.5, 0.85],
        [1, 1, 1, 1.08, 0.92, 1.08, 0.98, 1.04, 0.98, 1, 1, 1],
      ),
      makeQuatTrack(pivotName, [0, 0.22, 0.5, 0.85], [
        [0, 0, 0],
        [0, 0.05, 0.04],
        [0, -0.05, -0.04],
        [0, 0, 0],
      ]),
    ]);
  }

  return [idle, actionClip];
}

function buildFurnitureOrScratcherOrToy(id: string): ProceduralPropBuildResult {
  const group = new THREE.Group();
  group.name = `${id}_procedural`;
  const pivot = new THREE.Group();
  pivot.name = 'prop_pivot';
  group.add(pivot);

  const woodWarm = createCozyWoodMaterial({ color: '#c4834b' });
  const woodDark = createCozyWoodMaterial({ color: '#784627' });
  const creamPlush = createCozyPlushMaterial({ color: '#f2e6d3' });
  const pinkPlush = createCozyPlushMaterial({ color: '#eb9cb3' });
  const mintPlush = createCozyPlushMaterial({ color: '#64c29a' });
  const skyPlush = createCozyPlushMaterial({ color: '#82b9eb' });
  const plumPlush = createCozyPlushMaterial({ color: '#9e78d4' });
  const goldMat = createCozyMetalMaterial({ color: '#e6b84c' });

  const tintable: THREE.MeshStandardMaterial[] = [];
  let clipMode: 'interact' | 'roll' | 'sway' | 'wiggle' | 'squish' | 'pulse' = 'interact';

  switch (id) {
    case 'furn_wicker_basket': {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.34, 0.28, 20), woodWarm);
      base.position.y = 0.14;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.41, 0.05, 10, 22), woodDark);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.28;
      const cushion = new THREE.Mesh(new THREE.SphereGeometry(0.36, 18, 12), pinkPlush);
      cushion.scale.set(1, 0.38, 1);
      cushion.position.y = 0.21;
      addWarmUmberOutline(base, 1.03);
      pivot.add(base, rim, cushion);
      tintable.push(pinkPlush);
      break;
    }

    case 'furn_pastel_sofa': {
      const seat = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.26, 0.62), pinkPlush);
      seat.position.y = 0.25;
      const back = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.44, 0.18), pinkPlush);
      back.position.set(0, 0.48, -0.22);
      for (const sx of [-0.52, 0.52]) {
        const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.38, 8, 12), pinkPlush);
        arm.rotation.x = Math.PI / 2;
        arm.position.set(sx, 0.38, 0.02);
        pivot.add(arm);
      }
      for (const lx of [-0.46, 0.46]) {
        for (const lz of [-0.22, 0.22]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.03, 0.14, 10), woodDark);
          leg.position.set(lx, 0.07, lz);
          pivot.add(leg);
        }
      }
      const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.10), creamPlush);
      pillow.position.set(-0.30, 0.45, -0.06);
      pillow.rotation.z = 0.22;
      addWarmUmberOutline(seat, 1.025);
      pivot.add(seat, back, pillow);
      tintable.push(pinkPlush);
      break;
    }

    case 'furn_bookshelf_nook': {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.55, 0.42), woodWarm);
      frame.position.y = 0.775;
      const backPanel = new THREE.Mesh(new THREE.BoxGeometry(0.90, 1.50, 0.05), woodDark);
      backPanel.position.set(0, 0.775, -0.18);
      pivot.add(frame, backPanel);
      const bookColors = ['#e86882', '#52b88f', '#f0b849', '#5a94e0', '#9f6ee0'];
      for (let s = 0; s < 3; s++) {
        const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.05, 0.44), woodDark);
        shelf.position.set(0, 0.34 + s * 0.45, 0);
        pivot.add(shelf);
        for (let b = 0; b < 4; b++) {
          const bookMat = createCozyClayMaterial({ color: bookColors[(s + b) % bookColors.length] });
          const book = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.26, 0.24), bookMat);
          book.position.set(-0.26 + b * 0.16, 0.50 + s * 0.45, 0.04);
          pivot.add(book);
        }
      }
      const pot = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.08, 0.14, 12),
        createCozyClayMaterial({ color: '#d97a54' }),
      );
      pot.position.set(0.24, 1.62, 0.04);
      const plant = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 10), mintPlush);
      plant.position.set(0.24, 1.74, 0.04);
      pivot.add(pot, plant);
      tintable.push(woodWarm);
      break;
    }

    case 'furn_window_hammock': {
      for (const sx of [-0.48, 0.48]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.85, 10), woodDark);
        post.position.set(sx, 0.425, 0);
        const foot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.48), woodDark);
        foot.position.set(sx, 0.025, 0);
        pivot.add(post, foot);
      }
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 1.04, 10), woodWarm);
      bar.rotation.z = Math.PI / 2;
      bar.position.y = 0.82;
      const sling = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.32, 0.82, 16, 1, true, Math.PI * 0.18, Math.PI * 0.64),
        skyPlush,
      );
      sling.material.side = THREE.DoubleSide;
      sling.rotation.z = Math.PI / 2;
      sling.rotation.x = Math.PI;
      sling.position.y = 0.72;
      const cushion = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), creamPlush);
      cushion.scale.set(1.5, 0.45, 1.0);
      cushion.position.y = 0.46;
      pivot.add(bar, sling, cushion);
      tintable.push(skyPlush);
      break;
    }

    case 'furn_tea_table': {
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.46, 0.06, 24), woodWarm);
      top.position.y = 0.48;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 0.44, 14), woodDark);
      stem.position.y = 0.24;
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.06, 18), woodDark);
      base.position.y = 0.03;
      const teapot = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 12), pinkPlush);
      teapot.position.set(-0.10, 0.60, -0.02);
      const lid = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), goldMat);
      lid.position.set(-0.10, 0.71, -0.02);
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.04, 0.07, 12), creamPlush);
      cup.position.set(0.16, 0.545, 0.10);
      const tart = new THREE.Mesh(
        new THREE.CylinderGeometry(0.09, 0.08, 0.04, 12),
        createCozyClayMaterial({ color: '#f0b865' }),
      );
      tart.position.set(0.06, 0.53, -0.14);
      pivot.add(top, stem, base, teapot, lid, cup, tart);
      tintable.push(woodWarm, pinkPlush);
      break;
    }

    case 'furn_royal_canopy': {
      const mattress = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.24, 0.88), creamPlush);
      mattress.position.y = 0.26;
      const blanket = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.10, 0.54), pinkPlush);
      blanket.position.set(0, 0.35, 0.18);
      pivot.add(mattress, blanket);
      for (const px of [-0.50, 0.50]) {
        for (const pz of [-0.40, 0.40]) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, 1.48, 10), woodDark);
          post.position.set(px, 0.74, pz);
          const finial = new THREE.Mesh(new THREE.SphereGeometry(0.058, 10, 10), goldMat);
          finial.position.set(px, 1.50, pz);
          pivot.add(post, finial);
        }
      }
      const canopyTop = new THREE.Mesh(new THREE.ConeGeometry(0.78, 0.32, 4), plumPlush);
      canopyTop.rotation.y = Math.PI / 4;
      canopyTop.position.y = 1.62;
      const crown = new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 0), goldMat);
      crown.position.y = 1.80;
      pivot.add(canopyTop, crown);
      tintable.push(plumPlush, pinkPlush);
      break;
    }

    case 'scratch_sisal_post': {
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.10, 0.68), creamPlush);
      base.position.y = 0.05;
      const sisalMat = createCozyClayMaterial({ color: '#d9b882', roughness: 0.88 });
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.05, 16), sisalMat);
      post.position.y = 0.62;
      const topPerch = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.09, 18), creamPlush);
      topPerch.position.y = 1.18;
      const string = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.24, 6), goldMat);
      string.position.set(0.22, 1.02, 0.14);
      const bell = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 10), goldMat);
      bell.position.set(0.22, 0.89, 0.14);
      addWarmUmberOutline(post, 1.04);
      pivot.add(base, post, topPerch, string, bell);
      tintable.push(creamPlush, sisalMat);
      break;
    }

    case 'scratch_cactus_tower': {
      const pot = new THREE.Mesh(
        new THREE.CylinderGeometry(0.30, 0.22, 0.24, 18),
        createCozyClayMaterial({ color: '#cf744c' }),
      );
      pot.position.y = 0.12;
      const trunk = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.92, 10, 16), mintPlush);
      trunk.position.y = 0.78;
      const armL = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.30, 8, 12), mintPlush);
      armL.position.set(-0.24, 0.80, 0);
      armL.rotation.z = 0.48;
      const armR = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.28, 8, 12), mintPlush);
      armR.position.set(0.24, 0.92, 0);
      armR.rotation.z = -0.45;
      const flower = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 10), pinkPlush);
      flower.position.y = 1.44;
      addWarmUmberOutline(trunk, 1.035);
      pivot.add(pot, trunk, armL, armR, flower);
      tintable.push(mintPlush);
      break;
    }

    case 'scratch_mushroom_house': {
      const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.34, 0.82, 18), creamPlush);
      stalk.position.y = 0.41;
      const door = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.14, 8, 10), woodDark);
      door.position.set(0, 0.18, 0.26);
      const capMat = createCozyClayMaterial({ color: '#de5b74', roughness: 0.48 });
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.54, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.56), capMat);
      cap.position.y = 0.76;
      for (const [sx, sy, sz] of [
        [-0.22, 1.06, 0.30],
        [0.24, 1.02, 0.24],
        [0.02, 1.22, -0.14],
      ] as const) {
        const spot = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), creamPlush);
        spot.position.set(sx, sy, sz);
        spot.scale.set(1, 0.55, 1);
        pivot.add(spot);
      }
      addWarmUmberOutline(cap, 1.03);
      pivot.add(stalk, door, cap);
      tintable.push(capMat, creamPlush);
      break;
    }

    case 'scratch_celestial_castle': {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.64, 0.36, 20), plumPlush);
      base.position.y = 0.18;
      const towerMain = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.28, 1.15, 18), creamPlush);
      towerMain.position.y = 0.88;
      const roofMain = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.42, 16), plumPlush);
      roofMain.position.y = 1.66;
      const moon = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.024, 8, 16, Math.PI * 1.45), goldMat);
      moon.position.y = 1.94;
      moon.rotation.z = Math.PI * 0.25;
      for (const sx of [-0.42, 0.42]) {
        const sideTower = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.78, 14), creamPlush);
        sideTower.position.set(sx, 0.62, 0.08);
        const sideRoof = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.28, 14), plumPlush);
        sideRoof.position.set(sx, 1.14, 0.08);
        pivot.add(sideTower, sideRoof);
      }
      pivot.add(base, towerMain, roofMain, moon);
      tintable.push(plumPlush, creamPlush);
      break;
    }

    case 'toy_yarn_ball': {
      clipMode = 'roll';
      const yarnMat = createCozyPlushMaterial({ color: '#f2c14e', roughness: 0.75 });
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.21, 18, 16), yarnMat);
      ball.position.y = 0.21;
      for (const [rx, ry, rz] of [
        [0.4, 0.2, 0.1],
        [-0.5, 0.9, 0.4],
        [1.1, 0.4, -0.3],
      ] as const) {
        const wrap = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.022, 8, 20), yarnMat);
        wrap.position.y = 0.21;
        wrap.rotation.set(rx, ry, rz);
        pivot.add(wrap);
      }
      const strand = new THREE.Mesh(new THREE.CapsuleGeometry(0.016, 0.18, 6, 8), yarnMat);
      strand.position.set(0.22, 0.04, 0.10);
      strand.rotation.z = Math.PI / 2 - 0.15;
      addWarmUmberOutline(ball, 1.045);
      pivot.add(ball, strand);
      tintable.push(yarnMat);
      break;
    }

    case 'toy_feather_wand': {
      clipMode = 'sway';
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 0.08, 16), woodDark);
      base.position.y = 0.04;
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.022, 0.62, 10), woodWarm);
      rod.position.set(-0.04, 0.34, 0);
      rod.rotation.z = -0.24;
      const feather1 = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.20, 8), mintPlush);
      feather1.position.set(0.12, 0.54, 0);
      feather1.rotation.z = 0.35;
      const feather2 = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.18, 8), pinkPlush);
      feather2.position.set(0.16, 0.48, 0.04);
      feather2.rotation.z = -0.2;
      const bell = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 10), goldMat);
      bell.position.set(0.08, 0.61, 0);
      pivot.add(base, rod, feather1, feather2, bell);
      tintable.push(mintPlush, pinkPlush);
      break;
    }

    case 'toy_plush_mouse': {
      clipMode = 'wiggle';
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), plumPlush);
      body.scale.set(0.9, 0.85, 1.45);
      body.position.y = 0.13;
      for (const sx of [-0.09, 0.09]) {
        const ear = new THREE.Mesh(new THREE.SphereGeometry(0.062, 10, 10), pinkPlush);
        ear.scale.set(1, 1, 0.38);
        ear.position.set(sx, 0.24, 0.10);
        pivot.add(ear);
      }
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 8), pinkPlush);
      nose.position.set(0, 0.13, 0.22);
      const tail = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.014, 6, 14, Math.PI * 1.15), pinkPlush);
      tail.position.set(0, 0.11, -0.24);
      tail.rotation.y = Math.PI / 2;
      addWarmUmberOutline(body, 1.05);
      pivot.add(body, nose, tail);
      tintable.push(plumPlush);
      break;
    }

    case 'toy_fish_pillow': {
      clipMode = 'squish';
      const fishBody = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 12), pinkPlush);
      fishBody.scale.set(1.38, 0.72, 0.55);
      fishBody.position.set(-0.04, 0.16, 0);
      const tailFin = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.16, 4), skyPlush);
      tailFin.rotation.z = -Math.PI / 2;
      tailFin.scale.set(1, 1, 0.45);
      tailFin.position.set(0.24, 0.16, 0);
      const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.018, 8, 16), creamPlush);
      stripe.rotation.y = Math.PI / 2;
      stripe.position.set(-0.02, 0.16, 0);
      addWarmUmberOutline(fishBody, 1.045);
      pivot.add(fishBody, tailFin, stripe);
      tintable.push(pinkPlush, skyPlush);
      break;
    }

    case 'toy_laser_orb': {
      clipMode = 'pulse';
      const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.20, 0.12, 16), woodDark);
      pedestal.position.y = 0.06;
      const orbMat = createCozyClayMaterial({
        color: '#88c9ff',
        emissive: '#4fa3f5',
        emissiveIntensity: 0.45,
        roughness: 0.18,
      });
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 18, 16), orbMat);
      orb.position.y = 0.34;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.018, 8, 24), goldMat);
      ring.position.y = 0.34;
      ring.rotation.x = 0.9;
      pivot.add(pedestal, orb, ring);
      tintable.push(orbMat);
      break;
    }

    default: {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), woodWarm);
      box.position.y = 0.25;
      pivot.add(box);
      break;
    }
  }

  return {
    group,
    clips: buildGenericInteractClips(pivot.name, clipMode),
    tintableMaterials: tintable,
  };
}

function buildHomeRoom(id: string): ProceduralPropBuildResult {
  const group = new THREE.Group();
  group.name = `${id}_procedural`;
  const tintable: THREE.MeshStandardMaterial[] = [];

  const roomW = 6.8;
  const roomH = 6.0;
  const roomD = 5.6;

  let floorColor = '#d49a63';
  let wallColor = '#f2dec2';
  let trimColor = '#8a5230';
  let rugColor = '#eba4b8';
  let accentColor = '#ffe4a3';

  if (id === 'home_matcha_veranda') {
    floorColor = '#b9c98d';
    wallColor = '#ece6cf';
    trimColor = '#7d5634';
    rugColor = '#5fa87c';
    accentColor = '#99db9b';
  } else if (id === 'home_berry_patisserie') {
    floorColor = '#f0d8dc';
    wallColor = '#f2c7d2';
    trimColor = '#a84f68';
    rugColor = '#e67594';
    accentColor = '#fff0cc';
  } else if (id === 'home_starlight_observatory') {
    floorColor = '#4c4270';
    wallColor = '#2f274d';
    trimColor = '#856eb8';
    rugColor = '#6f52a8';
    accentColor = '#ffd873';
  }

  const floorTex = createWoodPlankTexture(
    floorColor,
    id === 'home_starlight_observatory' ? '#2c2447' : '#854e28',
    id === 'home_starlight_observatory' ? '#1e1833' : '#573018',
  );
  const floorMaps = createWoodPlankSurfaceMaps();
  const wallTex = createWallpaperTexture(
    wallColor,
    id === 'home_starlight_observatory' ? '#4a3d7a' : '#c99c72',
  );
  const wallMaps = createWallpaperSurfaceMaps();
  const rugTex = createBraidedRugTexture(
    rugColor,
    id === 'home_starlight_observatory' ? '#9c7cd9' : '#fff0db',
    id === 'home_starlight_observatory' ? '#513782' : '#c97c93',
  );
  const rugMaps = createBraidedRugSurfaceMaps();

  const floorMat = createCozyWoodMaterial({ color: '#ffffff', roughness: 0.48 });
  floorMat.map = floorTex;
  floorMat.bumpMap = floorMaps.bumpMap;
  floorMat.bumpScale = 0.018;
  floorMat.roughnessMap = floorMaps.roughnessMap;

  const wallMat = createCozyClayMaterial({ color: '#ffffff', roughness: 0.78 });
  wallMat.map = wallTex;
  wallMat.bumpMap = wallMaps.bumpMap;
  wallMat.bumpScale = 0.012;
  wallMat.roughnessMap = wallMaps.roughnessMap;

  const trimMat = createCozyWoodMaterial({ color: trimColor, roughness: 0.42 });
  const rugMat = createCozyPlushMaterial({ color: '#ffffff', roughness: 0.80 });
  rugMat.map = rugTex;
  rugMat.bumpMap = rugMaps.bumpMap;
  rugMat.bumpScale = 0.024;
  rugMat.roughnessMap = rugMaps.roughnessMap;

  const accentMat = createCozyClayMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: 0.25,
  });
  tintable.push(floorMat, wallMat, rugMat, accentMat);

  // Floor at y = 0 (top surface flush at y = 0!)
  const floor = new THREE.Mesh(new THREE.BoxGeometry(roomW, 0.16, roomD), floorMat);
  floor.position.set(0, -0.08, 0);
  floor.receiveShadow = true;
  group.add(floor);

  // Real hollow back wall framing a TRUE 3D recessed window opening (x: [-0.95..0.95], y: [2.05..4.05])
  const wallZ = -roomD * 0.5;
  const backLeft = new THREE.Mesh(new THREE.BoxGeometry(2.45, roomH, 0.22), wallMat);
  backLeft.position.set(-2.175, roomH * 0.5, wallZ);
  const backRight = new THREE.Mesh(new THREE.BoxGeometry(2.45, roomH, 0.22), wallMat);
  backRight.position.set(2.175, roomH * 0.5, wallZ);
  const backBottom = new THREE.Mesh(new THREE.BoxGeometry(1.90, 2.05, 0.22), wallMat);
  backBottom.position.set(0, 1.025, wallZ);
  const backTop = new THREE.Mesh(new THREE.BoxGeometry(1.90, 1.95, 0.22), wallMat);
  backTop.position.set(0, 5.025, wallZ);
  group.add(backLeft, backRight, backBottom, backTop);

  // Soft Ambient Occlusion shadow strips along floor/wall seams & corners (instant 3D depth!)
  const aoTex = createCornerAoTexture(
    id === 'home_starlight_observatory' ? '14, 8, 28' : '58, 28, 12',
    id === 'home_starlight_observatory' ? 0.52 : 0.34,
  );
  const aoMat = new THREE.MeshBasicMaterial({
    map: aoTex,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  // Back wall-to-floor AO strip
  const aoFloorBack = new THREE.Mesh(new THREE.PlaneGeometry(roomW - 0.12, 1.15), aoMat);
  aoFloorBack.rotation.x = -Math.PI / 2;
  aoFloorBack.position.set(0, 0.008, wallZ + 0.68);
  // Lower back wall rising AO gradient
  const aoWallBottom = new THREE.Mesh(new THREE.PlaneGeometry(roomW - 0.12, 0.95), aoMat);
  aoWallBottom.position.set(0, 0.47, wallZ + 0.16);
  // Vertical left/right inner corner AO strips
  const aoCornerL = new THREE.Mesh(new THREE.PlaneGeometry(roomH, 0.92), aoMat);
  aoCornerL.rotation.z = -Math.PI / 2;
  aoCornerL.position.set(-roomW * 0.5 + 0.52, roomH * 0.5, wallZ + 0.155);
  const aoCornerR = new THREE.Mesh(new THREE.PlaneGeometry(roomH, 0.92), aoMat);
  aoCornerR.rotation.z = Math.PI / 2;
  aoCornerR.position.set(roomW * 0.5 - 0.52, roomH * 0.5, wallZ + 0.155);
  // Ceiling edge AO gradient
  const aoCeiling = new THREE.Mesh(new THREE.PlaneGeometry(roomW - 0.12, 1.15), aoMat);
  aoCeiling.rotation.z = Math.PI;
  aoCeiling.position.set(0, roomH - 0.62, wallZ + 0.16);
  group.add(aoFloorBack, aoWallBottom, aoCornerL, aoCornerR, aoCeiling);

  // Diagonal sunlit / moonlight window projection pool across the floor & rug!
  const poolTex = createLightPoolTexture(
    id === 'home_starlight_observatory'
      ? 'rgba(182, 198, 255, 0.34)'
      : 'rgba(255, 240, 186, 0.46)',
    id === 'home_starlight_observatory'
      ? 'rgba(130, 118, 232, 0.12)'
      : 'rgba(255, 214, 140, 0.16)',
  );
  const lightPool = new THREE.Mesh(
    new THREE.PlaneGeometry(3.6, 2.8),
    new THREE.MeshBasicMaterial({
      map: poolTex,
      transparent: true,
      depthWrite: false,
    }),
  );
  lightPool.rotation.x = -Math.PI / 2;
  lightPool.position.set(-0.22, 0.024, 0.05);
  group.add(lightPool);

  // Receding perspective wooden ceiling rafters running forward in Z for dramatic depth
  for (const rz of [-1.85, -0.35, 1.15]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(roomW, 0.22, 0.22), trimMat);
    beam.position.set(0, roomH - 0.18, rz);
    group.add(beam);
  }

  // Deep Exterior 3D Parallax World box behind the open window!
  const skyTex =
    id === 'home_starlight_observatory'
      ? createSkyGradientTexture('#120e2e', '#261e57', '#534194')
      : id === 'home_berry_patisserie'
        ? createSkyGradientTexture('#ffadc2', '#ffd6c4', '#fff2df')
        : id === 'home_matcha_veranda'
          ? createSkyGradientTexture('#8fd1f2', '#c8f0e0', '#eefbe8')
          : createSkyGradientTexture('#78b9f0', '#bce3ff', '#fff0c9');

  const extBack = new THREE.Mesh(
    new THREE.PlaneGeometry(4.4, 3.8),
    new THREE.MeshBasicMaterial({ map: skyTex }),
  );
  extBack.position.set(0, 3.05, wallZ - 1.35);
  group.add(extBack);

  // Exterior recessed window tunnel walls (depth = 1.35!)
  const tunnelMat = createCozyWoodMaterial({ color: trimColor, roughness: 0.5 });
  const tLeft = new THREE.Mesh(new THREE.BoxGeometry(0.10, 2.12, 1.35), tunnelMat);
  tLeft.position.set(-0.98, 3.05, wallZ - 0.68);
  const tRight = new THREE.Mesh(new THREE.BoxGeometry(0.10, 2.12, 1.35), tunnelMat);
  tRight.position.set(0.98, 3.05, wallZ - 0.68);
  const tTop = new THREE.Mesh(new THREE.BoxGeometry(2.06, 0.10, 1.35), tunnelMat);
  tTop.position.set(0, 4.08, wallZ - 0.68);
  const tBot = new THREE.Mesh(new THREE.BoxGeometry(2.06, 0.10, 1.35), tunnelMat);
  tBot.position.set(0, 2.02, wallZ - 0.68);
  group.add(tLeft, tRight, tTop, tBot);

  // Distant 3D rolling hills / skyline layer inside the window box for true parallax!
  const hillMatFar = createCozyClayMaterial({
    color:
      id === 'home_starlight_observatory'
        ? '#2e2461'
        : id === 'home_berry_patisserie'
          ? '#d68ea8'
          : '#78b88c',
    roughness: 0.9,
  });
  const hillMatNear = createCozyClayMaterial({
    color:
      id === 'home_starlight_observatory'
        ? '#1d1642'
        : id === 'home_berry_patisserie'
          ? '#bd6d89'
          : '#539c6d',
    roughness: 0.9,
  });
  const hill1 = new THREE.Mesh(new THREE.SphereGeometry(1.15, 16, 12), hillMatFar);
  hill1.scale.set(1.5, 0.72, 0.4);
  hill1.position.set(-0.55, 1.98, wallZ - 0.98);
  const hill2 = new THREE.Mesh(new THREE.SphereGeometry(1.05, 16, 12), hillMatNear);
  hill2.scale.set(1.4, 0.68, 0.38);
  hill2.position.set(0.68, 1.92, wallZ - 0.72);
  group.add(hill1, hill2);

  // Fluffy 3D drifting clouds (day rooms) or floating golden planet/stars (observatory)
  if (id !== 'home_starlight_observatory') {
    const cloudMat = createCozyClayMaterial({ color: '#fffbf2', roughness: 0.9 });
    for (const [cx, cy, cz, cs] of [
      [-0.45, 3.45, wallZ - 0.85, 0.22],
      [0.42, 3.22, wallZ - 0.62, 0.19],
    ] as const) {
      const cA = new THREE.Mesh(new THREE.SphereGeometry(cs, 10, 8), cloudMat);
      const cB = new THREE.Mesh(new THREE.SphereGeometry(cs * 0.75, 10, 8), cloudMat);
      cB.position.set(cs * 0.9, -cs * 0.12, 0);
      const cC = new THREE.Mesh(new THREE.SphereGeometry(cs * 0.68, 10, 8), cloudMat);
      cC.position.set(-cs * 0.82, -cs * 0.18, 0);
      const cg = new THREE.Group();
      cg.add(cA, cB, cC);
      cg.position.set(cx, cy, cz);
      group.add(cg);
    }
  } else {
    const planetMat = createCozyClayMaterial({
      color: '#ffd978',
      emissive: '#ffb838',
      emissiveIntensity: 0.75,
    });
    const moon = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 12), planetMat);
    moon.position.set(-0.42, 3.38, wallZ - 0.92);
    const moonRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.42, 0.035, 8, 22),
      createCozyMetalMaterial({ color: '#e6c2ff' }),
    );
    moonRing.position.copy(moon.position);
    moonRing.rotation.set(1.2, 0.4, 0.3);
    group.add(moon, moonRing);
  }

  // Framed 3D paw-print wall artwork + framed cat portrait + cozy corner floor lamp
  const artTex = createPawArtTexture(
    id === 'home_starlight_observatory' ? '#49387a' : '#fff0db',
    id === 'home_starlight_observatory' ? '#ffd978' : '#e87898',
  );
  const artFrame = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.90, 0.07), trimMat);
  artFrame.position.set(-2.08, 3.72, wallZ + 0.16);
  const artCanvas = new THREE.Mesh(
    new THREE.PlaneGeometry(0.62, 0.76),
    new THREE.MeshStandardMaterial({ map: artTex, roughness: 0.55 }),
  );
  artCanvas.position.set(-2.08, 3.72, wallZ + 0.205);
  group.add(artFrame, artCanvas);

  // Framed Cat Portrait on the right back wall
  const portraitTex = createFramedCatPortraitTexture(
    id === 'home_starlight_observatory' ? '#3b2c66' : '#ffeedb',
    id === 'home_matcha_veranda' ? '#8cc99f' : '#eba057',
    id === 'home_berry_patisserie' ? '#f27298' : '#6cb4eb',
  );
  const portraitFrame = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.92, 0.07), trimMat);
  portraitFrame.position.set(2.05, 3.74, wallZ + 0.16);
  const portraitCanvas = new THREE.Mesh(
    new THREE.PlaneGeometry(0.64, 0.78),
    new THREE.MeshStandardMaterial({ map: portraitTex, roughness: 0.52 }),
  );
  portraitCanvas.position.set(2.05, 3.74, wallZ + 0.205);
  group.add(portraitFrame, portraitCanvas);

  // Louvered wooden interior window shutters flanking the recessed window
  const shutterMat = createCozyWoodMaterial({
    color:
      id === 'home_starlight_observatory'
        ? '#5b488f'
        : id === 'home_berry_patisserie'
          ? '#d6708d'
          : id === 'home_matcha_veranda'
            ? '#649e76'
            : '#a8673e',
    roughness: 0.5,
  });
  for (const sx of [-1.30, 1.30]) {
    const shutter = new THREE.Mesh(new THREE.BoxGeometry(0.36, 2.02, 0.06), shutterMat);
    shutter.position.set(sx, 3.05, wallZ + 0.16);
    group.add(shutter);
    for (let louver = -3; louver <= 3; louver++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.04, 0.08), trimMat);
      slat.position.set(sx, 3.05 + louver * 0.24, wallZ + 0.17);
      group.add(slat);
    }
  }

  // Cozy floor lamp in left rear corner casting warm local glow
  const lampStand = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.04, 1.85, 8), trimMat);
  lampStand.position.set(-2.38, 0.925, wallZ + 0.58);
  const lampFoot = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.24, 0.08, 12), trimMat);
  lampFoot.position.set(-2.38, 0.04, wallZ + 0.58);
  const floorLampShade = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.30, 0.34, 14, 1, true),
    createCozyClayMaterial({
      color: '#ffebd1',
      emissive: '#ffcf6b',
      emissiveIntensity: id === 'home_starlight_observatory' ? 0.95 : 0.45,
      side: THREE.DoubleSide,
    }),
  );
  floorLampShade.position.set(-2.38, 1.92, wallZ + 0.58);
  group.add(lampStand, lampFoot, floorLampShade);

  // Lush corner potted houseplant (terracotta pot + stem + layered botanical leaf spheres)
  const cPot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.16, 0.34, 12),
    createCozyClayMaterial({ color: '#c96f4b' }),
  );
  cPot.position.set(2.42, 0.17, wallZ + 0.58);
  const cStem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.03, 0.038, 0.72, 6),
    createCozyWoodMaterial({ color: '#5c3c22' }),
  );
  cStem.position.set(2.42, 0.62, wallZ + 0.58);
  const leafMat = createCozyPlushMaterial({ color: '#4ea873', roughness: 0.65 });
  for (const [lx, ly, lz, lr] of [
    [2.28, 0.94, wallZ + 0.62, 0.22],
    [2.56, 0.88, wallZ + 0.52, 0.20],
    [2.42, 1.18, wallZ + 0.58, 0.24],
    [2.32, 1.06, wallZ + 0.44, 0.18],
  ] as const) {
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(lr, 10, 8), leafMat);
    leaf.scale.set(1.15, 0.72, 1.0);
    leaf.position.set(lx, ly, lz);
    group.add(leaf);
  }
  group.add(cPot, cStem);

  // Architectural wainscoting lower wall panel + molding rail across back wall
  const wainscotMat = createCozyWoodMaterial({
    color:
      id === 'home_starlight_observatory'
        ? '#3f3466'
        : id === 'home_berry_patisserie'
          ? '#e8b0bf'
          : id === 'home_matcha_veranda'
            ? '#d9d4b8'
            : '#e0c29e',
    roughness: 0.56,
  });
  const wainscot = new THREE.Mesh(new THREE.BoxGeometry(roomW - 0.2, 1.32, 0.08), wainscotMat);
  wainscot.position.set(0, 0.66, -roomD * 0.5 + 0.10);
  const chairRail = new THREE.Mesh(new THREE.BoxGeometry(roomW - 0.18, 0.09, 0.14), trimMat);
  chairRail.position.set(0, 1.34, -roomD * 0.5 + 0.13);
  group.add(wainscot, chairRail);

  // Vertical wainscoting slats for warm storybook depth
  const slatGeo = new THREE.BoxGeometry(0.06, 1.18, 0.04);
  for (let sx = -2.6; sx <= 2.61; sx += 0.65) {
    const slat = new THREE.Mesh(slatGeo, trimMat);
    slat.position.set(sx, 0.68, -roomD * 0.5 + 0.145);
    group.add(slat);
  }

  for (const sx of [-1, 1] as const) {
    const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.18, roomH, roomD), wallMat);
    sideWall.position.set(sx * (roomW * 0.5), roomH * 0.5, 0);
    const sideWainscot = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.32, roomD - 0.2), wainscotMat);
    sideWainscot.position.set(sx * (roomW * 0.5 - 0.10), 0.66, 0);
    const sideRail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, roomD - 0.18), trimMat);
    sideRail.position.set(sx * (roomW * 0.5 - 0.13), 1.34, 0);
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.24, roomH, 0.24), trimMat);
    pillar.position.set(sx * (roomW * 0.5 - 0.12), roomH * 0.5, -roomD * 0.5 + 0.12);
    group.add(sideWall, sideWainscot, sideRail, pillar);
  }

  // Baseboard & crown beam
  const baseboard = new THREE.Mesh(new THREE.BoxGeometry(roomW - 0.2, 0.34, 0.12), trimMat);
  baseboard.position.set(0, 0.17, -roomD * 0.5 + 0.11);
  const topBeam = new THREE.Mesh(new THREE.BoxGeometry(roomW, 0.28, 0.28), trimMat);
  topBeam.position.set(0, roomH - 0.14, -roomD * 0.5 + 0.14);
  group.add(baseboard, topBeam);

  // Built-in floating wall shelves with miniature pastel books & tiny potted plant
  const shelfGeo = new THREE.BoxGeometry(1.18, 0.075, 0.28);
  for (const [sx, sy] of [
    [-2.05, 2.72],
    [2.05, 2.48],
  ] as const) {
    const shelf = new THREE.Mesh(shelfGeo, trimMat);
    shelf.position.set(sx, sy, -roomD * 0.5 + 0.22);
    group.add(shelf);
    if (sx < 0) {
      const bCols = ['#f27ea0', '#58c998', '#ffd257', '#6cb4ff'];
      for (let b = 0; b < 4; b++) {
        const bMat = createCozyClayMaterial({ color: bCols[b] });
        const book = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.26 + (b % 2) * 0.06, 0.18), bMat);
        book.position.set(sx - 0.28 + b * 0.14, sy + 0.17, -roomD * 0.5 + 0.22);
        group.add(book);
      }
    } else {
      const pot = new THREE.Mesh(
        new THREE.CylinderGeometry(0.10, 0.075, 0.15, 10),
        createCozyClayMaterial({ color: '#d47450' }),
      );
      pot.position.set(sx + 0.12, sy + 0.11, -roomD * 0.5 + 0.22);
      const foliage = new THREE.Mesh(
        new THREE.SphereGeometry(0.16, 10, 8),
        createCozyPlushMaterial({ color: '#58b882' }),
      );
      foliage.position.set(sx + 0.12, sy + 0.28, -roomD * 0.5 + 0.22);
      group.add(pot, foliage);
    }
  }

  // Draped fabric curtains framing the window
  const curtainMat = createCozyPlushMaterial({
    color:
      id === 'home_starlight_observatory'
        ? '#7358a8'
        : id === 'home_berry_patisserie'
          ? '#f090aa'
          : id === 'home_matcha_veranda'
            ? '#88c499'
            : '#f2c4a2',
    roughness: 0.72,
  });
  const curtainRod = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 2.75, 10), trimMat);
  curtainRod.rotation.z = Math.PI / 2;
  curtainRod.position.set(0, 4.24, -roomD * 0.5 + 0.24);
  group.add(curtainRod);
  for (const cx of [-1.18, 1.18]) {
    const drape = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.24, 2.38, 12), curtainMat);
    drape.position.set(cx, 3.04, -roomD * 0.5 + 0.23);
    group.add(drape);
  }

  // Cozy oval rug flush on floor (y = 0.01) + braided border ring + layered accent runner rug
  const rug = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.75, 0.02, 28), rugMat);
  rug.scale.set(1.15, 1, 0.78);
  rug.position.set(0, 0.01, 0.35);
  const rugBorderMat = createCozyPlushMaterial({
    color: id === 'home_starlight_observatory' ? '#c8a6ff' : '#f7e5c6',
    roughness: 0.72,
  });
  const rugBorder = new THREE.Mesh(new THREE.TorusGeometry(1.76, 0.055, 10, 36), rugBorderMat);
  rugBorder.rotation.x = Math.PI / 2;
  rugBorder.scale.set(1.15, 0.78, 0.45);
  rugBorder.position.set(0, 0.014, 0.35);

  const layerRugMat = createCozyPlushMaterial({
    color:
      id === 'home_starlight_observatory'
        ? '#8b6ec9'
        : id === 'home_berry_patisserie'
          ? '#ffd1de'
          : id === 'home_matcha_veranda'
            ? '#cde8b5'
            : '#f7d69e',
    roughness: 0.78,
  });
  const accentRunner = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.76, 0.018, 22), layerRugMat);
  accentRunner.scale.set(1.22, 1, 0.72);
  accentRunner.position.set(0.38, 0.022, 0.62);
  accentRunner.rotation.y = -0.22;
  group.add(rug, rugBorder, accentRunner);

  // Hanging warm cozy pendant lantern from the ceiling center
  const lampCord = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.9, 6), trimMat);
  lampCord.position.set(0, roomH - 0.58, -0.35);
  const lampShade = new THREE.Mesh(
    new THREE.ConeGeometry(0.42, 0.28, 16, 1, true),
    createCozyClayMaterial({
      color: id === 'home_starlight_observatory' ? '#a482e0' : '#f2d49b',
      roughness: 0.4,
      side: THREE.DoubleSide,
    }),
  );
  lampShade.position.set(0, roomH - 1.08, -0.35);
  const lampBulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 10, 8),
    createCozyClayMaterial({
      color: '#fff5c2',
      emissive: '#ffd257',
      emissiveIntensity: 0.95,
    }),
  );
  lampBulb.position.set(0, roomH - 1.16, -0.35);
  group.add(lampCord, lampShade, lampBulb);

  // Remove solid window glass — look straight through into the 3D parallax exterior world!
  const windowFrameL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.18, 0.18), trimMat);
  windowFrameL.position.set(-1.01, 3.05, -roomD * 0.5 + 0.14);
  const windowFrameR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.18, 0.18), trimMat);
  windowFrameR.position.set(1.01, 3.05, -roomD * 0.5 + 0.14);
  const windowFrameT = new THREE.Mesh(new THREE.BoxGeometry(2.16, 0.14, 0.18), trimMat);
  windowFrameT.position.set(0, 4.10, -roomD * 0.5 + 0.14);
  const windowSill = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.14, 0.34), trimMat);
  windowSill.position.set(0, 1.98, -roomD * 0.5 + 0.20);
  // Potted mini succulent on the sunny window sill
  const sillPot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.085, 0.14, 10),
    createCozyClayMaterial({ color: '#d97a54' }),
  );
  sillPot.position.set(0.68, 2.12, -roomD * 0.5 + 0.22);
  const sillPlant = new THREE.Mesh(
    new THREE.SphereGeometry(0.13, 10, 8),
    createCozyPlushMaterial({ color: '#58c488' }),
  );
  sillPlant.position.set(0.68, 2.26, -roomD * 0.5 + 0.22);
  group.add(sillPot, sillPlant);
  const mullionV = new THREE.Mesh(new THREE.BoxGeometry(0.075, 2.02, 0.07), trimMat);
  mullionV.position.set(0, 3.05, -roomD * 0.5 + 0.16);
  const mullionH = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.075, 0.07), trimMat);
  mullionH.position.set(0, 3.05, -roomD * 0.5 + 0.16);
  group.add(windowFrameL, windowFrameR, windowFrameT, windowSill, mullionV, mullionH);

  // Theme-specific architectural details + animated idle node
  const animatedAccent = new THREE.Group();
  animatedAccent.name = 'room_animated_accent';
  group.add(animatedAccent);

  if (id === 'home_sunny_attic') {
    // Pitched attic rafters & collar beam
    const collarBeam = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.20, 0.22), trimMat);
    collarBeam.position.set(0, 4.72, -roomD * 0.5 + 0.24);
    group.add(collarBeam);
    for (const sx of [-1, 1] as const) {
      const rafter = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.3, 0.24), trimMat);
      rafter.position.set(sx * 1.48, 4.92, -roomD * 0.5 + 0.26);
      rafter.rotation.z = sx * 0.62;
      group.add(rafter);
    }
    const beamMat = new THREE.MeshBasicMaterial({
      color: '#ffeec2',
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    });
    for (const bx of [-0.45, 0.35]) {
      const beam = new THREE.Mesh(new THREE.ConeGeometry(0.65, 3.6, 12, 1, true), beamMat);
      beam.position.set(bx, 2.1, -1.3);
      beam.rotation.x = 0.42;
      animatedAccent.add(beam);
    }
  } else if (id === 'home_matcha_veranda') {
    // Shoji grid lattice across window + bamboo stalks
    for (const lx of [-0.46, 0.46]) {
      const barV = new THREE.Mesh(new THREE.BoxGeometry(0.045, 1.92, 0.045), trimMat);
      barV.position.set(lx, 3.05, -roomD * 0.5 + 0.205);
      group.add(barV);
    }
    for (const ly of [2.57, 3.53]) {
      const barH = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.045, 0.045), trimMat);
      barH.position.set(0, ly, -roomD * 0.5 + 0.205);
      group.add(barH);
    }
    for (const bx of [-0.55, 0.05, 0.55]) {
      const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 1.78, 10), accentMat);
      stalk.position.set(bx, 3.05, -roomD * 0.5 + 0.185);
      animatedAccent.add(stalk);
    }
  } else if (id === 'home_berry_patisserie') {
    // Scalloped berry-and-cream patisserie awning above window
    const awningRod = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.38, 12), trimMat);
    awningRod.rotation.z = Math.PI / 2;
    awningRod.position.set(0, 4.38, -roomD * 0.5 + 0.18);
    group.add(awningRod);
    for (let i = 0; i < 6; i++) {
      const stripeMat = createCozyClayMaterial({
        color: i % 2 === 0 ? '#e35d7e' : '#f7ebe0',
      });
      const x = -0.9 + i * 0.36;
      const awningSlope = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.24, 0.44), stripeMat);
      awningSlope.position.set(x, 4.24, -roomD * 0.5 + 0.28);
      awningSlope.rotation.x = 0.42;
      const scallop = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.12, 14), stripeMat);
      scallop.rotation.x = Math.PI / 2;
      scallop.position.set(x, 4.08, -roomD * 0.5 + 0.46);
      animatedAccent.add(awningSlope, scallop);
    }
  } else if (id === 'home_starlight_observatory') {
    const moonMat = createCozyClayMaterial({
      color: '#ffe585',
      emissive: '#ffd24a',
      emissiveIntensity: 0.85,
      roughness: 0.28,
    });
    const moonShape = new THREE.Shape();
    moonShape.moveTo(0.04, 0.22);
    moonShape.bezierCurveTo(-0.18, 0.20, -0.24, -0.14, 0.06, -0.22);
    moonShape.bezierCurveTo(-0.08, -0.10, -0.06, 0.10, 0.04, 0.22);
    const crescentMoon = new THREE.Mesh(new THREE.ShapeGeometry(moonShape, 14), moonMat);
    crescentMoon.position.set(0.46, 3.56, -roomD * 0.5 - 0.12);
    animatedAccent.add(crescentMoon);

    const constellCoords: Array<[number, number, number]> = [
      [-0.58, 2.66, 0.042],
      [-0.28, 2.44, 0.036],
      [0.32, 3.68, 0.044],
      [0.62, 3.44, 0.048],
      [0.44, 3.18, 0.036],
      [0.54, 2.58, 0.042],
    ];
    for (const [sx, sy, sr] of constellCoords) {
      const cStar = new THREE.Mesh(new THREE.OctahedronGeometry(sr, 0), moonMat);
      cStar.position.set(sx, sy, -roomD * 0.5 + 0.195);
      animatedAccent.add(cStar);
    }

    // Warm hanging fairy-light string across the top beam
    const fairyCordMat = createCozyWoodMaterial({ color: '#4a366b', roughness: 0.6 });
    const fairyBulbMat = createCozyClayMaterial({
      color: '#ffeb9e',
      emissive: '#ffd24d',
      emissiveIntensity: 0.92,
      roughness: 0.22,
    });
    const bulbCount = 9;
    const bulbPositions: THREE.Vector3[] = [];
    for (let i = 0; i < bulbCount; i++) {
      const u = i / (bulbCount - 1);
      const bx = -2.2 + u * 4.4;
      const sag = Math.sin(u * Math.PI) * 0.42;
      const by = 5.22 - sag;
      const bz = -roomD * 0.5 + 0.28;
      bulbPositions.push(new THREE.Vector3(bx, by, bz));
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.058, 10, 8), fairyBulbMat);
      bulb.position.set(bx, by - 0.05, bz);
      animatedAccent.add(bulb);
    }
    for (let i = 0; i < bulbPositions.length - 1; i++) {
      const p0 = bulbPositions[i];
      const p1 = bulbPositions[i + 1];
      const dist = p0.distanceTo(p1);
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, dist, 6), fairyCordMat);
      cord.position.copy(p0).add(p1).multiplyScalar(0.5);
      cord.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        p1.clone().sub(p0).normalize(),
      );
      group.add(cord);
    }
  }

  const idleClip = new THREE.AnimationClip('idle', 3.4, [
    new THREE.VectorKeyframeTrack(
      `${animatedAccent.name}.scale`,
      [0, 1.7, 3.4],
      [1, 1, 1, 1.03, 1.04, 1.03, 1, 1, 1],
    ),
    makeQuatTrack(animatedAccent.name, [0, 1.7, 3.4], [
      [0, 0, 0],
      [0, 0.015, 0.012],
      [0, 0, 0],
    ]),
  ]);

  return { group, clips: [idleClip], tintableMaterials: tintable };
}

function buildGachaMachine(): ProceduralPropBuildResult {
  const group = new THREE.Group();
  group.name = 'gacha_machine_procedural';

  const woodMat = createCozyWoodMaterial({ color: '#c4834b' });
  const darkWoodMat = createCozyWoodMaterial({ color: '#6b3e21' });
  const blushMat = createCozyClayMaterial({ color: '#f2b8c6', roughness: 0.44 });
  const creamMat = createCozyClayMaterial({ color: '#f2e5d2', roughness: 0.48 });
  const goldMat = createCozyMetalMaterial({ color: '#e6b84c' });
  const glassMat = createCozyGlassMaterial({ opacity: 0.34 });

  const machinePivot = new THREE.Group();
  machinePivot.name = 'machine_pivot';
  group.add(machinePivot);

  // Pedestal base & wooden body cabinet
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.84, 0.20, 24), darkWoodMat);
  plinth.position.y = 0.10;
  const cabinet = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.72, 1.08, 22), blushMat);
  cabinet.position.y = 0.74;
  const waistRing = new THREE.Mesh(new THREE.TorusGeometry(0.65, 0.045, 10, 26), goldMat);
  waistRing.rotation.x = Math.PI / 2;
  waistRing.position.y = 1.28;
  addWarmUmberOutline(cabinet, 1.025);
  machinePivot.add(plinth, cabinet, waistRing);

  // Glass dome
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.62, 24, 18), glassMat);
  dome.position.y = 1.76;
  machinePivot.add(dome);

  // Cat-ear crown cap on top of dome
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 0.16, 18), woodMat);
  cap.position.y = 2.34;
  for (const sx of [-0.22, 0.22]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.22, 10), woodMat);
    ear.position.set(sx, 2.48, 0);
    ear.rotation.z = sx < 0 ? 0.25 : -0.25;
    machinePivot.add(ear);
  }
  const crownGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), goldMat);
  crownGem.position.set(0, 2.46, 0.18);
  machinePivot.add(cap, crownGem);

  // Capsules inside the glass dome
  const domeCapsules = new THREE.Group();
  domeCapsules.name = 'machine_dome_capsules';
  domeCapsules.position.y = 1.70;
  const capsuleColors = ['#f5b82e', '#1cb88a', '#e6456b', '#2d7be8', '#8a44e8'];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const r = i % 2 === 0 ? 0.30 : 0.16;
    const y = -0.18 + (i % 3) * 0.18;
    const capMat = createCozyClayMaterial({ color: capsuleColors[i % capsuleColors.length], roughness: 0.25 });
    const miniCap = new THREE.Mesh(new THREE.SphereGeometry(0.125, 12, 10), capMat);
    miniCap.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
    domeCapsules.add(miniCap);
  }
  machinePivot.add(domeCapsules);

  // Crank assembly (front-right)
  const crankPivot = new THREE.Group();
  crankPivot.name = 'machine_crank';
  crankPivot.position.set(0, 0.90, 0.68);
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.05, 16), goldMat);
  plate.rotation.x = Math.PI / 2;
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.055, 0.055), darkWoodMat);
  bar.position.set(0.12, 0, 0.04);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 10), goldMat);
  knob.position.set(0.24, 0, 0.05);
  crankPivot.add(plate, bar, knob);
  machinePivot.add(crankPivot);

  // Dispenser chute & hinged flap (lower front)
  const chuteFrame = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.30, 0.16), darkWoodMat);
  chuteFrame.position.set(0, 0.42, 0.66);
  const chuteFlap = new THREE.Group();
  chuteFlap.name = 'machine_chute_flap';
  chuteFlap.position.set(0, 0.52, 0.74);
  const flapDoor = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 0.03), creamMat);
  flapDoor.position.set(0, -0.11, 0);
  chuteFlap.add(flapDoor);
  machinePivot.add(chuteFrame, chuteFlap);

  // Animation clips: idle, crank, dispense
  const idle = new THREE.AnimationClip('idle', 2.4, [
    new THREE.VectorKeyframeTrack(
      `${domeCapsules.name}.position`,
      [0, 1.2, 2.4],
      [0, 1.70, 0, 0, 1.73, 0, 0, 1.70, 0],
    ),
    makeQuatTrack(domeCapsules.name, [0, 1.2, 2.4], [
      [0, 0, 0],
      [0, 0.06, 0],
      [0, 0, 0],
    ]),
  ]);

  const crank = new THREE.AnimationClip('crank', 0.8, [
    makeQuatTrack(crankPivot.name, [0, 0.2, 0.4, 0.6, 0.8], [
      [0, 0, 0],
      [0, 0, -Math.PI * 0.5],
      [0, 0, -Math.PI],
      [0, 0, -Math.PI * 1.5],
      [0, 0, -Math.PI * 2],
    ]),
    new THREE.VectorKeyframeTrack(
      `${machinePivot.name}.scale`,
      [0, 0.2, 0.45, 0.8],
      [1, 1, 1, 1.03, 0.96, 1.03, 0.98, 1.02, 0.98, 1, 1, 1],
    ),
    makeQuatTrack(domeCapsules.name, [0, 0.2, 0.4, 0.6, 0.8], [
      [0, 0, 0],
      [0.08, 0.35, 0.06],
      [-0.08, 0.70, -0.06],
      [0.06, 1.05, 0.04],
      [0, 1.20, 0],
    ]),
  ]);

  const dispense = new THREE.AnimationClip('dispense', 0.9, [
    makeQuatTrack(chuteFlap.name, [0, 0.25, 0.6, 0.9], [
      [0, 0, 0],
      [-0.95, 0, 0],
      [-0.55, 0, 0],
      [0, 0, 0],
    ]),
    new THREE.VectorKeyframeTrack(
      `${machinePivot.name}.position`,
      [0, 0.18, 0.45, 0.9],
      [0, 0, 0, 0, 0.06, 0, 0, -0.01, 0, 0, 0, 0],
    ),
  ]);

  return {
    group,
    clips: [idle, crank, dispense],
    tintableMaterials: [blushMat, woodMat],
  };
}

function buildGachaCapsule(): ProceduralPropBuildResult {
  const group = new THREE.Group();
  group.name = 'gacha_capsule_procedural';

  const rootPivot = new THREE.Group();
  rootPivot.name = 'capsule_pivot';
  group.add(rootPivot);

  const topMat = createCozyClayMaterial({ color: '#f28fa8', roughness: 0.24 });
  const botMat = createCozyClayMaterial({ color: '#f5ead6', roughness: 0.36 });
  const goldMat = createCozyMetalMaterial({ color: '#e6b84c' });
  const glowMat = createCozyClayMaterial({
    color: '#ffe89e',
    emissive: '#ffca45',
    emissiveIntensity: 0.75,
    roughness: 0.2,
  });

  const bottomHalf = new THREE.Group();
  bottomHalf.name = 'capsule_bottom';
  bottomHalf.position.y = 0.325;
  const botSphere = new THREE.Mesh(
    new THREE.SphereGeometry(0.32, 22, 14, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5),
    botMat,
  );
  const seam = new THREE.Mesh(new THREE.TorusGeometry(0.322, 0.022, 8, 24), goldMat);
  seam.rotation.x = Math.PI / 2;
  bottomHalf.add(botSphere, seam);

  const topHalf = new THREE.Group();
  topHalf.name = 'capsule_top';
  topHalf.position.y = 0.325;
  const topSphere = new THREE.Mesh(
    new THREE.SphereGeometry(0.32, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.5),
    topMat,
  );
  // Paw medallion on front
  const medallion = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 10), goldMat);
  medallion.position.set(0, 0.12, 0.30);
  medallion.scale.set(1, 0.9, 0.4);
  addWarmUmberOutline(topSphere, 1.04);
  topHalf.add(topSphere, medallion);

  const glowCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), glowMat);
  glowCore.name = 'capsule_glow_core';
  glowCore.position.y = 0.34;
  glowCore.scale.setScalar(0.01);

  rootPivot.add(bottomHalf, topHalf, glowCore);

  const drop = new THREE.AnimationClip('drop', 0.75, [
    new THREE.VectorKeyframeTrack(
      `${rootPivot.name}.position`,
      [0, 0.35, 0.52, 0.65, 0.75],
      [0, 0, 0, 0, 0, 0, 0, 0.22, 0, 0, 0, 0, 0, 0, 0],
    ),
    new THREE.VectorKeyframeTrack(
      `${rootPivot.name}.scale`,
      [0, 0.35, 0.44, 0.58, 0.75],
      [0.92, 1.08, 0.92, 1.18, 0.78, 1.18, 0.95, 1.06, 0.95, 1, 1, 1, 1, 1, 1],
    ),
  ]);

  const wobble = new THREE.AnimationClip('wobble', 0.9, [
    makeQuatTrack(rootPivot.name, [0, 0.225, 0.45, 0.675, 0.9], [
      [0, 0, 0],
      [0, 0, 0.24],
      [0, 0, -0.24],
      [0, 0, 0.12],
      [0, 0, 0],
    ]),
  ]);

  const open = new THREE.AnimationClip('open', 0.85, [
    new THREE.VectorKeyframeTrack(
      `${topHalf.name}.position`,
      [0, 0.35, 0.85],
      [0, 0.325, 0, 0, 0.72, -0.18, 0, 0.78, -0.24],
    ),
    makeQuatTrack(topHalf.name, [0, 0.35, 0.85], [
      [0, 0, 0],
      [-0.68, 0, 0],
      [-0.84, 0, 0],
    ]),
    new THREE.VectorKeyframeTrack(
      `${bottomHalf.name}.position`,
      [0, 0.35, 0.85],
      [0, 0.325, 0, 0, 0.26, 0.04, 0, 0.26, 0.05],
    ),
    new THREE.VectorKeyframeTrack(
      `${glowCore.name}.scale`,
      [0, 0.25, 0.55, 0.85],
      [0.01, 0.01, 0.01, 1.35, 1.35, 1.35, 1.15, 1.15, 1.15, 1.0, 1.0, 1.0],
    ),
  ]);

  return {
    group,
    clips: [drop, wobble, open],
    tintableMaterials: [topMat, glowMat],
  };
}

export function buildProceduralProp(id: string): ProceduralPropBuildResult {
  if (id === 'gacha_machine') {
    return buildGachaMachine();
  }
  if (id === 'gacha_capsule') {
    return buildGachaCapsule();
  }
  if (id.startsWith('home_')) {
    return buildHomeRoom(id);
  }
  return buildFurnitureOrScratcherOrToy(id);
}

export interface CatHomeExteriorShellBuild {
  group: THREE.Group;
  frontWallPivot: THREE.Group;
  leftWallPivot: THREE.Group;
  rightWallPivot: THREE.Group;
  backWallGroup: THREE.Group;
  roofPivot: THREE.Group;
  porchGroup: THREE.Group;
  materials: THREE.MeshStandardMaterial[];
  dispose: () => void;
}

/**
 * Builds the solid 3D exterior house shell surrounding the Cat Home (`roomW=6.8, roomH=6.0, roomD=5.6`)
 * with front arched door, porch steps, shuttered paned windows, flowerbeds, lantern posts,
 * white picket fence, and a pitched shingled roof + brick chimney.
 * Driven by `CatHomeScene3D` `exteriorOpacity` & inward wall-reveal as `cameraZoom` changes.
 */
export function buildCatHomeExteriorShell(roomId: string): CatHomeExteriorShellBuild {
  const group = new THREE.Group();
  group.name = 'cat_home_exterior_shell';

  const materials: THREE.MeshStandardMaterial[] = [];
  const textures: THREE.Texture[] = [];
  const geometries: THREE.BufferGeometry[] = [];

  const trackMat = <T extends THREE.MeshStandardMaterial>(mat: T): T => {
    materials.push(mat);
    return mat;
  };
  const trackGeo = <T extends THREE.BufferGeometry>(geo: T): T => {
    geometries.push(geo);
    return geo;
  };

  let sidingHex = '#f5e1c3';
  let trimHex = '#8c5230';
  let shingleHex = '#c86048';
  let shingleShadowHex = '#7c3425';
  let shutterHex = '#599b7c';

  if (roomId === 'home_matcha_veranda') {
    sidingHex = '#ebe6cb';
    trimHex = '#6c4d30';
    shingleHex = '#4e8a64';
    shingleShadowHex = '#2e573e';
    shutterHex = '#b8824c';
  } else if (roomId === 'home_berry_patisserie') {
    sidingHex = '#f7d0dc';
    trimHex = '#9c435c';
    shingleHex = '#d65678';
    shingleShadowHex = '#8c2d48';
    shutterHex = '#f2dec2';
  } else if (roomId === 'home_starlight_observatory') {
    sidingHex = '#43386b';
    trimHex = '#876cc2';
    shingleHex = '#2f2454';
    shingleShadowHex = '#1a1333';
    shutterHex = '#ffd26b';
  }

  const shingleSet = createRoofShingleTextures(shingleHex, shingleShadowHex, 3, 2);
  textures.push(shingleSet.map, shingleSet.bumpMap, shingleSet.roughnessMap);

  const sidingMat = trackMat(createCozyClayMaterial({ color: sidingHex, roughness: 0.72 }));
  const extTrimMat = trackMat(createCozyWoodMaterial({ color: trimHex, roughness: 0.48 }));
  const roofMat = trackMat(createCozyClayMaterial({ color: '#ffffff', roughness: 0.62 }));
  roofMat.map = shingleSet.map;
  roofMat.bumpMap = shingleSet.bumpMap;
  roofMat.bumpScale = 0.03;
  roofMat.roughnessMap = shingleSet.roughnessMap;

  const shutterMat = trackMat(createCozyWoodMaterial({ color: shutterHex, roughness: 0.52 }));
  const doorMat = trackMat(createCozyWoodMaterial({ color: '#b5673b', roughness: 0.45 }));
  const stoneMat = trackMat(createCozyClayMaterial({ color: '#b8a99a', roughness: 0.82 }));
  const brickMat = trackMat(createCozyClayMaterial({ color: '#b85a46', roughness: 0.78 }));
  const windowGlowMat = trackMat(
    createCozyClayMaterial({
      color: '#fff2be',
      emissive: '#ffd573',
      emissiveIntensity: 0.55,
      roughness: 0.25,
    }),
  );
  const foliageMat = trackMat(createCozyPlushMaterial({ color: '#56b376', roughness: 0.68 }));
  const flowerPinkMat = trackMat(createCozyClayMaterial({ color: '#f27298', roughness: 0.5 }));
  const flowerGoldMat = trackMat(createCozyClayMaterial({ color: '#ffd159', roughness: 0.5 }));
  const fenceMat = trackMat(createCozyWoodMaterial({ color: '#f2e8da', roughness: 0.55 }));
  const lanternGlowMat = trackMat(
    createCozyClayMaterial({
      color: '#fff6cc',
      emissive: '#ffc94d',
      emissiveIntensity: 0.9,
    }),
  );

  const roomW = 6.95;
  const roomH = 5.95;
  const roomD = 5.75;
  const frontZ = roomD * 0.5 + 0.04;
  const backZ = -roomD * 0.5 - 0.16;

  // 1. Front Wall Pivot (hinged at bottom front edge so it can swing/retract inward cleanly)
  const frontWallPivot = new THREE.Group();
  frontWallPivot.name = 'exterior_front_wall_pivot';
  frontWallPivot.position.set(0, 0, frontZ);

  const frontWallMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(roomW + 0.16, roomH, 0.24)),
    sidingMat,
  );
  frontWallMesh.position.set(0, roomH * 0.5, 0);
  frontWallMesh.castShadow = true;
  frontWallMesh.receiveShadow = true;
  frontWallPivot.add(frontWallMesh);

  // Front stone foundation band
  const frontFoundation = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(roomW + 0.22, 0.44, 0.30)),
    stoneMat,
  );
  frontFoundation.position.set(0, 0.22, 0);
  frontWallPivot.add(frontFoundation);

  // Cozy front arched wooden door (left-center)
  const doorFrame = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.36, 2.52, 0.14)),
    extTrimMat,
  );
  doorFrame.position.set(-1.35, 1.26, 0.12);
  const doorPanel = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.12, 2.34, 0.12)),
    doorMat,
  );
  doorPanel.position.set(-1.35, 1.20, 0.15);
  const doorWindow = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(0.24, 16)),
    windowGlowMat,
  );
  doorWindow.position.set(-1.35, 1.82, 0.22);
  const doorKnob = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.06, 10, 8)),
    lanternGlowMat,
  );
  doorKnob.position.set(-0.92, 1.15, 0.24);
  frontWallPivot.add(doorFrame, doorPanel, doorWindow, doorKnob);

  // Front right paned window + exterior wooden shutters + window flowerbox
  const fwFrame = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.66, 1.56, 0.14)),
    extTrimMat,
  );
  fwFrame.position.set(1.42, 2.45, 0.12);
  const fwGlass = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(1.44, 1.34)),
    windowGlowMat,
  );
  fwGlass.position.set(1.42, 2.45, 0.20);
  const fwMulV = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.08, 1.38, 0.06)),
    extTrimMat,
  );
  fwMulV.position.set(1.42, 2.45, 0.21);
  const fwMulH = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.46, 0.08, 0.06)),
    extTrimMat,
  );
  fwMulH.position.set(1.42, 2.45, 0.21);
  frontWallPivot.add(fwFrame, fwGlass, fwMulV, fwMulH);

  for (const sx of [1.42 - 1.02, 1.42 + 1.02]) {
    const extShutter = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.38, 1.54, 0.08)),
      shutterMat,
    );
    extShutter.position.set(sx, 2.45, 0.14);
    frontWallPivot.add(extShutter);
  }

  // Front timber corner posts
  for (const cx of [-roomW * 0.5, roomW * 0.5]) {
    const post = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.28, roomH, 0.30)),
      extTrimMat,
    );
    post.position.set(cx, roomH * 0.5, 0);
    frontWallPivot.add(post);
  }

  // 2. Left & Right Exterior Cladding Walls (hinged at base edges)
  const leftWallPivot = new THREE.Group();
  leftWallPivot.name = 'exterior_left_wall_pivot';
  leftWallPivot.position.set(-roomW * 0.5 - 0.04, 0, 0);
  const leftWallMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.18, roomH, roomD + 0.12)),
    sidingMat,
  );
  leftWallMesh.position.set(0, roomH * 0.5, 0);
  leftWallMesh.castShadow = true;
  leftWallPivot.add(leftWallMesh);

  // Side window with shutters on left wall
  const lwFrame = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.12, 1.42, 1.42)),
    extTrimMat,
  );
  lwFrame.position.set(-0.08, 2.65, 0);
  const lwGlass = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(1.22, 1.22)),
    windowGlowMat,
  );
  lwGlass.rotation.y = -Math.PI / 2;
  lwGlass.position.set(-0.15, 2.65, 0);
  leftWallPivot.add(lwFrame, lwGlass);
  for (const sz of [-0.92, 0.92]) {
    const sShutter = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.08, 1.40, 0.36)),
      shutterMat,
    );
    sShutter.position.set(-0.12, 2.65, sz);
    leftWallPivot.add(sShutter);
  }

  const rightWallPivot = new THREE.Group();
  rightWallPivot.name = 'exterior_right_wall_pivot';
  rightWallPivot.position.set(roomW * 0.5 + 0.04, 0, 0);
  const rightWallMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.18, roomH, roomD + 0.12)),
    sidingMat,
  );
  rightWallMesh.position.set(0, roomH * 0.5, 0);
  rightWallMesh.castShadow = true;
  rightWallPivot.add(rightWallMesh);

  const rwFrame = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.12, 1.42, 1.42)),
    extTrimMat,
  );
  rwFrame.position.set(0.08, 2.65, 0);
  const rwGlass = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(1.22, 1.22)),
    windowGlowMat,
  );
  rwGlass.rotation.y = Math.PI / 2;
  rwGlass.position.set(0.15, 2.65, 0);
  rightWallPivot.add(rwFrame, rwGlass);
  for (const sz of [-0.92, 0.92]) {
    const sShutter = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.08, 1.40, 0.36)),
      shutterMat,
    );
    sShutter.position.set(0.12, 2.65, sz);
    rightWallPivot.add(sShutter);
  }

  // 3. Rear Exterior Cladding (closes the recessed interior window tunnel cleanly from outside)
  const backWallGroup = new THREE.Group();
  backWallGroup.name = 'exterior_back_wall';
  const backWallMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(roomW + 0.18, roomH, 0.22)),
    sidingMat,
  );
  backWallMesh.position.set(0, roomH * 0.5, backZ);
  backWallMesh.castShadow = true;
  const backBase = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(roomW + 0.22, 0.44, 0.26)),
    stoneMat,
  );
  backBase.position.set(0, 0.22, backZ);
  backWallGroup.add(backWallMesh, backBase);

  // 4. Pitched Shingled Gable Roof + Chimney
  const roofPivot = new THREE.Group();
  roofPivot.name = 'exterior_roof_pivot';
  roofPivot.position.set(0, roomH - 0.05, 0);

  const roofSlopeW = 4.65;
  const roofDepth = roomD + 1.15;
  const pitchAngle = 0.54;
  for (const side of [-1, 1] as const) {
    const slope = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(roofSlopeW, 0.22, roofDepth)),
      roofMat,
    );
    slope.position.set(side * 1.98, 1.15, 0);
    slope.rotation.z = -side * pitchAngle;
    slope.castShadow = true;
    slope.receiveShadow = true;
    roofPivot.add(slope);
  }

  // Ridge beam capping peak
  const ridge = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.32, 0.28, roofDepth + 0.16)),
    extTrimMat,
  );
  ridge.position.set(0, 2.34, 0);
  roofPivot.add(ridge);

  // Front & back gable triangles (extruded/cylinder 3-sided prism)
  const gableGeo = trackGeo(new THREE.CylinderGeometry(2.26, 2.26, 0.24, 3));
  for (const gz of [roomD * 0.5, -roomD * 0.5]) {
    const gable = new THREE.Mesh(gableGeo, sidingMat);
    gable.rotation.x = Math.PI / 2;
    gable.rotation.z = Math.PI / 6;
    gable.scale.set(1.62, 1, 0.96);
    gable.position.set(0, 0.72, gz);
    roofPivot.add(gable);
  }

  // Cute round attic gable window on front triangle
  const gableWinFrame = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.42, 0.07, 10, 20)),
    extTrimMat,
  );
  gableWinFrame.position.set(0, 1.05, roomD * 0.5 + 0.14);
  const gableWinPane = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(0.38, 18)),
    windowGlowMat,
  );
  gableWinPane.position.set(0, 1.05, roomD * 0.5 + 0.12);
  roofPivot.add(gableWinFrame, gableWinPane);

  // Brick chimney on right roof slope
  const chimney = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.84, 1.85, 0.84)),
    brickMat,
  );
  chimney.position.set(2.15, 1.85, -1.15);
  chimney.castShadow = true;
  const chimneyCap = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.02, 0.16, 1.02)),
    stoneMat,
  );
  chimneyCap.position.set(2.15, 2.82, -1.15);
  roofPivot.add(chimney, chimneyCap);

  // 5. Porch Steps, Flowerbeds, Lantern Posts & Picket Fence
  const porchGroup = new THREE.Group();
  porchGroup.name = 'exterior_porch_garden';

  // Porch landing + 2 front steps in front of the door
  const porchDeck = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(2.45, 0.24, 1.05)),
    extTrimMat,
  );
  porchDeck.position.set(-1.35, -0.02, frontZ + 0.52);
  porchDeck.receiveShadow = true;
  const step1 = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.85, 0.16, 0.48)),
    stoneMat,
  );
  step1.position.set(-1.35, -0.18, frontZ + 1.15);
  const step2 = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.85, 0.14, 0.46)),
    stoneMat,
  );
  step2.position.set(-1.35, -0.30, frontZ + 1.56);
  porchGroup.add(porchDeck, step1, step2);

  // Cozy flowerbeds under front window & left side
  const planterBox = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(2.45, 0.36, 0.72)),
    extTrimMat,
  );
  planterBox.position.set(1.52, -0.06, frontZ + 0.46);
  porchGroup.add(planterBox);

  for (let i = 0; i < 6; i++) {
    const fx = 0.52 + i * 0.40;
    const fz = frontZ + 0.46 + (i % 2 === 0 ? 0.08 : -0.08);
    const bush = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.22, 8, 8)),
      foliageMat,
    );
    bush.position.set(fx, 0.18, fz);
    const blossom = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.085, 8, 6)),
      i % 2 === 0 ? flowerPinkMat : flowerGoldMat,
    );
    blossom.position.set(fx, 0.36, fz);
    porchGroup.add(bush, blossom);
  }

  // Twin lantern posts flanking the porch entrance
  for (const lx of [-2.42, -0.22]) {
    const lPost = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.06, 0.075, 1.55, 8)),
      extTrimMat,
    );
    lPost.position.set(lx, 0.72, frontZ + 0.88);
    const lLamp = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.24, 0.28, 0.24)),
      lanternGlowMat,
    );
    lLamp.position.set(lx, 1.58, frontZ + 0.88);
    const lCap = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(0.24, 0.18, 4)),
      extTrimMat,
    );
    lCap.rotation.y = Math.PI / 4;
    lCap.position.set(lx, 1.80, frontZ + 0.88);
    porchGroup.add(lPost, lLamp, lCap);
  }

  // Front white picket fence segments along patio sides
  const picketGeo = trackGeo(new THREE.BoxGeometry(0.12, 0.62, 0.06));
  for (const railX of [-3.4, -2.95, 2.85, 3.3]) {
    const picket = new THREE.Mesh(picketGeo, fenceMat);
    picket.position.set(railX, 0.02, frontZ + 0.96);
    porchGroup.add(picket);
  }

  group.add(
    frontWallPivot,
    leftWallPivot,
    rightWallPivot,
    backWallGroup,
    roofPivot,
    porchGroup,
  );

  return {
    group,
    frontWallPivot,
    leftWallPivot,
    rightWallPivot,
    backWallGroup,
    roofPivot,
    porchGroup,
    materials,
    dispose: () => {
      group.removeFromParent();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of textures) t.dispose();
    },
  };
}
