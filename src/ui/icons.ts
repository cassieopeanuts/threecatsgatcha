/**
 * Cohesive hand-crafted cozy storybook SVG icons (warm brown ink #5a3119,
 * soft pastel fills, zero OS emojis).
 */

export type CozyIconName =
  | 'navPlay'
  | 'navGacha'
  | 'navHome'
  | 'navCollection'
  | 'fish'
  | 'star'
  | 'paw'
  | 'lock'
  | 'check'
  | 'hint'
  | 'shuffle'
  | 'restart'
  | 'help'
  | 'playAd'
  | 'sparkle'
  | 'target'
  | 'bolt'
  | 'ticket'
  | 'plus'
  | 'furniture'
  | 'scratcher'
  | 'toy'
  | 'machine'
  | 'wheel'
  | 'crown'
  | 'book'
  | 'menu'
  | 'close'
  | 'soundOn'
  | 'soundOff'
  | 'globe';

const INK = '#5A3119';

const ICON_SVG: Record<CozyIconName, string> = {
  navPlay: `<svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <circle cx="16" cy="17" r="13" fill="#FFF1DF" stroke="${INK}" stroke-width="2"/>
    <ellipse cx="16" cy="20.2" rx="5.6" ry="4.4" fill="#FF9AB5" stroke="${INK}" stroke-width="1.8"/>
    <ellipse cx="9.6" cy="14" rx="2.3" ry="3" transform="rotate(-18 9.6 14)" fill="#FFD56B" stroke="${INK}" stroke-width="1.7"/>
    <ellipse cx="13.7" cy="11" rx="2.1" ry="2.9" transform="rotate(-6 13.7 11)" fill="#8BE5C5" stroke="${INK}" stroke-width="1.7"/>
    <ellipse cx="18.3" cy="11" rx="2.1" ry="2.9" transform="rotate(6 18.3 11)" fill="#86C5FF" stroke="${INK}" stroke-width="1.7"/>
    <ellipse cx="22.4" cy="14" rx="2.3" ry="3" transform="rotate(18 22.4 14)" fill="#CBA0FF" stroke="${INK}" stroke-width="1.7"/>
    <path d="M13.5 18.6c.7-.6 1.7-.7 2.5-.3" stroke="#FFF8F8" stroke-width="1.4" stroke-linecap="round"/>
  </svg>`,

  navGacha: `<svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M8 15c0-5 3.6-9 8-9s8 4 8 9" fill="#E8F6FF" stroke="${INK}" stroke-width="2"/>
    <path d="M8 15h16v3.5c0 4.4-3.6 8-8 8s-8-3.6-8-8V15z" fill="#FFB2C8" stroke="${INK}" stroke-width="2"/>
    <rect x="7" y="13.5" width="18" height="3.2" rx="1.6" fill="#FFE39E" stroke="${INK}" stroke-width="1.7"/>
    <circle cx="16" cy="20.6" r="2.2" fill="#FFF7F9" stroke="${INK}" stroke-width="1.5"/>
    <circle cx="12.5" cy="10.4" r="2.2" fill="#FFC2D6" stroke="${INK}" stroke-width="1.3"/>
    <circle cx="18.2" cy="9.6" r="2.1" fill="#A9DEFF" stroke="${INK}" stroke-width="1.3"/>
    <circle cx="15.4" cy="11.9" r="1.8" fill="#D6B5FF" stroke="${INK}" stroke-width="1.2"/>
    <path d="M10.5 10.6c.4-1.5 1.4-2.6 2.8-3.2" stroke="#FFFFFF" stroke-width="1.5" stroke-linecap="round"/>
  </svg>`,

  navHome: `<svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M6.5 15.5L16 7.5l9.5 8v10a2.5 2.5 0 0 1-2.5 2.5H9a2.5 2.5 0 0 1-2.5-2.5v-10z" fill="#FFF0D9" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
    <path d="M4.5 16L16 6l11.5 10" stroke="#E08B7B" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M4.5 16L16 6l11.5 10" stroke="${INK}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M12.5 28v-6.5a3.5 3.5 0 0 1 7 0V28" fill="#D89866" stroke="${INK}" stroke-width="1.8"/>
    <circle cx="16" cy="14" r="2.2" fill="#FFABC2" stroke="${INK}" stroke-width="1.3"/>
  </svg>`,

  navCollection: `<svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M8.5 14L9.2 8.2l5 3.5h3.6l5-3.5L23.5 14c1.6 1.8 2.3 3.7 2.3 5.8 0 4.8-4.4 8.2-9.8 8.2S6.2 24.6 6.2 19.8c0-2.1.7-4 2.3-5.8z" fill="#FFE8CE" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
    <path d="M10.4 10.6l.3 2.5 2.2-1.1" fill="#FFB2C8"/>
    <path d="M21.6 10.6l-.3 2.5-2.2-1.1" fill="#FFB2C8"/>
    <path d="M12.5 8.8L13.7 5l2.3 2.4L18.3 5l1.2 3.8h-7z" fill="#FFD152" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/>
    <circle cx="12.5" cy="19.2" r="1.5" fill="${INK}"/>
    <circle cx="19.5" cy="19.2" r="1.5" fill="${INK}"/>
    <path d="M14.7 21.7L16 22.8l1.3-1.1" fill="#F08A9F" stroke="${INK}" stroke-width="1.1" stroke-linejoin="round"/>
    <circle cx="9.6" cy="21.5" r="1.8" fill="#FFB5C6" opacity="0.7"/>
    <circle cx="22.4" cy="21.5" r="1.8" fill="#FFB5C6" opacity="0.7"/>
  </svg>`,

  fish: `<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M18.2 12c-1.8 3.6-5.2 5.4-8.9 5.1L4.5 20l1.1-4.8c-1.2-.9-2-2-2-3.2s.8-2.3 2-3.2L4.5 4l4.8 2.9c3.7-.3 7.1 1.5 8.9 5.1z" fill="#7EC8F2" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M16 12.2c-1 1.9-3 3.2-5.4 3.4-1.3-.9-1.9-2.2-1.9-3.6 0-1.4.6-2.7 1.9-3.6 2.4.2 4.4 1.5 5.4 3.8z" fill="#C7ECFF"/>
    <circle cx="14.2" cy="10.8" r="1.2" fill="${INK}"/>
    <circle cx="14.5" cy="10.5" r="0.4" fill="#FFFFFF"/>
  </svg>`,

  star: `<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M12 2.8l2.7 5.5 6.1.9-4.4 4.3 1 6.1L12 16.7l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 2.8z" fill="#FFD352" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round"/>
    <path d="M12 5.5l1.6 3.5 3.6.5" stroke="#FFF9D6" stroke-width="1.4" stroke-linecap="round"/>
  </svg>`,

  paw: `<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <ellipse cx="12" cy="15.4" rx="5.2" ry="4.2" fill="#F2B8B5" stroke="${INK}" stroke-width="1.6"/>
    <ellipse cx="6.2" cy="9.9" rx="2" ry="2.6" transform="rotate(-18 6.2 9.9)" fill="#F2B8B5" stroke="${INK}" stroke-width="1.4"/>
    <ellipse cx="9.8" cy="7.2" rx="1.9" ry="2.5" transform="rotate(-6 9.8 7.2)" fill="#F2B8B5" stroke="${INK}" stroke-width="1.4"/>
    <ellipse cx="14.2" cy="7.2" rx="1.9" ry="2.5" transform="rotate(6 14.2 7.2)" fill="#F2B8B5" stroke="${INK}" stroke-width="1.4"/>
    <ellipse cx="17.8" cy="9.9" rx="2" ry="2.6" transform="rotate(18 17.8 9.9)" fill="#F2B8B5" stroke="${INK}" stroke-width="1.4"/>
  </svg>`,

  lock: `<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>
    <rect x="5.5" y="10.2" width="13" height="10" rx="3" fill="#E8C69D" stroke="${INK}" stroke-width="1.8"/>
    <circle cx="12" cy="14.8" r="1.4" fill="${INK}"/>
  </svg>`,

  check: `<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M5.5 12.6l4.2 4.3 8.8-9.2" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`,

  hint: `<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M9.5 17.5h5M10.2 20h3.6" stroke="${INK}" stroke-width="1.8" stroke-linecap="round"/>
    <path d="M12 3.8a6 6 0 0 0-3.7 10.7c.7.6 1.2 1.4 1.3 2.3h4.8c.1-.9.6-1.7 1.3-2.3A6 6 0 0 0 12 3.8z" fill="#FFE680" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round"/>
    <path d="M10.2 8.2a2.5 2.5 0 0 1 2.2-1.5" stroke="#FFFFFF" stroke-width="1.5" stroke-linecap="round"/>
  </svg>`,

  shuffle: `<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M4 8h3.5l8.5 8H20M17.5 13.5L20 16l-2.5 2.5M4 16h3.5l2.2-2.1M14.3 10.1L16 8h4M17.5 5.5L20 8l-2.5 2.5" stroke="${INK}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`,

  restart: `<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M6.2 9.2A7 7 0 1 1 5.5 14" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>
    <path d="M5.5 5.2v4.3h4.3" stroke="${INK}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`,

  help: `<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M9.4 9.2a2.8 2.8 0 1 1 4.2 2.4c-.9.5-1.6 1.1-1.6 2.3v.6" stroke="${INK}" stroke-width="2.1" stroke-linecap="round"/>
    <circle cx="12" cy="18.1" r="1.2" fill="${INK}"/>
  </svg>`,

  playAd: `<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <rect x="2.8" y="5.2" width="18.4" height="13.6" rx="4" fill="#3B2118" stroke="#3B2118" stroke-width="1.2"/>
    <path d="M10 8.8l6.2 3.2L10 15.2V8.8z" fill="#FFDD44" stroke="#FFDD44" stroke-width="0.9" stroke-linejoin="round"/>
  </svg>`,

  sparkle: `<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2L12 3z" fill="#FFD966" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/>
  </svg>`,

  target: `<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <circle cx="12" cy="12" r="8.2" fill="#FFF0F4" stroke="${INK}" stroke-width="1.7"/>
    <circle cx="12" cy="12" r="4.6" fill="#FF9BB8" stroke="${INK}" stroke-width="1.5"/>
    <circle cx="12" cy="12" r="1.6" fill="#FFFFFF" stroke="${INK}" stroke-width="1.2"/>
  </svg>`,

  bolt: `<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M13.6 3L6 13.4h5.3L10.4 21l7.6-10.4h-5.3L13.6 3z" fill="#FFE066" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>
  </svg>`,

  ticket: `<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M3.5 8.2A2.2 2.2 0 0 1 5.7 6h12.6a2.2 2.2 0 0 1 2.2 2.2v1.6a2.2 2.2 0 0 0 0 4.4v1.6a2.2 2.2 0 0 1-2.2 2.2H5.7a2.2 2.2 0 0 1-2.2-2.2v-1.6a2.2 2.2 0 0 0 0-4.4V8.2z" fill="#FFE6A8" stroke="${INK}" stroke-width="1.6"/>
    <path d="M14.5 6.5v11" stroke="${INK}" stroke-width="1.3" stroke-dasharray="2 2"/>
  </svg>`,

  plus: `<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M12 6v12M6 12h12" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>
  </svg>`,

  furniture: `<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M5 12V9.5A2.5 2.5 0 0 1 7.5 7h9A2.5 2.5 0 0 1 19 9.5V12" fill="#F9C5D2" stroke="${INK}" stroke-width="1.6"/>
    <rect x="3.5" y="11" width="17" height="6.2" rx="2.2" fill="#FF9EB6" stroke="${INK}" stroke-width="1.6"/>
    <path d="M6.5 17.2v2.2M17.5 17.2v2.2" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>
  </svg>`,

  scratcher: `<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <rect x="5" y="17.5" width="14" height="3.2" rx="1.6" fill="#D49C6E" stroke="${INK}" stroke-width="1.6"/>
    <rect x="9.5" y="7.5" width="5" height="10" rx="1.4" fill="#F3D9B1" stroke="${INK}" stroke-width="1.6"/>
    <path d="M9.5 10.5h5M9.5 13.5h5" stroke="${INK}" stroke-width="1.3"/>
    <rect x="7" y="4" width="10" height="3.8" rx="1.6" fill="#E8A5B8" stroke="${INK}" stroke-width="1.6"/>
  </svg>`,

  toy: `<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <circle cx="11.5" cy="12.5" r="7" fill="#B5E8D5" stroke="${INK}" stroke-width="1.7"/>
    <path d="M6.2 10c3.6-.5 7.4 1.3 10.4 4.2M7.5 16c2.6-2.4 5.2-4.6 8.6-6.2M17.5 16.5c1.8.8 3.2.2 3.5-1" stroke="${INK}" stroke-width="1.4" stroke-linecap="round"/>
  </svg>`,

  machine: `<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M7.5 9.8C7.5 6.4 9.5 4 12 4s4.5 2.4 4.5 5.8" fill="#E8F6FF" stroke="${INK}" stroke-width="1.6"/>
    <rect x="6" y="9.8" width="12" height="10.2" rx="3" fill="#F7C5A8" stroke="${INK}" stroke-width="1.6"/>
    <circle cx="12" cy="14" r="2.2" fill="#FFE080" stroke="${INK}" stroke-width="1.3"/>
    <rect x="9.8" y="17.2" width="4.4" height="2.8" rx="1" fill="#8D5538"/>
  </svg>`,

  wheel: `<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <circle cx="12" cy="12" r="8.2" fill="#FFF0D8" stroke="${INK}" stroke-width="1.7"/>
    <path d="M12 3.8v16.4M3.8 12h16.4M6.2 6.2l11.6 11.6M17.8 6.2L6.2 17.8" stroke="${INK}" stroke-width="1.2"/>
    <circle cx="12" cy="12" r="2.6" fill="#FF9EB6" stroke="${INK}" stroke-width="1.4"/>
  </svg>`,

  crown: `<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M4.5 17.5L3.5 8l5 4.2L12 6.2l3.5 6 5-4.2-1 9.5H4.5z" fill="#FFD352" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round"/>
    <circle cx="12" cy="14.2" r="1.4" fill="#F06A8A"/>
  </svg>`,

  book: `<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M4.5 6.5c2.2-.8 5-.5 7.5 1.2 2.5-1.7 5.3-2 7.5-1.2v11.8c-2.2-.8-5-.5-7.5 1.2-2.5-1.7-5.3-2-7.5-1.2V6.5z" fill="#FFF4DE" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M12 7.7v11.8" stroke="${INK}" stroke-width="1.4"/>
  </svg>`,

  menu: `<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M5 7h14M5 12h14M5 17h14" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>
  </svg>`,

  close: `<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>
  </svg>`,

  soundOn: `<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M4.5 9.5h3.8l4.9-4.1v13.2l-4.9-4.1H4.5a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1z" fill="#FFE08C" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round"/>
    <path d="M16.2 8.8a4.6 4.6 0 0 1 0 6.4M18.8 6.4a7.8 7.8 0 0 1 0 11.2" stroke="${INK}" stroke-width="1.8" stroke-linecap="round"/>
  </svg>`,

  soundOff: `<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M4.5 9.5h3.8l4.9-4.1v13.2l-4.9-4.1H4.5a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1z" fill="#E8D8CA" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round"/>
    <path d="M16.2 9.2l4.4 5.6M20.6 9.2l-4.4 5.6" stroke="#B53852" stroke-width="2" stroke-linecap="round"/>
  </svg>`,

  globe: `<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <circle cx="12" cy="12" r="8.2" fill="#E7F4FF" stroke="${INK}" stroke-width="1.7"/>
    <ellipse cx="12" cy="12" rx="3.8" ry="8.2" stroke="${INK}" stroke-width="1.4"/>
    <path d="M4.3 9.5h15.4M4.3 14.5h15.4" stroke="${INK}" stroke-width="1.4"/>
  </svg>`,
};

let ribbonBannerCounter = 0;

export function icon(name: CozyIconName, size = 16, className = ''): string {
  const cls = className ? `cozy-ico ${className}` : 'cozy-ico';
  return `<span class="${cls}" style="width:${size}px;height:${size}px" aria-hidden="true">${ICON_SVG[name]}</span>`;
}

/**
 * Sculpted storybook wooden/blush ribbon banner with pointed cat ears & paw flourishes.
 * Replaces boxy CSS borders & emoji paws with authentic illustrated chrome.
 */
export function renderCozyRibbonBanner(
  text: string,
  variant: 'gacha' | 'home' | 'wood' = 'wood',
): string {
  const palette =
    variant === 'gacha'
      ? {
          ribbonTop: '#FFD6E3',
          ribbonBot: '#F29EB8',
          tail: '#DE7F9D',
          earInner: '#FFEDF2',
          stroke: '#9B4D64',
          textColor: '#562231',
          paw: '#A84E68',
        }
      : variant === 'home'
        ? {
            ribbonTop: '#FFE7C9',
            ribbonBot: '#EAB987',
            tail: '#C88D58',
            earInner: '#FFD9D2',
            stroke: '#7E4A24',
            textColor: '#4E2914',
            paw: '#8C532B',
          }
        : {
            ribbonTop: '#FAE4C6',
            ribbonBot: '#E5B784',
            tail: '#C28955',
            earInner: '#FFD5D2',
            stroke: '#7A4722',
            textColor: '#4B2713',
            paw: '#8B542C',
          };

  const safeText = text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

  ribbonBannerCounter += 1;
  const gradId = `cbGrad_${variant}_${ribbonBannerCounter}`;
  const isLong = text.length > 13;

  return `
    <div class="cozy-svg-banner cozy-svg-banner--${variant} ${isLong ? 'is-long-title' : ''}">
      <svg class="cozy-svg-banner-bg" viewBox="0 0 296 68" fill="none" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
        <defs>
          <linearGradient id="${gradId}" x1="0" y1="16" x2="0" y2="56" gradientUnits="userSpaceOnUse">
            <stop offset="0" stop-color="${palette.ribbonTop}"/>
            <stop offset="1" stop-color="${palette.ribbonBot}"/>
          </linearGradient>
        </defs>
        <!-- Folded ribbon tails -->
        <path d="M10 32L44 32L38 56L6 52L16 42L10 32Z" fill="${palette.tail}" stroke="${palette.stroke}" stroke-width="2.4" stroke-linejoin="round"/>
        <path d="M286 32L252 32L258 56L290 52L280 42L286 32Z" fill="${palette.tail}" stroke="${palette.stroke}" stroke-width="2.4" stroke-linejoin="round"/>
        <!-- Pointed cat ears rising from crest -->
        <path d="M92 22L100 4L122 18Z" fill="url(#${gradId})" stroke="${palette.stroke}" stroke-width="2.6" stroke-linejoin="round"/>
        <path d="M100 18L103 10L114 18Z" fill="${palette.earInner}"/>
        <path d="M204 22L196 4L174 18Z" fill="url(#${gradId})" stroke="${palette.stroke}" stroke-width="2.6" stroke-linejoin="round"/>
        <path d="M196 18L193 10L182 18Z" fill="${palette.earInner}"/>
        <!-- Main sculpted wood/ribbon plaque -->
        <rect x="34" y="16" width="228" height="39" rx="19.5" fill="${palette.stroke}" transform="translate(0,3)" opacity="0.28"/>
        <rect x="34" y="16" width="228" height="39" rx="19.5" fill="url(#${gradId})" stroke="${palette.stroke}" stroke-width="2.8"/>
        <rect x="40" y="21" width="216" height="29" rx="14.5" stroke="#FFFFFF" stroke-opacity="0.55" stroke-width="1.5" stroke-dasharray="4 3"/>
        <!-- Left & right tiny painted paw stamps -->
        <g fill="${palette.paw}" opacity="0.72">
          <circle cx="53" cy="38" r="3.1"/>
          <circle cx="49" cy="32.8" r="1.4"/>
          <circle cx="53" cy="31.3" r="1.4"/>
          <circle cx="57" cy="32.8" r="1.4"/>
          <circle cx="243" cy="38" r="3.1"/>
          <circle cx="239" cy="32.8" r="1.4"/>
          <circle cx="243" cy="31.3" r="1.4"/>
          <circle cx="247" cy="32.8" r="1.4"/>
        </g>
        <!-- Specular rim highlight -->
        <path d="M64 20.5H232" stroke="#FFFFFF" stroke-opacity="0.75" stroke-width="2" stroke-linecap="round"/>
      </svg>
      <span class="cozy-svg-banner-text" style="color:${palette.textColor}">${safeText}</span>
    </div>
  `;
}
