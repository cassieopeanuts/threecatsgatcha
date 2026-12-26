import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const OUT_DIR = path.resolve(
  'C:/Users/cass/.gemini/antigravity/brain/f2534524-5c34-40b6-ab9a-5e49b7089c7b/scratch/storybook_props_raw',
);
fs.mkdirSync(OUT_DIR, { recursive: true });

const INK = '#4A2B1D';

function wrapSvg(defs, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 512 512">
  <defs>
    <filter id="softGlow" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur stdDeviation="6" result="blur" />
      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    ${defs}
  </defs>
  <g stroke="${INK}" stroke-linecap="round" stroke-linejoin="round">
    ${body}
  </g>
</svg>`;
}

const PROPS = {
  furn_bookshelf_nook: wrapSvg(
    `
    <linearGradient id="woodMain" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#eab676"/><stop offset="60%" stop-color="#cf8d4e"/><stop offset="100%" stop-color="#a86734"/>
    </linearGradient>
    <linearGradient id="woodInner" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#9e5f30"/><stop offset="100%" stop-color="#b9753f"/>
    </linearGradient>
    <linearGradient id="woodTop" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#f7cfa0"/><stop offset="100%" stop-color="#d89655"/>
    </linearGradient>
    `,
    `
    <!-- Bun feet -->
    <ellipse cx="144" cy="442" rx="22" ry="15" fill="#b46e38" stroke-width="7"/>
    <ellipse cx="368" cy="442" rx="22" ry="15" fill="#b46e38" stroke-width="7"/>
    <!-- Cat ears carved on top -->
    <path d="M130 132 L114 74 Q112 62 126 68 L178 96 Z" fill="url(#woodMain)" stroke-width="7"/>
    <path d="M134 114 L126 84 L158 100 Z" fill="#f7c8c0" stroke-width="4"/>
    <path d="M382 132 L398 74 Q400 62 386 68 L334 96 Z" fill="url(#woodMain)" stroke-width="7"/>
    <path d="M378 114 L386 84 L354 100 Z" fill="#f7c8c0" stroke-width="4"/>
    <!-- Main cabinet body -->
    <rect x="108" y="102" width="296" height="334" rx="26" fill="url(#woodMain)" stroke-width="8"/>
    <rect x="118" y="110" width="276" height="18" rx="9" fill="url(#woodTop)" stroke="none" opacity="0.65"/>
    <!-- Recessed back shelves -->
    <rect x="132" y="138" width="248" height="122" rx="12" fill="url(#woodInner)" stroke-width="6"/>
    <rect x="132" y="284" width="248" height="126" rx="12" fill="url(#woodInner)" stroke-width="6"/>
    <!-- Top shelf books -->
    <rect x="144" y="164" width="32" height="94" rx="6" fill="#ff8fab" stroke-width="5.5"/>
    <line x1="150" y1="184" x2="170" y2="184" stroke="#fff0f5" stroke-width="4"/>
    <rect x="178" y="152" width="36" height="106" rx="6" fill="#ffd166" stroke-width="5.5"/>
    <line x1="185" y1="172" x2="207" y2="172" stroke="#fff8de" stroke-width="4"/>
    <rect x="216" y="170" width="30" height="88" rx="6" fill="#70d6b3" stroke-width="5.5"/>
    <g transform="rotate(14 274 220)">
      <rect x="254" y="166" width="30" height="90" rx="6" fill="#89c2ff" stroke-width="5.5"/>
      <line x1="260" y1="184" x2="278" y2="184" stroke="#eef7ff" stroke-width="3.5"/>
    </g>
    <!-- Cute potted succulent on top shelf -->
    <path d="M312 222 L360 222 L352 256 L320 256 Z" fill="#df7a57" stroke-width="5.5"/>
    <rect x="307" y="212" width="58" height="14" rx="5" fill="#ec9370" stroke-width="5"/>
    <ellipse cx="336" cy="196" rx="12" ry="18" fill="#6ac48b" stroke-width="4.5"/>
    <ellipse cx="321" cy="203" rx="10" ry="14" transform="rotate(-28 321 203)" fill="#7ed99f" stroke-width="4.5"/>
    <ellipse cx="351" cy="203" rx="10" ry="14" transform="rotate(28 351 203)" fill="#59b57c" stroke-width="4.5"/>
    <!-- Middle shelf divider lip -->
    <rect x="122" y="258" width="268" height="26" rx="10" fill="url(#woodTop)" stroke-width="6"/>
    <!-- Bottom shelf cozy blanket stack + books + lantern -->
    <rect x="144" y="346" width="94" height="28" rx="12" fill="#f7c5d8" stroke-width="5.5"/>
    <rect x="148" y="374" width="90" height="32" rx="12" fill="#bfe9d8" stroke-width="5.5"/>
    <rect x="252" y="314" width="34" height="92" rx="6" fill="#b794f4" stroke-width="5.5"/>
    <line x1="259" y1="334" x2="279" y2="334" stroke="#f4ebff" stroke-width="4"/>
    <rect x="288" y="324" width="30" height="82" rx="6" fill="#f9a66c" stroke-width="5.5"/>
    <rect x="320" y="308" width="36" height="98" rx="6" fill="#ff7c9c" stroke-width="5.5"/>
    <circle cx="338" cy="342" r="7" fill="#ffe680" stroke-width="3.5"/>
    <!-- Decorative paw badge in center divider -->
    <circle cx="256" cy="271" r="6" fill="#b46e38" stroke="none"/>
    `,
  ),

  furn_tea_table: wrapSvg(
    `
    <linearGradient id="clothGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#fffaf2"/><stop offset="65%" stop-color="#fce8df"/><stop offset="100%" stop-color="#f2c8d0"/>
    </linearGradient>
    <linearGradient id="tableTop" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#ffbfd0"/><stop offset="100%" stop-color="#f082a1"/>
    </linearGradient>
    <radialGradient id="teapotGrad" cx="38%" cy="32%" r="65%">
      <stop offset="0%" stop-color="#ffbcd0"/><stop offset="55%" stop-color="#f5789c"/><stop offset="100%" stop-color="#c94b72"/>
    </radialGradient>
    `,
    `
    <!-- Sturdy wood pedestal feet peeking below cloth -->
    <path d="M168 410 L152 442 Q150 450 162 450 L188 450 L196 418 Z" fill="#c68049" stroke-width="6.5"/>
    <path d="M344 410 L360 442 Q362 450 350 450 L324 450 L316 418 Z" fill="#c68049" stroke-width="6.5"/>
    <!-- Solid scalloped tablecloth skirt -->
    <path d="M108 244 L404 244 L394 404 Q372 426 350 406 Q326 428 302 408 Q278 430 256 410 Q234 430 210 408 Q186 428 162 406 Q140 426 118 404 Z" fill="url(#clothGrad)" stroke-width="7.5"/>
    <!-- Cloth fold lines -->
    <path d="M166 286 Q164 352 162 396" fill="none" stroke="#d8a7b1" stroke-width="4.5"/>
    <path d="M256 296 L256 400" fill="none" stroke="#d8a7b1" stroke-width="4.5"/>
    <path d="M346 286 Q348 352 350 396" fill="none" stroke="#d8a7b1" stroke-width="4.5"/>
    <!-- Tabletop oval -->
    <ellipse cx="256" cy="242" rx="158" ry="62" fill="url(#tableTop)" stroke-width="7.5"/>
    <ellipse cx="256" cy="238" rx="136" ry="46" fill="#fbece6" stroke-width="5"/>
    <!-- Teapot -->
    <path d="M148 188 Q122 184 124 210 Q126 232 156 226" fill="none" stroke="#f0789b" stroke-width="11"/>
    <path d="M148 188 Q122 184 124 210 Q126 232 156 226" fill="none" stroke="${INK}" stroke-width="5.5"/>
    <path d="M232 198 Q254 184 256 168 Q242 174 234 186" fill="#f5789c" stroke-width="5.5"/>
    <ellipse cx="192" cy="206" rx="46" ry="38" fill="url(#teapotGrad)" stroke-width="6.5"/>
    <ellipse cx="192" cy="169" rx="26" ry="11" fill="#ffd166" stroke-width="5.5"/>
    <circle cx="192" cy="154" r="9" fill="#ffe680" stroke-width="5"/>
    <ellipse cx="174" cy="194" rx="11" ry="7" transform="rotate(-25 174 194)" fill="#ffffff" stroke="none" opacity="0.55"/>
    <!-- Plate of macarons -->
    <ellipse cx="322" cy="238" rx="58" ry="20" fill="#fce8dc" stroke-width="5.5"/>
    <ellipse cx="322" cy="236" rx="44" ry="13" fill="#fad9e4" stroke="none"/>
    <!-- Macaron 1 (strawberry) -->
    <rect x="284" y="212" width="38" height="22" rx="11" fill="#ff8fab" stroke-width="4.5"/>
    <line x1="286" y1="223" x2="320" y2="223" stroke="#fff6e6" stroke-width="5"/>
    <!-- Macaron 2 (mint) -->
    <rect x="322" y="214" width="38" height="22" rx="11" fill="#7be0b8" stroke-width="4.5"/>
    <line x1="324" y1="225" x2="358" y2="225" stroke="#fff6e6" stroke-width="5"/>
    <!-- Macaron 3 (gold on top) -->
    <rect x="303" y="192" width="38" height="22" rx="11" fill="#ffd970" stroke-width="4.5"/>
    <line x1="305" y1="203" x2="339" y2="203" stroke="#fff9eb" stroke-width="5"/>
    <!-- Cute teacup -->
    <path d="M238 232 L274 232 Q272 256 256 256 Q240 256 238 232 Z" fill="#a8e6cf" stroke-width="5"/>
    <ellipse cx="256" cy="232" rx="18" ry="6" fill="#d99b66" stroke-width="4.5"/>
    `,
  ),

  furn_royal_canopy: wrapSvg(
    `
    <linearGradient id="canopyRoof" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#c9a4ff"/><stop offset="65%" stop-color="#9b6ce6"/><stop offset="100%" stop-color="#7648bd"/>
    </linearGradient>
    <linearGradient id="canopyBack" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#6b449e"/><stop offset="100%" stop-color="#8c5ec4"/>
    </linearGradient>
    <linearGradient id="goldTrim" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#fff0a6"/><stop offset="50%" stop-color="#f7c443"/><stop offset="100%" stop-color="#c88918"/>
    </linearGradient>
    <linearGradient id="pillowGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#ffdce8"/><stop offset="100%" stop-color="#f29cb8"/>
    </linearGradient>
    `,
    `
    <!-- Golden feet -->
    <ellipse cx="142" cy="434" rx="20" ry="13" fill="url(#goldTrim)" stroke-width="6.5"/>
    <ellipse cx="370" cy="434" rx="20" ry="13" fill="url(#goldTrim)" stroke-width="6.5"/>
    <!-- Solid interior back drape (zero white holes) -->
    <rect x="128" y="168" width="256" height="236" rx="18" fill="url(#canopyBack)" stroke-width="7"/>
    <!-- Star accents on back drape -->
    <circle cx="256" cy="222" r="5" fill="#ffe680" stroke="none"/>
    <circle cx="222" cy="248" r="3.5" fill="#ffe680" stroke="none"/>
    <circle cx="290" cy="248" r="3.5" fill="#ffe680" stroke="none"/>
    <!-- Plush velvet cushion bed -->
    <ellipse cx="256" cy="364" rx="120" ry="42" fill="url(#pillowGrad)" stroke-width="6.5"/>
    <ellipse cx="256" cy="354" rx="92" ry="26" fill="#fff0f6" stroke="none" opacity="0.6"/>
    <!-- Left & right velvet curtains tied back -->
    <path d="M124 166 L186 166 Q164 252 146 286 Q162 332 162 396 L124 396 Z" fill="#b485f5" stroke-width="6.5"/>
    <path d="M388 166 L326 166 Q348 252 366 286 Q350 332 350 396 L388 396 Z" fill="#b485f5" stroke-width="6.5"/>
    <!-- Gold tie cords -->
    <rect x="122" y="278" width="32" height="12" rx="6" fill="url(#goldTrim)" stroke-width="4.5"/>
    <rect x="358" y="278" width="32" height="12" rx="6" fill="url(#goldTrim)" stroke-width="4.5"/>
    <!-- Ornate bed base frame -->
    <rect x="108" y="380" width="296" height="48" rx="20" fill="url(#goldTrim)" stroke-width="7.5"/>
    <rect x="128" y="392" width="256" height="24" rx="12" fill="#8f59d6" stroke-width="5"/>
    <!-- Canopy dome roof -->
    <path d="M104 176 Q140 100 256 96 Q372 100 408 176 Z" fill="url(#canopyRoof)" stroke-width="7.5"/>
    <!-- Scalloped gold trim along canopy -->
    <path d="M104 172 Q130 194 156 172 Q182 194 208 172 Q232 194 256 172 Q280 194 304 172 Q330 194 356 172 Q382 194 408 172 L408 162 L104 162 Z" fill="url(#goldTrim)" stroke-width="5.5"/>
    <!-- Royal golden crown finial -->
    <path d="M222 100 L216 64 L238 80 L256 54 L274 80 L296 64 L290 100 Z" fill="url(#goldTrim)" stroke-width="6.5"/>
    <circle cx="256" cy="84" r="6" fill="#ff5c8a" stroke-width="3.5"/>
    `,
  ),

  scratch_sisal_post: wrapSvg(
    `
    <linearGradient id="baseWood" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#f3c58c"/><stop offset="100%" stop-color="#c98447"/>
    </linearGradient>
    <linearGradient id="sisalGrad" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#d8b077"/><stop offset="45%" stop-color="#f4dcb0"/><stop offset="100%" stop-color="#c29558"/>
    </linearGradient>
    <radialGradient id="pomGrad" cx="35%" cy="35%" r="65%">
      <stop offset="0%" stop-color="#fff3a8"/><stop offset="60%" stop-color="#f7c443"/><stop offset="100%" stop-color="#cf8d1b"/>
    </radialGradient>
    `,
    `
    <!-- Thick paw-shaped wooden base -->
    <ellipse cx="256" cy="404" rx="146" ry="50" fill="url(#baseWood)" stroke-width="8"/>
    <ellipse cx="256" cy="392" rx="134" ry="40" fill="#f9d8aa" stroke-width="5.5"/>
    <!-- Cute carved toe pads on base front -->
    <ellipse cx="182" cy="414" rx="14" ry="9" fill="#f497a9" stroke-width="4"/>
    <ellipse cx="222" cy="422" rx="14" ry="9" fill="#f497a9" stroke-width="4"/>
    <ellipse cx="290" cy="422" rx="14" ry="9" fill="#f497a9" stroke-width="4"/>
    <ellipse cx="330" cy="414" rx="14" ry="9" fill="#f497a9" stroke-width="4"/>
    <!-- Sisal wrapped column -->
    <rect x="206" y="138" width="100" height="252" rx="18" fill="url(#sisalGrad)" stroke-width="7.5"/>
    <!-- Diagonal rope wrap lines -->
    <g stroke="#9c6c38" stroke-width="4.5" opacity="0.8">
      <line x1="210" y1="168" x2="302" y2="158"/>
      <line x1="210" y1="194" x2="302" y2="184"/>
      <line x1="210" y1="220" x2="302" y2="210"/>
      <line x1="210" y1="246" x2="302" y2="236"/>
      <line x1="210" y1="272" x2="302" y2="262"/>
      <line x1="210" y1="298" x2="302" y2="288"/>
      <line x1="210" y1="324" x2="302" y2="314"/>
      <line x1="210" y1="350" x2="302" y2="340"/>
      <line x1="210" y1="374" x2="302" y2="364"/>
    </g>
    <!-- Dangling cord + pom-pom ball -->
    <path d="M312 138 Q366 146 364 210" fill="none" stroke="${INK}" stroke-width="6"/>
    <circle cx="364" cy="232" r="28" fill="url(#pomGrad)" stroke-width="6.5"/>
    <circle cx="355" cy="222" r="7" fill="#ffffff" stroke="none" opacity="0.55"/>
    <!-- Plush cream top perch cushion -->
    <rect x="166" y="100" width="180" height="48" rx="22" fill="#fff4e4" stroke-width="7.5"/>
    <path d="M180 116 Q256 106 332 116" fill="none" stroke="#ffffff" stroke-width="6" opacity="0.7"/>
    <ellipse cx="256" cy="100" rx="78" ry="14" fill="#ffe1c4" stroke-width="5.5"/>
    `,
  ),

  scratch_cactus_tower: wrapSvg(
    `
    <linearGradient id="potGrad" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#c96943"/><stop offset="45%" stop-color="#ec8f64"/><stop offset="100%" stop-color="#b85834"/>
    </linearGradient>
    <linearGradient id="cactusGrad" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#48b382"/><stop offset="45%" stop-color="#7ce2b1"/><stop offset="100%" stop-color="#3c9b6f"/>
    </linearGradient>
    `,
    `
    <!-- Terracotta pot base -->
    <path d="M148 344 L364 344 L340 444 Q336 456 320 456 L192 456 Q176 456 172 444 Z" fill="url(#potGrad)" stroke-width="7.5"/>
    <rect x="134" y="320" width="244" height="34" rx="14" fill="#f39c73" stroke-width="7.5"/>
    <ellipse cx="256" cy="322" rx="104" ry="16" fill="#7c4e32" stroke-width="5.5"/>
    <!-- Left cactus arm -->
    <path d="M214 252 L166 252 Q132 252 132 218 L132 178 Q132 148 160 148 Q188 148 188 178 L188 206 L214 206 Z" fill="url(#cactusGrad)" stroke-width="7.5"/>
    <!-- Right cactus arm -->
    <path d="M298 228 L346 228 Q380 228 380 194 L380 162 Q380 132 352 132 Q324 132 324 162 L324 184 L298 184 Z" fill="url(#cactusGrad)" stroke-width="7.5"/>
    <!-- Main cactus column -->
    <rect x="202" y="96" width="108" height="232" rx="54" fill="url(#cactusGrad)" stroke-width="8"/>
    <!-- Soft vertical ribs & sisal wrap band -->
    <path d="M236 112 L236 318 M276 112 L276 318" fill="none" stroke="#31825d" stroke-width="4" opacity="0.55"/>
    <rect x="202" y="246" width="108" height="62" rx="10" fill="#f2d6a7" stroke-width="6"/>
    <line x1="208" y1="266" x2="304" y2="266" stroke="#b0844a" stroke-width="4"/>
    <line x1="208" y1="286" x2="304" y2="286" stroke="#b0844a" stroke-width="4"/>
    <!-- Sunny yellow cactus blossoms -->
    <g transform="translate(256 92)">
      <circle cx="-16" cy="2" r="12" fill="#ffe169" stroke-width="4.5"/>
      <circle cx="16" cy="2" r="12" fill="#ffe169" stroke-width="4.5"/>
      <circle cx="0" cy="-12" r="13" fill="#ffeb85" stroke-width="4.5"/>
      <circle cx="0" cy="4" r="10" fill="#ff9e44" stroke-width="4.5"/>
    </g>
    <circle cx="352" cy="128" r="12" fill="#ff8fab" stroke-width="4.5"/>
    <circle cx="352" cy="128" r="5" fill="#ffe680" stroke-width="3"/>
    `,
  ),

  scratch_mushroom_house: wrapSvg(
    `
    <radialGradient id="capGrad" cx="38%" cy="30%" r="70%">
      <stop offset="0%" stop-color="#ff85a1"/><stop offset="55%" stop-color="#eb4d72"/><stop offset="100%" stop-color="#b82b50"/>
    </radialGradient>
    <linearGradient id="stemGrad" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#e5cfad"/><stop offset="45%" stop-color="#fff5e4"/><stop offset="100%" stop-color="#d4b991"/>
    </linearGradient>
    `,
    `
    <!-- Grassy rounded base mat -->
    <ellipse cx="256" cy="430" rx="152" ry="34" fill="#82d69f" stroke-width="7.5"/>
    <!-- Thick sisal mushroom stem house -->
    <path d="M168 242 L344 242 L360 416 Q360 438 256 438 Q152 438 152 416 Z" fill="url(#stemGrad)" stroke-width="8"/>
    <!-- Cozy arched doorway -->
    <path d="M210 434 L210 342 Q210 296 256 296 Q302 296 302 342 L302 434 Z" fill="#4f334a" stroke-width="7"/>
    <!-- Soft pink pillow peeking inside doorway -->
    <ellipse cx="256" cy="422" rx="40" ry="14" fill="#ff9eb8" stroke-width="4.5"/>
    <!-- Mushroom gills under cap -->
    <ellipse cx="256" cy="248" rx="154" ry="34" fill="#ffe8cc" stroke-width="7"/>
    <!-- Big plump polka-dot mushroom cap -->
    <path d="M84 246 Q88 92 256 84 Q424 92 428 246 Q344 274 256 274 Q168 274 84 246 Z" fill="url(#capGrad)" stroke-width="8"/>
    <!-- Cream polka dots -->
    <ellipse cx="164" cy="186" rx="28" ry="22" transform="rotate(-18 164 186)" fill="#fff6eb" stroke-width="5"/>
    <ellipse cx="260" cy="144" rx="34" ry="24" fill="#fff6eb" stroke-width="5"/>
    <ellipse cx="352" cy="192" rx="26" ry="20" transform="rotate(16 352 192)" fill="#fff6eb" stroke-width="5"/>
    <ellipse cx="242" cy="222" rx="20" ry="15" fill="#fff6eb" stroke-width="4.5"/>
    <ellipse cx="318" cy="136" rx="14" ry="10" fill="#fff6eb" stroke-width="4"/>
    `,
  ),

  scratch_celestial_castle: wrapSvg(
    `
    <linearGradient id="castleWall" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#c39cf2"/><stop offset="45%" stop-color="#e5d0ff"/><stop offset="100%" stop-color="#9e72d9"/>
    </linearGradient>
    <linearGradient id="castleRoof" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#9a64eb"/><stop offset="100%" stop-color="#5d33a8"/>
    </linearGradient>
    <linearGradient id="goldCastle" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#fff2ad"/><stop offset="50%" stop-color="#f7c443"/><stop offset="100%" stop-color="#c98816"/>
    </linearGradient>
    `,
    `
    <!-- Plush base platform -->
    <rect x="108" y="392" width="296" height="52" rx="22" fill="#8b59cc" stroke-width="8"/>
    <rect x="122" y="398" width="268" height="22" rx="11" fill="#cfaef9" stroke="none" opacity="0.65"/>
    <!-- Left sisal pillar -->
    <rect x="136" y="236" width="54" height="162" rx="14" fill="#f3d8a8" stroke-width="6.5"/>
    <line x1="142" y1="266" x2="184" y2="266" stroke="#b6874a" stroke-width="4"/>
    <line x1="142" y1="296" x2="184" y2="296" stroke="#b6874a" stroke-width="4"/>
    <line x1="142" y1="326" x2="184" y2="326" stroke="#b6874a" stroke-width="4"/>
    <line x1="142" y1="356" x2="184" y2="356" stroke="#b6874a" stroke-width="4"/>
    <!-- Left moon perch -->
    <rect x="106" y="210" width="114" height="34" rx="16" fill="#ffd9ec" stroke-width="6.5"/>
    <!-- Right cozy cat castle tower -->
    <rect x="210" y="196" width="166" height="202" rx="18" fill="url(#castleWall)" stroke-width="7.5"/>
    <!-- Arched cat cubby doorway -->
    <path d="M250 396 L250 304 Q250 264 293 264 Q336 264 336 304 L336 396 Z" fill="#45276b" stroke-width="6.5"/>
    <ellipse cx="293" cy="384" rx="36" ry="12" fill="#ffe184" stroke-width="4"/>
    <!-- Castle battlements & conical spire roof -->
    <rect x="198" y="182" width="190" height="28" rx="10" fill="url(#goldCastle)" stroke-width="6.5"/>
    <path d="M210 184 L293 66 L376 184 Z" fill="url(#castleRoof)" stroke-width="7.5"/>
    <!-- Glowing star finial -->
    <path d="M293 44 L301 62 L320 64 L305 76 L310 95 L293 85 L276 95 L281 76 L266 64 L285 62 Z" fill="url(#goldCastle)" stroke-width="5"/>
    <!-- Golden moon badge on tower -->
    <path d="M286 226 A14 14 0 1 0 304 242 A10 10 0 1 1 286 226 Z" fill="#ffe478" stroke-width="3.5"/>
    `,
  ),

  toy_yarn_ball: wrapSvg(
    `
    <radialGradient id="yarnGrad" cx="36%" cy="32%" r="68%">
      <stop offset="0%" stop-color="#ffe78f"/><stop offset="55%" stop-color="#f5b742"/><stop offset="100%" stop-color="#c97b18"/>
    </radialGradient>
    `,
    `
    <!-- Trailing curly yarn tail -->
    <path d="M352 356 Q418 362 426 404 Q432 438 386 434 Q354 430 368 402" fill="none" stroke="${INK}" stroke-width="19"/>
    <path d="M352 356 Q418 362 426 404 Q432 438 386 434 Q354 430 368 402" fill="none" stroke="#f5b742" stroke-width="9"/>
    <!-- Main plump yarn sphere -->
    <circle cx="246" cy="252" r="144" fill="url(#yarnGrad)" stroke-width="8.5"/>
    <!-- Overlapping wrapped yarn bands -->
    <path d="M124 196 Q236 140 366 190" fill="none" stroke="#b86b14" stroke-width="7"/>
    <path d="M108 232 Q238 176 382 230" fill="none" stroke="#b86b14" stroke-width="7"/>
    <path d="M114 274 Q244 218 384 272" fill="none" stroke="#b86b14" stroke-width="7"/>
    <path d="M148 342 Q220 230 296 122" fill="none" stroke="#a85e10" stroke-width="7"/>
    <path d="M188 378 Q260 256 336 144" fill="none" stroke="#a85e10" stroke-width="7"/>
    <path d="M132 168 Q210 264 294 384" fill="none" stroke="#c87b1b" stroke-width="6.5"/>
    <path d="M168 134 Q246 234 334 362" fill="none" stroke="#c87b1b" stroke-width="6.5"/>
    <!-- Glossy yarn highlight -->
    <ellipse cx="192" cy="186" rx="34" ry="18" transform="rotate(-30 192 186)" fill="#ffffff" stroke="none" opacity="0.45"/>
    `,
  ),

  toy_feather_wand: wrapSvg(
    `
    <linearGradient id="wandWood" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#f2c48a"/><stop offset="100%" stop-color="#b97236"/>
    </linearGradient>
    <radialGradient id="bellGold" cx="35%" cy="35%" r="65%">
      <stop offset="0%" stop-color="#fff4b0"/><stop offset="60%" stop-color="#f7c443"/><stop offset="100%" stop-color="#c48312"/>
    </radialGradient>
    `,
    `
    <!-- Diagonal wooden wand stick -->
    <path d="M96 418 L342 136" stroke="${INK}" stroke-width="26"/>
    <path d="M96 418 L342 136" stroke="url(#wandWood)" stroke-width="14"/>
    <!-- Cozy mint ribbon grip on handle -->
    <path d="M108 404 L162 342" stroke="#5cc99d" stroke-width="15"/>
    <!-- Cord from tip to feather cluster -->
    <path d="M342 136 Q384 152 374 202" fill="none" stroke="${INK}" stroke-width="6"/>
    <!-- Lush fan of colorful feathers -->
    <g transform="translate(362 246)">
      <path d="M0 -30 Q-62 34 -46 118 Q-6 96 14 26 Z" fill="#63b3ed" stroke-width="6.5"/>
      <line x1="-2" y1="-22" x2="-34" y2="96" stroke="#2c6cb0" stroke-width="3.5"/>
      <path d="M6 -30 Q68 24 58 112 Q14 96 -6 24 Z" fill="#ffd166" stroke-width="6.5"/>
      <line x1="6" y1="-20" x2="42" y2="92" stroke="#c48216" stroke-width="3.5"/>
      <path d="M2 -34 Q-24 52 4 136 Q38 82 14 -16 Z" fill="#52d1a0" stroke-width="7"/>
      <line x1="4" y1="-24" x2="4" y2="112" stroke="#1b7a57" stroke-width="4"/>
    </g>
    <!-- Shiny brass bell at collar -->
    <circle cx="366" cy="210" r="22" fill="url(#bellGold)" stroke-width="6"/>
    <circle cx="366" cy="216" r="5" fill="${INK}" stroke="none"/>
    <circle cx="358" cy="202" r="5" fill="#ffffff" stroke="none" opacity="0.65"/>
    `,
  ),

  toy_plush_mouse: wrapSvg(
    `
    <radialGradient id="mouseBody" cx="38%" cy="34%" r="68%">
      <stop offset="0%" stop-color="#ffc2d4"/><stop offset="55%" stop-color="#f586a6"/><stop offset="100%" stop-color="#c95075"/>
    </radialGradient>
    `,
    `
    <!-- Curly cord tail -->
    <path d="M370 320 Q432 308 424 256 Q418 220 384 236 Q364 248 386 270" fill="none" stroke="${INK}" stroke-width="15"/>
    <path d="M370 320 Q432 308 424 256 Q418 220 384 236 Q364 248 386 270" fill="none" stroke="#ffbcd0" stroke-width="6"/>
    <!-- Back ear -->
    <circle cx="226" cy="176" r="46" fill="#f586a6" stroke-width="7.5"/>
    <circle cx="224" cy="178" r="28" fill="#ffdce6" stroke-width="4.5"/>
    <!-- Plump felt mouse body -->
    <path d="M98 310 Q106 206 236 196 Q364 196 382 302 Q390 368 254 372 Q104 374 98 310 Z" fill="url(#mouseBody)" stroke-width="8"/>
    <!-- Hand-sewn tummy patch & dashed seam -->
    <ellipse cx="256" cy="342" rx="92" ry="26" fill="#ffe5ee" stroke="none" opacity="0.7"/>
    <path d="M160 296 Q256 322 356 296" fill="none" stroke="#fff0f5" stroke-width="4.5" stroke-dasharray="10 9"/>
    <!-- Front ear -->
    <circle cx="192" cy="200" r="46" fill="#ff9eb8" stroke-width="7.5"/>
    <circle cx="190" cy="202" r="28" fill="#ffe4ec" stroke-width="4.5"/>
    <!-- Button eye & blush & nose -->
    <circle cx="152" cy="276" r="14" fill="${INK}" stroke="none"/>
    <circle cx="147" cy="271" r="5" fill="#ffffff" stroke="none"/>
    <ellipse cx="164" cy="304" rx="14" ry="8" fill="#ff5c8a" stroke="none" opacity="0.45"/>
    <circle cx="102" cy="304" r="14" fill="#e63b6b" stroke-width="5.5"/>
    <!-- Embroidered whiskers -->
    <path d="M122 300 L82 284 M120 314 L78 318 M124 326 L86 346" fill="none" stroke="${INK}" stroke-width="4.5"/>
    `,
  ),

  toy_fish_pillow: wrapSvg(
    `
    <linearGradient id="koiBody" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#fff6e6"/><stop offset="60%" stop-color="#ffe0c2"/><stop offset="100%" stop-color="#f2b88b"/>
    </linearGradient>
    `,
    `
    <!-- Fluffy tail fin -->
    <path d="M342 260 Q416 178 446 210 Q424 256 446 312 Q410 344 342 270 Z" fill="#ff9259" stroke-width="7.5"/>
    <!-- Top & bottom calico fins -->
    <path d="M210 176 Q258 120 314 176 Z" fill="#ff9259" stroke-width="7"/>
    <path d="M228 338 Q268 386 312 338 Z" fill="#ffd166" stroke-width="7"/>
    <!-- Plump koi body -->
    <path d="M72 264 Q98 164 236 164 Q346 164 374 264 Q346 356 236 356 Q98 356 72 264 Z" fill="url(#koiBody)" stroke-width="8"/>
    <!-- Calico koi patches -->
    <path d="M148 174 Q212 162 248 206 Q220 250 166 234 Q134 214 148 174 Z" fill="#ff7f4d" stroke-width="4.5"/>
    <path d="M276 234 Q324 212 346 258 Q330 312 280 296 Q256 270 276 234 Z" fill="#ffd166" stroke-width="4.5"/>
    <path d="M188 286 Q230 274 252 316 Q226 346 184 332 Z" fill="#ff7f4d" stroke-width="4.5"/>
    <!-- Dashed pillow seam -->
    <path d="M96 264 Q122 184 236 184 Q326 184 352 264 Q326 336 236 336 Q122 336 96 264 Z" fill="none" stroke="#c78352" stroke-width="3.5" stroke-dasharray="9 8" opacity="0.7"/>
    <!-- Happy embroidered face -->
    <path d="M120 248 Q134 234 148 248" fill="none" stroke="${INK}" stroke-width="6"/>
    <ellipse cx="136" cy="272" rx="12" ry="7" fill="#ff7c9c" stroke="none" opacity="0.55"/>
    <path d="M88 278 Q106 292 122 282" fill="none" stroke="${INK}" stroke-width="5"/>
    `,
  ),

  toy_laser_orb: wrapSvg(
    `
    <radialGradient id="orbGrad" cx="34%" cy="28%" r="70%">
      <stop offset="0%" stop-color="#e3fbff"/><stop offset="35%" stop-color="#7ce4ff"/><stop offset="72%" stop-color="#9b6cff"/><stop offset="100%" stop-color="#582ca8"/>
    </radialGradient>
    <linearGradient id="cradleGold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#fff4b0"/><stop offset="50%" stop-color="#f7c443"/><stop offset="100%" stop-color="#c48312"/>
    </linearGradient>
    `,
    `
    <!-- Golden pedestal base -->
    <ellipse cx="256" cy="414" rx="112" ry="34" fill="url(#cradleGold)" stroke-width="7.5"/>
    <ellipse cx="256" cy="402" rx="86" ry="22" fill="#8b55d6" stroke-width="5.5"/>
    <!-- Glowing crystal starlight sphere -->
    <circle cx="256" cy="232" r="126" fill="url(#orbGrad)" stroke-width="8"/>
    <!-- Inner nebula swirl & stars -->
    <path d="M168 258 Q232 194 344 218" fill="none" stroke="#ffffff" stroke-width="10" opacity="0.35"/>
    <path d="M188 294 Q256 248 330 278" fill="none" stroke="#ffd8ff" stroke-width="7" opacity="0.4"/>
    <path d="M268 176 L274 192 L290 196 L274 202 L268 218 L262 202 L246 196 L262 192 Z" fill="#fff7b2" stroke="none"/>
    <circle cx="206" cy="238" r="6" fill="#ffffff" stroke="none" opacity="0.85"/>
    <circle cx="304" cy="252" r="5" fill="#fff5ad" stroke="none" opacity="0.9"/>
    <ellipse cx="206" cy="176" rx="28" ry="15" transform="rotate(-32 206 176)" fill="#ffffff" stroke="none" opacity="0.65"/>
    <!-- Ornate golden crescent cradle hugging the orb -->
    <path d="M114 252 Q128 386 256 386 Q384 386 398 252 Q364 344 256 344 Q148 344 114 252 Z" fill="url(#cradleGold)" stroke-width="7.5"/>
    <!-- Center gem on cradle -->
    <path d="M256 348 L272 368 L256 388 L240 368 Z" fill="#ff6b9d" stroke-width="5"/>
    <circle cx="176" cy="348" r="7" fill="#7ce4ff" stroke-width="3.5"/>
    <circle cx="336" cy="348" r="7" fill="#7ce4ff" stroke-width="3.5"/>
    `,
  ),
};

async function main() {
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } });

  for (const [id, svg] of Object.entries(PROPS)) {
    await page.setContent(
      `<!doctype html><html><body style="margin:0;background:transparent;width:1024px;height:1024px;overflow:hidden;">${svg}</body></html>`,
    );
    const outPng = path.join(OUT_DIR, `${id}.png`);
    await page.screenshot({ path: outPng, omitBackground: true });
    console.log('Rendered', id, '->', outPng);
  }

  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
