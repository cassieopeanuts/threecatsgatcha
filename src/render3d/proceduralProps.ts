import * as THREE from 'three';
import {
  addWarmUmberOutline,
  createCozyClayMaterial,
  createCozyGlassMaterial,
  createCozyMetalMaterial,
  createCozyPlushMaterial,
  createCozyWoodMaterial,
} from './cozyMaterials.ts';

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

  const floorMat = createCozyWoodMaterial({ color: floorColor, roughness: 0.52 });
  const wallMat = createCozyClayMaterial({ color: wallColor, roughness: 0.72 });
  const trimMat = createCozyWoodMaterial({ color: trimColor, roughness: 0.44 });
  const rugMat = createCozyPlushMaterial({ color: rugColor, roughness: 0.78 });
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

  // Back wall & subtle side framing walls
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(roomW, roomH, 0.18), wallMat);
  backWall.position.set(0, roomH * 0.5, -roomD * 0.5);
  group.add(backWall);

  for (const sx of [-1, 1] as const) {
    const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.18, roomH, roomD), wallMat);
    sideWall.position.set(sx * (roomW * 0.5), roomH * 0.5, 0);
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.24, roomH, 0.24), trimMat);
    pillar.position.set(sx * (roomW * 0.5 - 0.12), roomH * 0.5, -roomD * 0.5 + 0.12);
    group.add(sideWall, pillar);
  }

  // Baseboard & crown beam
  const baseboard = new THREE.Mesh(new THREE.BoxGeometry(roomW - 0.2, 0.34, 0.12), trimMat);
  baseboard.position.set(0, 0.17, -roomD * 0.5 + 0.11);
  const topBeam = new THREE.Mesh(new THREE.BoxGeometry(roomW, 0.28, 0.28), trimMat);
  topBeam.position.set(0, roomH - 0.14, -roomD * 0.5 + 0.14);
  group.add(baseboard, topBeam);

  // Cozy oval rug flush on floor (y = 0.01) + braided border ring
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
  group.add(rug, rugBorder);

  // Window frame, warm sill, glass, and crisp wooden mullions on back wall
  const windowFrame = new THREE.Mesh(new THREE.BoxGeometry(2.1, 2.2, 0.14), trimMat);
  windowFrame.position.set(0, 3.05, -roomD * 0.5 + 0.10);
  const windowSill = new THREE.Mesh(new THREE.BoxGeometry(2.36, 0.12, 0.26), trimMat);
  windowSill.position.set(0, 1.95, -roomD * 0.5 + 0.16);
  const windowGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(1.82, 1.92),
    createCozyClayMaterial({
      color: id === 'home_starlight_observatory' ? '#1c183b' : '#d6f0ff',
      emissive: id === 'home_starlight_observatory' ? '#362e75' : '#ffeec4',
      emissiveIntensity: 0.45,
      roughness: 0.2,
    }),
  );
  windowGlass.position.set(0, 3.05, -roomD * 0.5 + 0.18);
  const mullionV = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.94, 0.06), trimMat);
  mullionV.position.set(0, 3.05, -roomD * 0.5 + 0.21);
  const mullionH = new THREE.Mesh(new THREE.BoxGeometry(1.84, 0.08, 0.06), trimMat);
  mullionH.position.set(0, 3.05, -roomD * 0.5 + 0.21);
  group.add(windowFrame, windowSill, windowGlass, mullionV, mullionH);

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
    crescentMoon.position.set(-0.46, 3.52, -roomD * 0.5 + 0.195);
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
