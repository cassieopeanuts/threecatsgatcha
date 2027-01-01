import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import type { BoardGrid, CellHazard, TileKind, TileSpecial } from '../../src/core/types.ts';
import { CAT_CATALOG } from '../../src/gacha/catalog.ts';
import {
  buildHazardCellGroup,
  buildSpecialOverlayGroup,
  getDistinctTileCatIdsFromGrid,
  getHazardSignature,
  resolveTileCatId,
} from '../../src/render3d/BoardScene3D.ts';
import {
  buildPawCoatDescriptor,
  createPawCoatTextureBank,
  deltaE76,
  getPrimaryCatIdForElement,
  PAW_COAT_TEXTURE_SIZE,
  rgbToLab,
  type PawCoatTextureBank,
} from '../../src/render3d/pawCoatTextures.ts';
import { createPawGeometries, disposePawGeometries } from '../../src/render3d/pawGeometry.ts';
import {
  createCatPawMaterialBank,
  PAW_VISUAL_SPECS,
  type CatPawMaterialBank,
} from '../../src/render3d/pawMaterials.ts';

const TILE_KINDS: readonly TileKind[] = ['sun', 'mint', 'berry', 'sky', 'plum'];
const SOCKET_RGB: [number, number, number] = [58, 43, 37];

describe('Per-Cat Paw Coat Textures & Materials (R1.1)', () => {
  const banksToDispose: PawCoatTextureBank[] = [];
  const matBanksToDispose: CatPawMaterialBank[] = [];

  afterEach(() => {
    while (banksToDispose.length > 0) {
      banksToDispose.pop()?.dispose();
    }
    while (matBanksToDispose.length > 0) {
      matBanksToDispose.pop()?.dispose();
    }
  });

  it('maps all 27 CAT_CATALOG entries to distinct 256x256 coat descriptors and builds safely in Node', () => {
    expect(PAW_COAT_TEXTURE_SIZE).toBe(256);
    expect(CAT_CATALOG).toHaveLength(27);

    const bank = createPawCoatTextureBank();
    banksToDispose.push(bank);
    expect(bank.isReady()).toBe(true);

    const allDescriptors = bank.getAllDescriptors();
    expect(allDescriptors).toHaveLength(27);

    const uniqueKeys = new Set<string>();
    const uniqueVisualSignatures = new Set<string>();

    for (const cat of CAT_CATALOG) {
      const desc = bank.getDescriptor(cat.id, cat.element);
      expect(desc.catId).toBe(cat.id);
      expect(desc.element).toBe(cat.element);
      expect(desc.coatPrimary).toMatch(/^#[0-9a-f]{6}$/i);
      expect(desc.coatSecondary).toMatch(/^#[0-9a-f]{6}$/i);
      expect(desc.accentColor).toMatch(/^#[0-9a-f]{6}$/i);
      expect(desc.frontSwatchRgb).toHaveLength(3);
      expect(desc.backSwatchRgb).toHaveLength(3);

      const pair = bank.getCatTextures(cat.id, cat.element);
      expect(pair.front).toBeInstanceOf(THREE.Texture);
      expect(pair.back).toBeInstanceOf(THREE.Texture);

      uniqueKeys.add(desc.catId);
      uniqueVisualSignatures.add(
        `${desc.pattern}|${desc.coatPrimary}|${desc.coatSecondary}|${desc.accentColor}`,
      );
    }

    expect(uniqueKeys.size).toBe(27);
    expect(uniqueVisualSignatures.size).toBe(27);

    // Fallback when catId is omitted resolves to primary element cat
    for (const kind of TILE_KINDS) {
      const fallback = bank.getDescriptor(undefined, kind);
      expect(fallback.catId).toBe(getPrimaryCatIdForElement(kind));
      expect(fallback.element).toBe(kind);
    }

    bank.dispose();
    expect(bank.isReady()).toBe(false);
  });

  it('maintains high CIE L*a*b* deltaE76 separation across all 5 TileKinds for front & back swatches', () => {
    const bank = createPawCoatTextureBank();
    banksToDispose.push(bank);

    const socketLab = rgbToLab(SOCKET_RGB);
    const backRgbs = bank.getBackSwatchRgbs();
    const frontRgbs = bank.getFrontSwatchRgbs();

    // Per-element front and back averages vs socket and pairwise
    for (let i = 0; i < TILE_KINDS.length; i++) {
      const a = TILE_KINDS[i];
      const backLabA = rgbToLab(backRgbs[a]);
      const frontLabA = rgbToLab(frontRgbs[a]);

      expect(
        deltaE76(backLabA, socketLab),
        `back ${a} vs socket deltaE76`,
      ).toBeGreaterThanOrEqual(22.0);
      expect(
        deltaE76(frontLabA, socketLab),
        `front ${a} vs socket deltaE76`,
      ).toBeGreaterThanOrEqual(22.0);

      for (let j = i + 1; j < TILE_KINDS.length; j++) {
        const b = TILE_KINDS[j];
        expect(
          deltaE76(backLabA, rgbToLab(backRgbs[b])),
          `back pairwise ${a}-${b} deltaE76`,
        ).toBeGreaterThanOrEqual(22.0);
        expect(
          deltaE76(frontLabA, rgbToLab(frontRgbs[b])),
          `front pairwise ${a}-${b} deltaE76`,
        ).toBeGreaterThanOrEqual(22.0);
      }
    }

    // Every individual cat out of all 27 also stays strongly separated from the dark tray socket
    for (const cat of CAT_CATALOG) {
      const desc = buildPawCoatDescriptor(cat.id, cat.element);
      expect(
        deltaE76(rgbToLab(desc.frontSwatchRgb), socketLab),
        `${cat.id} front vs socket`,
      ).toBeGreaterThanOrEqual(22.0);
      expect(
        deltaE76(rgbToLab(desc.backSwatchRgb), socketLab),
        `${cat.id} back vs socket`,
      ).toBeGreaterThanOrEqual(22.0);
    }
  });

  it('caches per-cat (catId, kind) MeshStandardMaterial triples, shares rimMat by TileKind, and disposes cleanly', () => {
    const matBank = createCatPawMaterialBank();
    matBanksToDispose.push(matBank);

    expect(matBank.isReady()).toBe(true);
    expect(matBank.getCachedCount()).toBe(5);

    const tabbyA = matBank.getCatMaterialSet('cat_tabby', 'sun');
    const tabbyB = matBank.getCatMaterialSet('cat_tabby', 'sun');
    const calico = matBank.getCatMaterialSet('cat_calico', 'sun');
    const nebula = matBank.getCatMaterialSet('cat_nebula', 'plum');

    expect(tabbyA).toBe(tabbyB);
    expect(calico).not.toBe(tabbyA);
    expect(calico.rimMat).toBe(tabbyA.rimMat);
    expect(nebula.rimMat).not.toBe(tabbyA.rimMat);
    expect(tabbyA.frontMat).toBeInstanceOf(THREE.MeshStandardMaterial);
    expect(tabbyA.backMat).toBeInstanceOf(THREE.MeshStandardMaterial);
    expect(tabbyA.rimMat).toBeInstanceOf(THREE.MeshStandardMaterial);
    expect(tabbyA.frontMat.map?.anisotropy).toBe(1);
    expect(tabbyA.backMat.map?.anisotropy).toBe(1);
    expect(tabbyA.materials).toEqual([tabbyA.frontMat, tabbyA.backMat, tabbyA.rimMat]);
    expect(tabbyA.rimMat.color.getHexString()).toBe(
      new THREE.Color(PAW_VISUAL_SPECS.sun.rimColor).getHexString(),
    );
    expect(nebula.rimMat.color.getHexString()).toBe(
      new THREE.Color(PAW_VISUAL_SPECS.plum.rimColor).getHexString(),
    );

    expect(matBank.getCachedCount()).toBe(7);

    let disposedMats = 0;
    calico.frontMat.addEventListener('dispose', () => {
      disposedMats++;
    });
    calico.backMat.addEventListener('dispose', () => {
      disposedMats++;
    });
    calico.rimMat.addEventListener('dispose', () => {
      disposedMats++;
    });

    matBank.dispose();
    expect(matBank.isReady()).toBe(false);
    expect(disposedMats).toBe(3);
  });
});

describe('BoardScene3D Special Tile & Hazard 3D Helpers (R2 Visuals)', () => {
  it('resolves distinct tile catIds from board grids including legacy tiles without catId', () => {
    const grid: BoardGrid = [
      [
        { id: 1, kind: 'sun', catId: 'cat_calico', special: 'line_h' },
        { id: 2, kind: 'sun' }, // legacy missing catId -> cat_tabby
        { id: 3, kind: 'mint', catId: 'cat_matcha', special: 'bomb' },
      ],
      [
        { id: 4, kind: 'plum', catId: 'cat_nebula', special: 'prism' },
        null,
        { id: 5, kind: 'sky', catId: 'cat_aurora', special: 'line_v' },
      ],
    ];

    expect(resolveTileCatId({ kind: 'sun' })).toBe('cat_tabby');
    expect(resolveTileCatId({ kind: 'berry', catId: 'cat_mochi' })).toBe('cat_mochi');
    expect(getDistinctTileCatIdsFromGrid(grid)).toEqual([
      'cat_aurora',
      'cat_calico',
      'cat_matcha',
      'cat_nebula',
      'cat_tabby',
    ]);
  });

  it('constructs 3D indicator groups for all TileSpecial states and disposes shared geometries cleanly', () => {
    const geos = createPawGeometries();
    const matBank = createCatPawMaterialBank();

    try {
      expect(buildSpecialOverlayGroup('none', geos, matBank.specialMats)).toBeNull();

      const specials: TileSpecial[] = ['line_h', 'line_v', 'bomb', 'prism'];
      for (const sp of specials) {
        const group = buildSpecialOverlayGroup(sp, geos, matBank.specialMats);
        expect(group, `special ${sp}`).not.toBeNull();
        expect(group!.name).toBe(`special_${sp}`);
        let meshCount = 0;
        group!.traverse((n) => {
          if ((n as THREE.Mesh).isMesh) meshCount++;
        });
        expect(meshCount, `special ${sp} mesh count`).toBeGreaterThan(0);
      }
    } finally {
      disposePawGeometries(geos);
      matBank.dispose();
    }
  });

  it('constructs 3D overlays for all HazardGrid states (blocked, crate, ice, yarn_lock, crust, honey)', () => {
    const geos = createPawGeometries();
    const matBank = createCatPawMaterialBank();

    try {
      expect(getHazardSignature(null)).toBe('none');
      expect(getHazardSignature({ blocked: true })).toBe('blocked');
      expect(getHazardSignature({ blocker: 'crate', layers: 2 })).toBe('crate:2');
      expect(getHazardSignature({ blocker: 'ice', layers: 1 })).toBe('ice:1');
      expect(getHazardSignature({ blocker: 'crate', layers: 0 })).toBe('none');

      const hazards: CellHazard[] = [
        { blocked: true },
        { blocker: 'crate', layers: 2 },
        { blocker: 'crate', layers: 1 },
        { blocker: 'ice', layers: 2 },
        { blocker: 'ice', layers: 1 },
        { blocker: 'yarn_lock', layers: 1 },
        { blocker: 'crust', layers: 2 },
        { blocker: 'crust', layers: 1 },
        { blocker: 'honey', layers: 1 },
      ];

      const meshCounts: number[] = [];
      for (const h of hazards) {
        const group = buildHazardCellGroup(h, geos, matBank.hazardMats);
        expect(group).not.toBeNull();
        let count = 0;
        group!.traverse((n) => {
          if ((n as THREE.Mesh).isMesh) count++;
        });
        expect(count).toBeGreaterThan(0);
        meshCounts.push(count);
      }

      // Cracked 1-layer crate has additional crack meshes vs 2-layer crate
      expect(meshCounts[2]).toBeGreaterThan(meshCounts[1]);
      // 2-layer ice has more crystal shards than 1-layer ice
      expect(meshCounts[3]).toBeGreaterThan(meshCounts[4]);

      expect(buildHazardCellGroup({ blocker: 'crate', layers: 0 }, geos, matBank.hazardMats)).toBeNull();
    } finally {
      disposePawGeometries(geos);
      matBank.dispose();
    }
  });
});
