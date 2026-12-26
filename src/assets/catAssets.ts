import type { CatDefinition, TileKind } from '../core/types.ts';

import sunPawFrontUrl from './cats/sun_paw_front.webp';
import sunPawBackUrl from './cats/sun_paw_back.webp';
import sunCharUrl from './cats/sun_char.webp';
import mintPawFrontUrl from './cats/mint_paw_front.webp';
import mintPawBackUrl from './cats/mint_paw_back.webp';
import mintCharUrl from './cats/mint_char.webp';
import berryPawFrontUrl from './cats/berry_paw_front.webp';
import berryPawBackUrl from './cats/berry_paw_back.webp';
import berryCharUrl from './cats/berry_char.webp';
import skyPawFrontUrl from './cats/sky_paw_front.webp';
import skyPawBackUrl from './cats/sky_paw_back.webp';
import skyCharUrl from './cats/sky_char.webp';
import plumPawFrontUrl from './cats/plum_paw_front.webp';
import plumPawBackUrl from './cats/plum_paw_back.webp';
import plumCharUrl from './cats/plum_char.webp';

import catHoneyCharUrl from './cats/cat_honey_char.webp';
import catMatchaCharUrl from './cats/cat_matcha_char.webp';
import catSorbetCharUrl from './cats/cat_sorbet_char.webp';
import catBreezeCharUrl from './cats/cat_breeze_char.webp';
import catPepperCharUrl from './cats/cat_pepper_char.webp';
import catCitrusCharUrl from './cats/cat_citrus_char.webp';
import catBasilCharUrl from './cats/cat_basil_char.webp';
import catMacaronCharUrl from './cats/cat_macaron_char.webp';
import catFjordCharUrl from './cats/cat_fjord_char.webp';
import catCroissantCharUrl from './cats/cat_croissant_char.webp';
import catBambooCharUrl from './cats/cat_bamboo_char.webp';
import catLycheeCharUrl from './cats/cat_lychee_char.webp';
import catGlacierCharUrl from './cats/cat_glacier_char.webp';
import catAuroraCharUrl from './cats/cat_aurora_char.webp';
import catAmethystCharUrl from './cats/cat_amethyst_char.webp';

export interface PawAssetPair {
  front: string;
  back: string;
}

export interface CatAssetSet {
  element: TileKind;
  pawFrontUrl: string;
  pawBackUrl: string;
  characterUrl: string;
}

/**
 * Normalized 512x512 RGBA front/back paw sprites keyed by TileKind.
 * Each pair is jointly registered so front & back toes/palms align 1:1
 * when flipped rotation.y = Math.PI with horizontal mirror UV.
 */
export const PAW_ASSET_URLS: Record<TileKind, PawAssetPair> = {
  sun: { front: sunPawFrontUrl, back: sunPawBackUrl },
  mint: { front: mintPawFrontUrl, back: mintPawBackUrl },
  berry: { front: berryPawFrontUrl, back: berryPawBackUrl },
  sky: { front: skyPawFrontUrl, back: skyPawBackUrl },
  plum: { front: plumPawFrontUrl, back: plumPawBackUrl },
};

export const CHAR_ASSET_URLS: Record<TileKind, string> = {
  sun: sunCharUrl,
  mint: mintCharUrl,
  berry: berryCharUrl,
  sky: skyCharUrl,
  plum: plumCharUrl,
};

export const CAT_CHAR_URLS: Record<string, string> = {
  // Original 12 cats (mapped to the 5 element portraits)
  cat_tabby: sunCharUrl,
  cat_mint: mintCharUrl,
  cat_berry: berryCharUrl,
  cat_sky: skyCharUrl,
  cat_plum: plumCharUrl,
  cat_calico: sunCharUrl,
  cat_sage: mintCharUrl,
  cat_mochi: berryCharUrl,
  cat_comet: skyCharUrl,
  cat_velvet: plumCharUrl,
  cat_sol: sunCharUrl,
  cat_nebula: plumCharUrl,
  // 15 new cats with unique portraits
  cat_honey: catHoneyCharUrl,
  cat_matcha: catMatchaCharUrl,
  cat_sorbet: catSorbetCharUrl,
  cat_breeze: catBreezeCharUrl,
  cat_pepper: catPepperCharUrl,
  cat_citrus: catCitrusCharUrl,
  cat_basil: catBasilCharUrl,
  cat_macaron: catMacaronCharUrl,
  cat_fjord: catFjordCharUrl,
  cat_croissant: catCroissantCharUrl,
  cat_bamboo: catBambooCharUrl,
  cat_lychee: catLycheeCharUrl,
  cat_glacier: catGlacierCharUrl,
  cat_aurora: catAuroraCharUrl,
  cat_amethyst: catAmethystCharUrl,
};

/**
 * Half-extent of the normalized paw texture coordinate frame in board units.
 * Contour coordinates (x, y) in [-0.45, 0.45] map to texture UV via:
 *   u = x / (2 * PAW_CONTOUR_HALF_EXTENT) + 0.5
 *   v = y / (2 * PAW_CONTOUR_HALF_EXTENT) + 0.5
 */
export const PAW_CONTOUR_HALF_EXTENT = 0.45;

/**
 * Smooth CCW outer silhouette polygons per TileKind in [-0.45, 0.45] board X/Y units.
 */
export const PAW_CONTOURS: Record<TileKind, Array<[number, number]>> = {
  sun: [
    [-0.1486, 0.4077], [-0.1850, 0.3852], [-0.2168, 0.3530], [-0.2412, 0.3155],
    [-0.2647, 0.2808], [-0.3024, 0.2626], [-0.3403, 0.2432], [-0.3651, 0.2085],
    [-0.3815, 0.1673], [-0.3895, 0.1231], [-0.3866, 0.0777], [-0.3754, 0.0343],
    [-0.3643, -0.0079], [-0.3634, -0.0496], [-0.3662, -0.0886], [-0.3683, -0.1306],
    [-0.3599, -0.1738], [-0.3482, -0.2168], [-0.3295, -0.2565], [-0.3079, -0.2952],
    [-0.2790, -0.3292], [-0.2425, -0.3552], [-0.2025, -0.3746], [-0.1606, -0.3894],
    [-0.1169, -0.4001], [-0.0718, -0.4071], [-0.0252, -0.4106], [0.0223, -0.4105],
    [0.0688, -0.4068], [0.1140, -0.4000], [0.1576, -0.3893], [0.1995, -0.3742],
    [0.2395, -0.3550], [0.2763, -0.3298], [0.3055, -0.2961], [0.3271, -0.2576],
    [0.3455, -0.2184], [0.3579, -0.1758], [0.3663, -0.1327], [0.3641, -0.0907],
    [0.3621, -0.0522], [0.3623, -0.0109], [0.3723, 0.0317], [0.3836, 0.0751],
    [0.3877, 0.1202], [0.3810, 0.1646], [0.3650, 0.2060], [0.3408, 0.2412],
    [0.3033, 0.2613], [0.2655, 0.2793], [0.2416, 0.3126], [0.2178, 0.3499],
    [0.1865, 0.3825], [0.1512, 0.4060], [0.1079, 0.4113], [0.0630, 0.4055],
    [0.0213, 0.3944], [-0.0187, 0.3930], [-0.0603, 0.4040], [-0.1049, 0.4116],
  ],
  mint: [
    [-0.1288, 0.4094], [-0.1689, 0.3926], [-0.2035, 0.3650], [-0.2309, 0.3299],
    [-0.2529, 0.2937], [-0.2841, 0.2690], [-0.3225, 0.2500], [-0.3549, 0.2214],
    [-0.3747, 0.1829], [-0.3859, 0.1404], [-0.3870, 0.0954], [-0.3795, 0.0514],
    [-0.3670, 0.0091], [-0.3593, -0.0344], [-0.3599, -0.0784], [-0.3619, -0.1217],
    [-0.3606, -0.1657], [-0.3508, -0.2085], [-0.3339, -0.2488], [-0.3120, -0.2864],
    [-0.2895, -0.3236], [-0.2609, -0.3561], [-0.2233, -0.3776], [-0.1815, -0.3912],
    [-0.1377, -0.4001], [-0.0927, -0.4061], [-0.0469, -0.4103], [0.0001, -0.4113],
    [0.0472, -0.4103], [0.0929, -0.4061], [0.1379, -0.3999], [0.1814, -0.3905],
    [0.2231, -0.3766], [0.2606, -0.3548], [0.2891, -0.3219], [0.3117, -0.2842],
    [0.3339, -0.2465], [0.3502, -0.2060], [0.3597, -0.1630], [0.3606, -0.1191],
    [0.3572, -0.0758], [0.3570, -0.0314], [0.3661, 0.0117], [0.3783, 0.0542],
    [0.3851, 0.0983], [0.3832, 0.1430], [0.3718, 0.1855], [0.3512, 0.2236],
    [0.3185, 0.2518], [0.2802, 0.2707], [0.2498, 0.2961], [0.2277, 0.3323],
    [0.1995, 0.3671], [0.1638, 0.3940], [0.1231, 0.4097], [0.0791, 0.4102],
    [0.0371, 0.3978], [-0.0029, 0.3874], [-0.0428, 0.3980], [-0.0849, 0.4103],
  ],
  berry: [
    [-0.1242, 0.4089], [-0.1647, 0.3960], [-0.1991, 0.3689], [-0.2275, 0.3348],
    [-0.2496, 0.2982], [-0.2777, 0.2704], [-0.3150, 0.2521], [-0.3476, 0.2274],
    [-0.3698, 0.1917], [-0.3841, 0.1504], [-0.3881, 0.1058], [-0.3821, 0.0614],
    [-0.3705, 0.0188], [-0.3600, -0.0239], [-0.3604, -0.0686], [-0.3663, -0.1115],
    [-0.3646, -0.1541], [-0.3561, -0.1966], [-0.3428, -0.2382], [-0.3219, -0.2768],
    [-0.2934, -0.3113], [-0.2592, -0.3413], [-0.2215, -0.3648], [-0.1816, -0.3830],
    [-0.1398, -0.3964], [-0.0961, -0.4054], [-0.0508, -0.4106], [-0.0044, -0.4124],
    [0.0420, -0.4107], [0.0873, -0.4056], [0.1312, -0.3972], [0.1737, -0.3853],
    [0.2140, -0.3681], [0.2520, -0.3453], [0.2864, -0.3158], [0.3154, -0.2812],
    [0.3381, -0.2439], [0.3528, -0.2028], [0.3621, -0.1598], [0.3638, -0.1165],
    [0.3593, -0.0737], [0.3582, -0.0293], [0.3676, 0.0137], [0.3797, 0.0561],
    [0.3863, 0.1002], [0.3830, 0.1450], [0.3703, 0.1871], [0.3496, 0.2242],
    [0.3175, 0.2507], [0.2799, 0.2694], [0.2503, 0.2952], [0.2281, 0.3313],
    [0.2008, 0.3666], [0.1667, 0.3939], [0.1261, 0.4066], [0.0832, 0.4047],
    [0.0410, 0.3934], [0.0013, 0.3825], [-0.0386, 0.3923], [-0.0807, 0.4050],
  ],
  sky: [
    [-0.1057, 0.4129], [-0.1496, 0.4070], [-0.1879, 0.3852], [-0.2203, 0.3539],
    [-0.2433, 0.3167], [-0.2659, 0.2830], [-0.3023, 0.2637], [-0.3387, 0.2406],
    [-0.3655, 0.2079], [-0.3828, 0.1684], [-0.3901, 0.1244], [-0.3877, 0.0792],
    [-0.3774, 0.0361], [-0.3658, -0.0061], [-0.3635, -0.0496], [-0.3691, -0.0926],
    [-0.3667, -0.1360], [-0.3589, -0.1799], [-0.3485, -0.2227], [-0.3288, -0.2613],
    [-0.3032, -0.2977], [-0.2718, -0.3297], [-0.2352, -0.3547], [-0.1962, -0.3750],
    [-0.1552, -0.3904], [-0.1125, -0.4015], [-0.0681, -0.4088], [-0.0224, -0.4121],
    [0.0240, -0.4113], [0.0698, -0.4073], [0.1141, -0.4001], [0.1570, -0.3892],
    [0.1978, -0.3734], [0.2367, -0.3531], [0.2733, -0.3279], [0.3041, -0.2950],
    [0.3286, -0.2580], [0.3471, -0.2189], [0.3572, -0.1759], [0.3647, -0.1324],
    [0.3665, -0.0902], [0.3608, -0.0475], [0.3642, -0.0039], [0.3765, 0.0383],
    [0.3867, 0.0812], [0.3888, 0.1259], [0.3810, 0.1694], [0.3631, 0.2086],
    [0.3359, 0.2407], [0.2994, 0.2635], [0.2633, 0.2834], [0.2412, 0.3176],
    [0.2179, 0.3547], [0.1855, 0.3858], [0.1476, 0.4072], [0.1039, 0.4129],
    [0.0598, 0.4064], [0.0189, 0.3948], [-0.0207, 0.3948], [-0.0616, 0.4065],
  ],
  plum: [
    [-0.1459, 0.4074], [-0.1844, 0.3866], [-0.2170, 0.3545], [-0.2410, 0.3170],
    [-0.2634, 0.2821], [-0.3004, 0.2635], [-0.3387, 0.2453], [-0.3642, 0.2121],
    [-0.3803, 0.1713], [-0.3882, 0.1272], [-0.3867, 0.0815], [-0.3769, 0.0379],
    [-0.3646, -0.0044], [-0.3607, -0.0484], [-0.3656, -0.0932], [-0.3698, -0.1377],
    [-0.3653, -0.1814], [-0.3554, -0.2247], [-0.3389, -0.2654], [-0.3137, -0.3018],
    [-0.2812, -0.3322], [-0.2422, -0.3523], [-0.2020, -0.3703], [-0.1609, -0.3863],
    [-0.1183, -0.3984], [-0.0741, -0.4068], [-0.0283, -0.4106], [0.0180, -0.4107],
    [0.0641, -0.4077], [0.1090, -0.4010], [0.1519, -0.3894], [0.1931, -0.3738],
    [0.2333, -0.3558], [0.2723, -0.3354], [0.3066, -0.3074], [0.3331, -0.2723],
    [0.3506, -0.2320], [0.3612, -0.1890], [0.3688, -0.1462], [0.3655, -0.1021],
    [0.3597, -0.0574], [0.3613, -0.0132], [0.3723, 0.0294], [0.3836, 0.0725],
    [0.3878, 0.1172], [0.3818, 0.1616], [0.3677, 0.2034], [0.3442, 0.2385],
    [0.3077, 0.2592], [0.2700, 0.2771], [0.2446, 0.3087], [0.2215, 0.3460],
    [0.1904, 0.3792], [0.1532, 0.4026], [0.1102, 0.4089], [0.0651, 0.4047],
    [0.0234, 0.3929], [-0.0163, 0.3900], [-0.0571, 0.4015], [-0.1016, 0.4092],
  ],
};

export function getCatAssets(catOrKind: TileKind | CatDefinition): CatAssetSet {
  const element: TileKind =
    typeof catOrKind === 'string' ? catOrKind : catOrKind.element;
  const characterUrl =
    typeof catOrKind === 'string'
      ? CHAR_ASSET_URLS[element]
      : (CAT_CHAR_URLS[catOrKind.id] ?? CHAR_ASSET_URLS[element]);
  return {
    element,
    pawFrontUrl: PAW_ASSET_URLS[element].front,
    pawBackUrl: PAW_ASSET_URLS[element].back,
    characterUrl,
  };
}
