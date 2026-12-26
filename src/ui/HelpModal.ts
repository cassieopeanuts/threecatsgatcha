import type { Locale } from '../i18n/index.ts';
import { t } from '../i18n/index.ts';

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export interface HelpModalActions {
  onClose: () => void;
  onToggleSound: () => void;
}

export function renderHelpModal(
  container: HTMLElement,
  open: boolean,
  locale: Locale,
  isMuted: boolean,
  actions: HelpModalActions,
): void {
  if (!open) {
    container.innerHTML = '';
    return;
  }

  container.innerHTML = `
    <div class="modal-backdrop" data-testid="help-modal">
      <div class="modal-card modal-card--help" role="dialog" aria-modal="true" aria-label="${escapeHtml(t(locale, 'help.title'))}">
        <h2 class="modal-title">${escapeHtml(t(locale, 'help.title'))}</h2>
        <p class="modal-subtitle">${escapeHtml(t(locale, 'help.subtitle'))}</p>

        <div class="help-sound-row">
          <span class="help-sound-label">${escapeHtml(t(locale, 'help.soundLabel'))}</span>
          <button
            type="button"
            class="help-sound-btn ${isMuted ? 'is-muted' : 'is-on'}"
            data-testid="help-sound-toggle"
          >
            <span aria-hidden="true">${isMuted ? '🔇' : '🔊'}</span>
            <span>${escapeHtml(t(locale, isMuted ? 'hud.soundOff' : 'hud.soundOn'))}</span>
          </button>
        </div>

        <div class="help-tips-list">
          <div class="help-tip-card">
            <div class="help-tip-title">${escapeHtml(t(locale, 'help.tip1.title'))}</div>
            <p class="help-tip-body">${escapeHtml(t(locale, 'help.tip1.body'))}</p>
          </div>
          <div class="help-tip-card">
            <div class="help-tip-title">${escapeHtml(t(locale, 'help.tip2.title'))}</div>
            <p class="help-tip-body">${escapeHtml(t(locale, 'help.tip2.body'))}</p>
          </div>
          <div class="help-tip-card">
            <div class="help-tip-title">${escapeHtml(t(locale, 'help.tip3.title'))}</div>
            <p class="help-tip-body">${escapeHtml(t(locale, 'help.tip3.body'))}</p>
          </div>
          <div class="help-tip-card">
            <div class="help-tip-title">${escapeHtml(t(locale, 'help.tip4.title'))}</div>
            <p class="help-tip-body">${escapeHtml(t(locale, 'help.tip4.body'))}</p>
          </div>
        </div>

        <p class="help-pro-tip">${escapeHtml(t(locale, 'help.proTip'))}</p>

        <button type="button" class="btn-modal btn-primary" data-testid="help-close-btn">
          ${escapeHtml(t(locale, 'modal.close'))}
        </button>
      </div>
    </div>
  `;

  const backdrop = container.querySelector<HTMLElement>('[data-testid="help-modal"]');
  backdrop?.addEventListener('click', (e) => {
    if (e.target === backdrop) {
      actions.onClose();
    }
  });

  container
    .querySelector<HTMLButtonElement>('[data-testid="help-sound-toggle"]')
    ?.addEventListener('click', actions.onToggleSound);

  container
    .querySelector<HTMLButtonElement>('[data-testid="help-close-btn"]')
    ?.addEventListener('click', actions.onClose);
}
