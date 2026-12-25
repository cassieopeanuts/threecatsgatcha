import type {
  SimulatedAdPresentationContext,
  SimulatedAdPresenter,
} from '../ads/simulatedYandexAdapter.ts';
import { CHAR_ASSET_URLS, PAW_ASSET_URLS } from '../assets/catAssets.ts';
import { t, type Locale } from '../i18n/index.ts';

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function createAdOverlayPresenter(
  modalRoot: HTMLElement,
  getLocale: () => Locale,
): SimulatedAdPresenter {
  return (context: SimulatedAdPresentationContext) => {
    const locale = getLocale();
    const isMoves = context.placement === 'extra_moves';
    const titleText = isMoves
      ? t(locale, 'ad.titleMoves', { moves: context.rewardAmount })
      : t(locale, 'ad.titleSpin', { count: context.rewardAmount });

    const companionCharUrl = isMoves ? CHAR_ASSET_URLS.sky : CHAR_ASSET_URLS.sun;
    const companionPawUrl = isMoves ? PAW_ASSET_URLS.sky.front : PAW_ASSET_URLS.sun.front;

    const totalMs = Math.max(0, context.durationMs);
    const startTime = performance.now();

    const overlay = document.createElement('div');
    overlay.className = 'modal-backdrop ad-modal-backdrop';
    overlay.setAttribute('data-testid', 'ad-overlay');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');

    const initialSec = Math.max(1, Math.ceil(totalMs / 1000));
    overlay.innerHTML = `
      <div class="modal-card ad-modal-card">
        <div class="ad-top-bar">
          <span class="ad-provider-pill">
            <span class="ad-provider-dot" aria-hidden="true">Y</span>
            <span>${escapeHtml(t(locale, 'ad.provider'))}</span>
          </span>
        </div>

        <div class="ad-stage">
          <div class="ad-video-sim">
            <div class="ad-companion-stage">
              <img class="ad-companion-char" src="${companionCharUrl}" alt="" />
              <img class="ad-companion-paw" src="${companionPawUrl}" alt="" width="34" height="34" />
            </div>
            <div class="ad-title">${escapeHtml(titleText)}</div>
          </div>
          <div class="ad-progress-track">
            <div class="ad-progress-fill" style="width: 0%"></div>
          </div>
          <div class="ad-countdown-text">
            ${escapeHtml(t(locale, 'ad.watching', { seconds: initialSec }))}
          </div>
        </div>

        <div class="ad-actions">
          <button
            type="button"
            class="btn-secondary ad-close-early-btn"
            data-testid="ad-close-early"
          >
            ${escapeHtml(t(locale, 'ad.skipEarly'))}
          </button>
        </div>
      </div>
    `;

    modalRoot.appendChild(overlay);

    const progressFill = overlay.querySelector<HTMLDivElement>('.ad-progress-fill');
    const countdownEl = overlay.querySelector<HTMLDivElement>('.ad-countdown-text');
    const closeEarlyBtn = overlay.querySelector<HTMLButtonElement>(
      '[data-testid="ad-close-early"]',
    );

    let disposed = false;
    let rafId: number | null = null;
    let completeTimerId: number | null = null;

    const handleCloseEarly = (): void => {
      if (disposed) return;
      context.closeEarly();
    };

    closeEarlyBtn?.addEventListener('click', handleCloseEarly);

    const updateProgress = (): void => {
      if (disposed) return;
      const elapsed = performance.now() - startTime;
      const ratio = totalMs > 0 ? Math.min(1, elapsed / totalMs) : 1;
      if (progressFill) {
        progressFill.style.width = `${Math.round(ratio * 100)}%`;
      }
      if (countdownEl) {
        const remainingMs = Math.max(0, totalMs - elapsed);
        if (remainingMs <= 0) {
          countdownEl.textContent = t(getLocale(), 'ad.readyToClaim');
        } else {
          const seconds = Math.max(1, Math.ceil(remainingMs / 1000));
          countdownEl.textContent = t(getLocale(), 'ad.watching', { seconds });
        }
      }
      if (ratio < 1) {
        rafId = window.requestAnimationFrame(updateProgress);
      }
    };

    if (totalMs <= 0) {
      if (progressFill) progressFill.style.width = '100%';
      if (countdownEl) countdownEl.textContent = t(locale, 'ad.readyToClaim');
      completeTimerId = window.setTimeout(() => {
        if (!disposed) context.complete();
      }, 0);
    } else {
      rafId = window.requestAnimationFrame(updateProgress);
      completeTimerId = window.setTimeout(() => {
        if (!disposed) context.complete();
      }, totalMs);
    }

    return () => {
      disposed = true;
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (completeTimerId !== null) {
        window.clearTimeout(completeTimerId);
        completeTimerId = null;
      }
      closeEarlyBtn?.removeEventListener('click', handleCloseEarly);
      overlay.remove();
    };
  };
}
