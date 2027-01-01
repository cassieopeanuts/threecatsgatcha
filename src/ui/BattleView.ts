import { getCatAssets } from '../assets/catAssets.ts';
import {
  createBattleState,
  executeBattleSkill,
  getActorById,
  getLivingActors,
  getValidTargetsForSkill,
  isSkillUsable,
  stepEnemyTurn,
  swapPartyRanks,
} from '../battle/engine.ts';
import type {
  BattleActionResult,
  BattleActorState,
  BattleSkill,
  BattleState,
  BiomeEncounterDef,
} from '../battle/types.ts';
import { createRng, type Rng } from '../core/rng.ts';
import type { GameSnapshot } from '../core/types.ts';
import { CAT_BY_ID, CAT_CATALOG } from '../gacha/catalog.ts';
import { t, type Locale } from '../i18n/index.ts';
import { BattleScene3D } from '../render3d/BattleScene3D.ts';
import type { SharedSecondaryStage3D } from '../render3d/stageManager.ts';

export interface BattleViewMountOptions {
  container: HTMLElement;
  biomeIndex: number;
  snapshot: GameSnapshot;
  stage?: SharedSecondaryStage3D;
  battleScene?: BattleScene3D;
  rng?: Rng;
  onTeamChange?: (catIds: string[]) => void;
  onVictory: (
    biomeIndex: number,
    rewards: BiomeEncounterDef['rewards'],
  ) => void;
  onClose: () => void;
  onRetry?: () => void;
}

export interface BattleViewRenderModel {
  state: BattleState;
  locale: Locale;
  snapshot: GameSnapshot;
  selectedSkillId: string | null;
  canEditTeam: boolean;
  isBusy: boolean;
  popups: BattleFloatingPopup[];
  rewardsClaimed: boolean;
}

export interface BattleViewRenderCallbacks {
  onSelectSkill: (skillId: string) => void;
  onTargetActor: (actorId: string) => void;
  onSwapRank: (actorId: string, delta: -1 | 1) => void;
  onToggleTeamCat: (catId: string) => void;
  onRetreat: () => void;
  onRetry: () => void;
  onClaimVictory: () => void;
}

export interface BattleFloatingPopup {
  id: number;
  actorId: string;
  text: string;
  tone: 'damage' | 'crit' | 'heal' | 'stress' | 'resolve';
}

export interface BattleViewHandle {
  getState: () => BattleState;
  unmount: () => void;
  rerender: () => void;
}

const STYLE_ELEMENT_ID = 'battle-view-styles';

function ensureBattleViewStyles(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById(STYLE_ELEMENT_ID)) return;

  const style = document.createElement('style');
  style.id = STYLE_ELEMENT_ID;
  style.textContent = `
    .battle-modal-overlay {
      position: fixed;
      inset: 0;
      z-index: 95;
      display: flex;
      flex-direction: column;
      background: linear-gradient(180deg, #16101e 0%, #1c1626 55%, #120d19 100%);
      color: #fff6ea;
      font-family: inherit;
      overflow: hidden;
      padding: max(env(safe-area-inset-top), 6px) 8px max(env(safe-area-inset-bottom), 8px);
      gap: 6px;
    }

    .battle-topbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding: 6px 8px;
      border-radius: 14px;
      background: rgba(25, 19, 36, 0.92);
      border: 1.5px solid rgba(255, 224, 160, 0.28);
      flex-shrink: 0;
    }

    .battle-title-block {
      min-width: 0;
      flex: 1;
    }

    .battle-title {
      margin: 0;
      font-size: 13px;
      font-weight: 900;
      color: #ffe29e;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .battle-subtitle {
      font-size: 10px;
      font-weight: 700;
      color: rgba(255, 240, 220, 0.72);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .battle-round-pill {
      padding: 4px 8px;
      border-radius: 999px;
      background: rgba(255, 206, 86, 0.18);
      border: 1px solid rgba(255, 206, 86, 0.45);
      color: #ffd970;
      font-size: 11px;
      font-weight: 900;
      flex-shrink: 0;
    }

    .battle-retreat-btn {
      padding: 5px 10px;
      border-radius: 12px;
      font-size: 11px;
      font-weight: 800;
      background: linear-gradient(180deg, #ff7f6e 0%, #c93b2e 100%);
      color: #fff;
      border: 1.5px solid rgba(255, 255, 255, 0.42);
      flex-shrink: 0;
    }

    .battle-queue-strip {
      display: flex;
      align-items: center;
      gap: 4px;
      overflow-x: auto;
      scrollbar-width: none;
      padding: 2px 2px;
      flex-shrink: 0;
    }
    .battle-queue-strip::-webkit-scrollbar { display: none; }

    .battle-queue-chip {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 3px 7px;
      border-radius: 999px;
      font-size: 10px;
      font-weight: 800;
      background: rgba(255, 255, 255, 0.08);
      border: 1px solid rgba(255, 255, 255, 0.16);
      white-space: nowrap;
      flex-shrink: 0;
    }
    .battle-queue-chip.is-player { border-color: rgba(77, 232, 165, 0.45); color: #b9f7dc; }
    .battle-queue-chip.is-enemy { border-color: rgba(255, 107, 123, 0.45); color: #ffc2c9; }
    .battle-queue-chip.is-active {
      background: rgba(255, 217, 94, 0.25);
      border-color: #ffd95e;
      color: #fff8dc;
      transform: scale(1.03);
    }

    .battle-stage-wrap {
      position: relative;
      height: 196px;
      min-height: 165px;
      border-radius: 16px;
      overflow: hidden;
      border: 1.5px solid rgba(255, 224, 160, 0.24);
      background: #140f1d;
      flex-shrink: 0;
    }

    .battle-stage-host {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
    }

    .battle-arena-status {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px;
      flex: 1;
      min-height: 0;
      overflow-y: auto;
      scrollbar-width: none;
    }
    .battle-arena-status::-webkit-scrollbar { display: none; }

    .battle-side-col {
      display: flex;
      flex-direction: column;
      gap: 5px;
      min-width: 0;
    }

    .battle-actor-card {
      position: relative;
      display: flex;
      flex-direction: column;
      gap: 3px;
      padding: 6px 7px;
      border-radius: 12px;
      background: rgba(34, 27, 48, 0.92);
      border: 1.5px solid rgba(255, 255, 255, 0.14);
      text-align: left;
      color: inherit;
      transition: transform 90ms ease, border-color 120ms ease, box-shadow 120ms ease;
    }

    .battle-actor-card.is-player { border-color: rgba(77, 232, 165, 0.35); }
    .battle-actor-card.is-enemy { border-color: rgba(255, 114, 134, 0.35); }
    .battle-actor-card.is-boss {
      border-color: rgba(255, 206, 86, 0.72);
      background: linear-gradient(180deg, rgba(58, 30, 52, 0.96) 0%, rgba(36, 18, 36, 0.96) 100%);
    }
    .battle-actor-card.is-active {
      box-shadow: 0 0 0 2px #ffd95e;
    }
    .battle-actor-card.is-valid-target {
      border-color: #ffd95e;
      box-shadow: 0 0 12px rgba(255, 217, 94, 0.52);
      cursor: pointer;
    }
    .battle-actor-card.is-dead {
      opacity: 0.42;
      filter: grayscale(0.75);
    }

    .battle-actor-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 4px;
      font-size: 11px;
      font-weight: 800;
    }

    .battle-actor-name {
      display: flex;
      align-items: center;
      gap: 4px;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .battle-rank-badge {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 17px;
      height: 17px;
      border-radius: 5px;
      font-size: 10px;
      font-weight: 900;
      background: rgba(255, 255, 255, 0.14);
      flex-shrink: 0;
    }

    .battle-resolve-tag {
      font-size: 9px;
      font-weight: 900;
      padding: 1px 5px;
      border-radius: 999px;
      text-transform: uppercase;
      flex-shrink: 0;
    }
    .battle-resolve-tag.is-heroic { background: #30c98e; color: #0b2419; }
    .battle-resolve-tag.is-rattled { background: #ff6b7b; color: #2b0810; }

    .battle-bar-track {
      position: relative;
      height: 7px;
      border-radius: 999px;
      background: rgba(0, 0, 0, 0.45);
      overflow: hidden;
    }

    .battle-bar-fill-hp {
      height: 100%;
      border-radius: 999px;
      background: linear-gradient(90deg, #32d98a 0%, #68f0ad 100%);
      transition: width 180ms ease;
    }
    .battle-actor-card.is-enemy .battle-bar-fill-hp {
      background: linear-gradient(90deg, #e84863 0%, #ff8296 100%);
    }

    .battle-bar-fill-stress {
      height: 100%;
      border-radius: 999px;
      background: linear-gradient(90deg, #8b68ff 0%, #d49bff 100%);
      transition: width 180ms ease;
    }

    .battle-bars-meta {
      display: flex;
      justify-content: space-between;
      font-size: 9.5px;
      font-weight: 700;
      color: rgba(255, 245, 232, 0.78);
    }

    .battle-rank-swap-row {
      display: flex;
      justify-content: flex-end;
      gap: 4px;
      margin-top: 1px;
    }

    .battle-swap-mini-btn {
      padding: 1px 6px;
      border-radius: 6px;
      font-size: 10px;
      font-weight: 900;
      background: rgba(255, 255, 255, 0.14);
      color: #fff;
    }

    .battle-popup {
      position: absolute;
      right: 6px;
      top: -6px;
      padding: 2px 6px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 900;
      pointer-events: none;
      animation: battlePopupFloat 900ms ease forwards;
      z-index: 5;
      text-shadow: 0 1px 2px rgba(0,0,0,0.65);
    }
    .battle-popup.tone-damage { background: #e84863; color: #fff; }
    .battle-popup.tone-crit { background: #ffd43b; color: #2b1804; }
    .battle-popup.tone-heal { background: #2ed48c; color: #092619; }
    .battle-popup.tone-stress { background: #8f5cff; color: #fff; }
    .battle-popup.tone-resolve { background: #fff0b8; color: #361d04; }

    @keyframes battlePopupFloat {
      0% { opacity: 0; transform: translateY(6px) scale(0.9); }
      20% { opacity: 1; transform: translateY(-2px) scale(1.06); }
      100% { opacity: 0; transform: translateY(-18px) scale(0.98); }
    }

    .battle-team-strip {
      display: flex;
      align-items: center;
      gap: 5px;
      overflow-x: auto;
      scrollbar-width: none;
      padding: 4px 6px;
      border-radius: 12px;
      background: rgba(28, 21, 40, 0.9);
      border: 1px solid rgba(255, 255, 255, 0.14);
      flex-shrink: 0;
    }
    .battle-team-strip::-webkit-scrollbar { display: none; }

    .battle-team-chip {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 3px 7px;
      border-radius: 999px;
      font-size: 10px;
      font-weight: 800;
      background: rgba(255, 255, 255, 0.08);
      border: 1px solid rgba(255, 255, 255, 0.18);
      color: #f4ecff;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .battle-team-chip.is-selected {
      background: rgba(48, 201, 142, 0.25);
      border-color: #30c98e;
      color: #d6fff0;
    }

    .battle-log-line {
      font-size: 10.5px;
      font-weight: 700;
      color: rgba(255, 240, 220, 0.85);
      background: rgba(20, 15, 28, 0.82);
      border-radius: 10px;
      padding: 4px 8px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      flex-shrink: 0;
    }

    .battle-skill-dock {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 6px;
      flex-shrink: 0;
    }

    .battle-skill-btn {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 2px;
      padding: 7px 8px;
      border-radius: 13px;
      background: linear-gradient(180deg, #35294a 0%, #261d38 100%);
      border: 1.5px solid rgba(255, 255, 255, 0.2);
      color: #fff6ea;
      text-align: left;
      min-height: 54px;
    }
    .battle-skill-btn.is-selected {
      border-color: #ffd95e;
      background: linear-gradient(180deg, #4b3969 0%, #34254f 100%);
      box-shadow: 0 0 0 1.5px rgba(255, 217, 94, 0.6);
    }
    .battle-skill-btn:disabled {
      opacity: 0.42;
      filter: grayscale(0.6);
    }

    .battle-skill-top {
      display: flex;
      width: 100%;
      align-items: center;
      justify-content: space-between;
      gap: 4px;
      font-size: 11px;
      font-weight: 900;
    }

    .battle-skill-meta {
      font-size: 9.5px;
      font-weight: 700;
      color: rgba(255, 236, 209, 0.72);
    }

    .battle-cd-badge {
      padding: 1px 5px;
      border-radius: 999px;
      font-size: 9px;
      font-weight: 900;
      background: rgba(255, 107, 123, 0.3);
      color: #ffd2d8;
    }

    .battle-outcome-banner {
      position: absolute;
      inset: 0;
      z-index: 20;
      display: flex;
      align-items: center;
      justify-content: center;
      background: rgba(12, 8, 20, 0.8);
      backdrop-filter: blur(4px);
      padding: 16px;
    }

    .battle-outcome-card {
      width: 100%;
      max-width: 340px;
      border-radius: 20px;
      padding: 18px 16px;
      background: linear-gradient(180deg, #2d2140 0%, #1d152b 100%);
      border: 2px solid rgba(255, 224, 150, 0.45);
      text-align: center;
      display: flex;
      flex-direction: column;
      gap: 10px;
      box-shadow: 0 18px 40px rgba(0, 0, 0, 0.55);
    }

    .battle-outcome-title {
      margin: 0;
      font-size: 20px;
      font-weight: 900;
      color: #ffe29e;
    }

    .battle-outcome-rewards {
      display: flex;
      justify-content: center;
      flex-wrap: wrap;
      gap: 6px;
      font-size: 12px;
      font-weight: 800;
    }

    .battle-reward-pill {
      padding: 4px 10px;
      border-radius: 999px;
      background: rgba(255, 217, 94, 0.18);
      border: 1px solid rgba(255, 217, 94, 0.45);
      color: #ffe7a1;
    }

    .battle-outcome-actions {
      display: flex;
      flex-direction: column;
      gap: 8px;
      margin-top: 4px;
    }
  `;
  document.head.appendChild(style);
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function rankListText(ranks: readonly number[]): string {
  return ranks.join('·');
}

function renderActorCard(
  actor: BattleActorState,
  model: BattleViewRenderModel,
  validTargetIds: Set<string>,
  canSwapPlayer: boolean,
  playerCount: number,
): string {
  const { locale, state, popups } = model;
  const name = locale === 'ru' ? actor.nameRu : actor.nameEn;
  const hpPct = Math.max(0, Math.min(100, Math.round((actor.hp / Math.max(1, actor.maxHp)) * 100)));
  const stressPct = Math.max(0, Math.min(100, Math.round(actor.stress)));
  const isActive = state.activeActorId === actor.id && actor.hp > 0;
  const isValidTarget = validTargetIds.has(actor.id) && actor.hp > 0;
  const isDead = actor.hp <= 0;
  const catDef = CAT_BY_ID.get(actor.catId);
  const avatarUrl = catDef ? getCatAssets(catDef).characterUrl : '';

  const resolveBadge =
    actor.resolveState === 'heroic'
      ? `<span class="battle-resolve-tag is-heroic">${locale === 'ru' ? 'Герой' : 'Heroic'}</span>`
      : actor.resolveState === 'rattled'
        ? `<span class="battle-resolve-tag is-rattled">${locale === 'ru' ? 'Смятение' : 'Rattled'}</span>`
        : '';

  const actorPopups = popups
    .filter((p) => p.actorId === actor.id)
    .map(
      (p) =>
        `<span class="battle-popup tone-${p.tone}" data-testid="battle-popup-${actor.id}">${escapeHtml(p.text)}</span>`,
    )
    .join('');

  const swapControls =
    actor.side === 'player' && canSwapPlayer && !isDead && playerCount > 1
      ? `<div class="battle-rank-swap-row">
          ${
            actor.rank > 1
              ? `<button type="button" class="battle-swap-mini-btn" data-battle-swap="${actor.id}:-1" data-testid="battle-swap-fwd-${actor.id}" aria-label="${locale === 'ru' ? 'Вперёд' : 'Forward'}">◀</button>`
              : ''
          }
          ${
            actor.rank < playerCount
              ? `<button type="button" class="battle-swap-mini-btn" data-battle-swap="${actor.id}:1" data-testid="battle-swap-back-${actor.id}" aria-label="${locale === 'ru' ? 'Назад' : 'Back'}">▶</button>`
              : ''
          }
        </div>`
      : '';

  return `
    <div
      class="battle-actor-card is-${actor.side} ${actor.isBoss ? 'is-boss' : ''} ${isActive ? 'is-active' : ''} ${isValidTarget ? 'is-valid-target' : ''} ${isDead ? 'is-dead' : ''}"
      data-battle-target="${actor.id}"
      data-testid="battle-actor-${actor.id}"
      role="${isValidTarget ? 'button' : 'group'}"
      tabindex="${isValidTarget ? '0' : '-1'}"
    >
      ${actorPopups}
      <div class="battle-actor-head">
        <span class="battle-actor-name">
          <span class="battle-rank-badge">R${actor.rank}</span>
          ${avatarUrl ? `<img src="${avatarUrl}" alt="" width="18" height="18" style="border-radius:4px;object-fit:contain;flex-shrink:0;" />` : ''}
          <span>${actor.isBoss ? '👑 ' : ''}${escapeHtml(name)}</span>
        </span>
        ${resolveBadge}
      </div>
      <div class="battle-bar-track" aria-label="HP">
        <div class="battle-bar-fill-hp" style="width:${hpPct}%"></div>
      </div>
      <div class="battle-bars-meta">
        <span>HP ${actor.hp}/${actor.maxHp}</span>
        <span>${locale === 'ru' ? 'Стресс' : 'Stress'} ${actor.stress}/100</span>
      </div>
      <div class="battle-bar-track" aria-label="Stress">
        <div class="battle-bar-fill-stress" style="width:${stressPct}%"></div>
      </div>
      ${swapControls}
    </div>
  `;
}

export function renderBattleView(
  container: HTMLElement,
  model: BattleViewRenderModel,
  callbacks: BattleViewRenderCallbacks,
): void {
  ensureBattleViewStyles();

  const { state, locale, snapshot, selectedSkillId, canEditTeam, isBusy } = model;
  const enc = state.encounter;
  const activeActor = getActorById(state, state.activeActorId);
  const isPlayerTurn =
    state.outcome === 'ongoing' &&
    Boolean(activeActor && activeActor.side === 'player' && !isBusy);

  const selectedSkill: BattleSkill | undefined =
    isPlayerTurn && activeActor
      ? activeActor.skills.find((s) => s.id === selectedSkillId)
      : undefined;

  const validTargetIds = new Set<string>(
    isPlayerTurn && activeActor && selectedSkill
      ? getValidTargetsForSkill(state, activeActor, selectedSkill).map((t) => t.id)
      : [],
  );

  const playerActors = [...state.actors]
    .filter((a) => a.side === 'player')
    .sort((a, b) => a.rank - b.rank);
  const enemyActors = [...state.actors]
    .filter((a) => a.side === 'enemy')
    .sort((a, b) => a.rank - b.rank);
  const livingPlayerCount = getLivingActors(state, 'player').length;

  const queueHtml = state.turnQueue
    .slice(0, 8)
    .map((id) => {
      const actor = getActorById(state, id);
      if (!actor || actor.hp <= 0) return '';
      const name = locale === 'ru' ? actor.nameRu : actor.nameEn;
      return `<span class="battle-queue-chip is-${actor.side} ${state.activeActorId === id ? 'is-active' : ''}">${actor.isBoss ? '👑 ' : ''}${escapeHtml(name)}</span>`;
    })
    .join('');

  const ownedCats = CAT_CATALOG.filter((c) => Boolean(snapshot.collection[c.id]));
  const activeTeamIds = playerActors.map((a) => a.catId);

  const teamSelectorHtml = canEditTeam
    ? `
      <div class="battle-team-strip" data-testid="battle-team-selector">
        <span style="font-size:10px;font-weight:900;color:#ffe29e;flex-shrink:0;">${locale === 'ru' ? 'Отряд (1-4):' : 'Squad (1-4):'}</span>
        ${ownedCats
          .map((cat) => {
            const selected = activeTeamIds.includes(cat.id);
            const name = t(locale, cat.nameKey);
            return `<button type="button" class="battle-team-chip ${selected ? 'is-selected' : ''}" data-battle-team-cat="${cat.id}" data-testid="battle-team-chip-${cat.id}">${selected ? '✓ ' : ''}${escapeHtml(name)}</button>`;
          })
          .join('')}
      </div>
    `
    : '';

  const latestLog = state.log[state.log.length - 1];
  const logText = latestLog
    ? locale === 'ru'
      ? latestLog.textRu
      : latestLog.textEn
    : '';

  const skillsHtml =
    activeActor && activeActor.side === 'player'
      ? activeActor.skills
          .map((skill) => {
            const cd = activeActor.cooldowns[skill.id] ?? 0;
            const usable =
              isPlayerTurn &&
              isSkillUsable(activeActor, skill) &&
              getValidTargetsForSkill(state, activeActor, skill).length > 0;
            const isSelected = selectedSkillId === skill.id;
            const skillName = locale === 'ru' ? skill.nameRu : skill.nameEn;
            const useLabel = locale === 'ru' ? 'Ряд' : 'Use';
            const tgtLabel = locale === 'ru' ? 'Цель' : 'Tgt';

            return `
              <button
                type="button"
                class="battle-skill-btn ${isSelected ? 'is-selected' : ''}"
                data-battle-skill="${skill.id}"
                data-testid="battle-skill-${skill.id}"
                ${usable ? '' : 'disabled'}
              >
                <div class="battle-skill-top">
                  <span>${escapeHtml(skillName)}</span>
                  ${
                    cd > 0
                      ? `<span class="battle-cd-badge">${locale === 'ru' ? `КД ${cd}` : `CD ${cd}`}</span>`
                      : skill.aoe
                        ? `<span class="battle-cd-badge" style="background:rgba(255,217,94,0.28);color:#ffe79e;">AoE</span>`
                        : ''
                  }
                </div>
                <div class="battle-skill-meta">
                  ${useLabel}: ${rankListText(skill.usableRanks)} • ${tgtLabel}: ${
                    skill.targetSide === 'ally'
                      ? locale === 'ru'
                        ? 'Союзн.'
                        : 'Ally'
                      : skill.targetSide === 'self'
                        ? locale === 'ru'
                          ? 'Себя'
                          : 'Self'
                        : rankListText(skill.targetRanks)
                  }${skill.pushPull ? (skill.pushPull < 0 ? ' • ◀Pull' : ' • Push▶') : ''}
                </div>
              </button>
            `;
          })
          .join('')
      : `<div style="grid-column:1 / -1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;min-height:112px;padding:12px;border-radius:14px;background:rgba(46,32,58,0.88);border:1.5px dashed rgba(255,206,86,0.45);text-align:center;">
          <div style="font-size:18px;" aria-hidden="true">${state.outcome === 'ongoing' ? '⚔️' : '✨'}</div>
          <div style="font-size:12.5px;font-weight:900;color:#ffd970;">
            ${
              state.outcome === 'ongoing'
                ? locale === 'ru'
                  ? 'Ход соперника — приготовьтесь к контратаке!'
                  : 'Enemy turn — brace for impact!'
                : ''
            }
          </div>
          <div style="font-size:10.5px;color:rgba(255,240,220,0.68);">
            ${
              locale === 'ru'
                ? 'На следующем ходу выберите умение и подсвеченную цель'
                : 'On your next turn, pick a skill and tap a glowing target'
            }
          </div>
        </div>`;

  const outcomeHtml =
    state.outcome !== 'ongoing'
      ? `
        <div class="battle-outcome-banner" data-testid="battle-outcome-banner" role="dialog" aria-modal="true">
          <div class="battle-outcome-card">
            <h2 class="battle-outcome-title">
              ${
                state.outcome === 'victory'
                  ? locale === 'ru'
                    ? 'Победа над боссом!'
                    : 'Boss Defeated!'
                  : locale === 'ru'
                    ? 'Поражение'
                    : 'Defeat'
              }
            </h2>
            <div style="font-size:12px;color:rgba(255,242,226,0.84);">
              ${escapeHtml(locale === 'ru' ? enc.titleRu : enc.titleEn)}
            </div>
            ${
              state.outcome === 'victory'
                ? `
                  <div class="battle-outcome-rewards">
                    <span class="battle-reward-pill">+${enc.rewards.coins} ${locale === 'ru' ? 'монет' : 'Coins'}</span>
                    <span class="battle-reward-pill">+${enc.rewards.spins} ${locale === 'ru' ? 'круток' : 'Spins'}</span>
                    <span class="battle-reward-pill">+${enc.rewards.bonusXp} XP</span>
                  </div>
                `
                : `<div style="font-size:11.5px;color:#ffc9d2;">${locale === 'ru' ? 'Повторный бой бесплатный — попробуйте другой строй!' : 'Retries are free — adjust your ranks and try again!'}</div>`
            }
            <div class="battle-outcome-actions">
              ${
                state.outcome === 'victory'
                  ? `<button type="button" class="btn-primary result-btn" data-testid="battle-claim-btn">
                      ${
                        model.rewardsClaimed
                          ? locale === 'ru'
                            ? 'Закрыть'
                            : 'Continue'
                          : locale === 'ru'
                            ? 'Забрать награду'
                            : 'Claim Rewards'
                      }
                    </button>`
                  : ''
              }
              <button type="button" class="btn-secondary result-btn" data-testid="battle-retry-btn">
                ${locale === 'ru' ? 'Сразиться снова (бесплатно)' : 'Free Retry'}
              </button>
              <button type="button" class="battle-retreat-btn" style="padding:10px 14px;border-radius:14px;" data-testid="battle-exit-btn">
                ${locale === 'ru' ? 'На карту' : 'Return'}
              </button>
            </div>
          </div>
        </div>
      `
      : '';

  // Preserve existing #battle-stage-host element so WebGL canvas stays attached across re-renders
  const existingStageHost = container.querySelector<HTMLElement>('#battle-stage-host');

  let root = container.querySelector<HTMLElement>('[data-testid="battle-modal"]');
  if (!root) {
    container.innerHTML = `<div class="battle-modal-overlay" data-testid="battle-modal"></div>`;
    root = container.querySelector<HTMLElement>('[data-testid="battle-modal"]')!;
  }

  root.innerHTML = `
    <header class="battle-topbar">
      <div class="battle-title-block">
        <h2 class="battle-title">${escapeHtml(locale === 'ru' ? enc.titleRu : enc.titleEn)}</h2>
        <div class="battle-subtitle">${escapeHtml(locale === 'ru' ? enc.subtitleRu : enc.subtitleEn)}</div>
      </div>
      <span class="battle-round-pill" data-testid="battle-round-pill">
        ${locale === 'ru' ? `Раунд ${state.round}` : `Round ${state.round}`}
      </span>
      <button type="button" class="battle-retreat-btn" data-testid="battle-retreat-btn">
        ${locale === 'ru' ? 'Отступить' : 'Retreat'}
      </button>
    </header>

    <div class="battle-queue-strip" data-testid="battle-turn-queue">
      <span style="font-size:10px;font-weight:900;color:rgba(255,240,220,0.65);flex-shrink:0;">${locale === 'ru' ? 'Очередь:' : 'Queue:'}</span>
      ${queueHtml}
    </div>

    <div class="battle-stage-wrap">
      <div id="battle-stage-host" class="battle-stage-host" data-testid="battle-stage-host"></div>
    </div>

    ${teamSelectorHtml}

    <div class="battle-arena-status" data-testid="battle-arena-status">
      <div class="battle-side-col" data-testid="battle-player-col">
        ${playerActors
          .map((actor) =>
            renderActorCard(actor, model, validTargetIds, isPlayerTurn, livingPlayerCount),
          )
          .join('')}
      </div>
      <div class="battle-side-col" data-testid="battle-enemy-col">
        ${enemyActors
          .map((actor) =>
            renderActorCard(actor, model, validTargetIds, false, 0),
          )
          .join('')}
      </div>
    </div>

    <div class="battle-log-line" data-testid="battle-log-line">${escapeHtml(logText)}</div>

    <div class="battle-skill-dock" data-testid="battle-skill-dock">
      ${skillsHtml}
    </div>

    ${outcomeHtml}
  `;

  if (existingStageHost) {
    const placeholder = root.querySelector<HTMLElement>('#battle-stage-host');
    if (placeholder && placeholder !== existingStageHost) {
      placeholder.replaceWith(existingStageHost);
    }
  }

  root
    .querySelector<HTMLButtonElement>('[data-testid="battle-retreat-btn"]')
    ?.addEventListener('click', callbacks.onRetreat);

  root
    .querySelector<HTMLButtonElement>('[data-testid="battle-claim-btn"]')
    ?.addEventListener('click', callbacks.onClaimVictory);

  root
    .querySelector<HTMLButtonElement>('[data-testid="battle-retry-btn"]')
    ?.addEventListener('click', callbacks.onRetry);

  root
    .querySelector<HTMLButtonElement>('[data-testid="battle-exit-btn"]')
    ?.addEventListener('click', callbacks.onRetreat);

  root.querySelectorAll<HTMLElement>('[data-battle-skill]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const skillId = btn.dataset.battleSkill;
      if (skillId) callbacks.onSelectSkill(skillId);
    });
  });

  root.querySelectorAll<HTMLElement>('[data-battle-target]').forEach((card) => {
    const targetId = card.dataset.battleTarget;
    if (!targetId || !validTargetIds.has(targetId)) return;
    card.addEventListener('click', (e) => {
      if ((e.target as HTMLElement)?.closest('[data-battle-swap]')) return;
      callbacks.onTargetActor(targetId);
    });
  });

  root.querySelectorAll<HTMLElement>('[data-battle-swap]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const raw = btn.dataset.battleSwap ?? '';
      const [actorId, deltaStr] = raw.split(':');
      const delta = Number(deltaStr) === -1 ? -1 : 1;
      if (actorId) callbacks.onSwapRank(actorId, delta);
    });
  });

  root.querySelectorAll<HTMLElement>('[data-battle-team-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const catId = btn.dataset.battleTeamCat;
      if (catId) callbacks.onToggleTeamCat(catId);
    });
  });
}

export function mountBattleView(options: BattleViewMountOptions): BattleViewHandle {
  const {
    container,
    biomeIndex,
    snapshot,
    stage,
    onTeamChange,
    onVictory,
    onClose,
    onRetry,
  } = options;
  const rng = options.rng ?? createRng();
  const ownsBattleScene = !options.battleScene;
  const battleScene = options.battleScene ?? new BattleScene3D();

  let selectedTeamIds = [...snapshot.battleTeamIds];
  let state = createBattleState(biomeIndex, selectedTeamIds, snapshot, rng);
  let selectedSkillId: string | null = null;
  let canEditTeam = true;
  let isBusy = false;
  let rewardsClaimed = false;
  let unmounted = false;
  let popupSeq = 1;
  let popups: BattleFloatingPopup[] = [];
  let enemyTimerId: number | null = null;
  const popupTimers = new Set<number>();

  const clearTimers = () => {
    if (enemyTimerId !== null && typeof window !== 'undefined') {
      window.clearTimeout(enemyTimerId);
      enemyTimerId = null;
    }
    if (typeof window !== 'undefined') {
      for (const id of popupTimers) {
        window.clearTimeout(id);
      }
    }
    popupTimers.clear();
  };

  const pushPopupsFromResult = (result: BattleActionResult) => {
    const { locale } = snapshot;
    for (const ev of result.events) {
      if (ev.damage > 0) {
        const text = ev.isCrit
          ? `${locale === 'ru' ? 'КРИТ ' : 'CRIT '}-${ev.damage}!`
          : `-${ev.damage}`;
        addPopup(ev.targetId, text, ev.isCrit ? 'crit' : 'damage');
      }
      if (ev.healed > 0) {
        addPopup(ev.targetId, `+${ev.healed} HP`, 'heal');
      }
      if (ev.stressDelta !== 0) {
        const sign = ev.stressDelta > 0 ? '+' : '';
        addPopup(
          ev.targetId,
          `${sign}${ev.stressDelta} ${locale === 'ru' ? 'Стресс' : 'Stress'}`,
          ev.stressDelta > 0 ? 'stress' : 'heal',
        );
      }
      if (ev.triggeredResolve) {
        addPopup(
          ev.targetId,
          ev.triggeredResolve === 'heroic'
            ? locale === 'ru'
              ? 'ГЕРОИЗМ!'
              : 'HEROIC!'
            : locale === 'ru'
              ? 'РАСТЕРЯН!'
              : 'RATTLED!',
          'resolve',
        );
      }
    }
  };

  const addPopup = (
    actorId: string,
    text: string,
    tone: BattleFloatingPopup['tone'],
  ) => {
    const id = popupSeq++;
    popups = [...popups, { id, actorId, text, tone }];
    if (typeof window !== 'undefined') {
      const tid = window.setTimeout(() => {
        popupTimers.delete(tid);
        popups = popups.filter((p) => p.id !== id);
        if (!unmounted) rerender();
      }, 950);
      popupTimers.add(tid);
    }
  };

  const pickDefaultSkill = () => {
    const active = getActorById(state, state.activeActorId);
    if (!active || active.side !== 'player' || state.outcome !== 'ongoing') {
      selectedSkillId = null;
      return;
    }
    const currentValid = active.skills.find(
      (s) =>
        s.id === selectedSkillId &&
        isSkillUsable(active, s) &&
        getValidTargetsForSkill(state, active, s).length > 0,
    );
    if (currentValid) return;
    const firstUsable = active.skills.find(
      (s) =>
        isSkillUsable(active, s) &&
        getValidTargetsForSkill(state, active, s).length > 0,
    );
    selectedSkillId = firstUsable?.id ?? null;
  };

  const scheduleEnemyTurnIfNeeded = () => {
    if (unmounted || state.outcome !== 'ongoing') return;
    const active = getActorById(state, state.activeActorId);
    if (!active || active.side !== 'enemy') {
      isBusy = false;
      pickDefaultSkill();
      return;
    }

    isBusy = true;
    if (typeof window === 'undefined') return;
    if (enemyTimerId !== null) window.clearTimeout(enemyTimerId);

    enemyTimerId = window.setTimeout(() => {
      enemyTimerId = null;
      if (unmounted) return;
      const { state: nextState, result } = stepEnemyTurn(state, rng);
      if (result.valid) {
        canEditTeam = false;
        state = nextState;
        battleScene.syncBattleState(state);
        battleScene.triggerAttackVisual(
          result.actorId,
          result.events.map((e) => e.targetId),
          result.events.some((e) => e.isCrit),
        );
        pushPopupsFromResult(result);
      }
      const nextActive = getActorById(state, state.activeActorId);
      if (state.outcome === 'ongoing' && nextActive?.side === 'enemy') {
        rerender();
        scheduleEnemyTurnIfNeeded();
      } else {
        isBusy = false;
        pickDefaultSkill();
        rerender();
      }
    }, 520);
  };

  const executeSelectedSkill = (targetActorIds: string[]) => {
    if (!selectedSkillId || isBusy || state.outcome !== 'ongoing') return;
    const { state: nextState, result } = executeBattleSkill(
      state,
      selectedSkillId,
      targetActorIds,
      rng,
    );
    if (!result.valid) return;

    canEditTeam = false;
    state = nextState;
    battleScene.syncBattleState(state);
    battleScene.triggerAttackVisual(
      result.actorId,
      result.events.map((e) => e.targetId),
      result.events.some((e) => e.isCrit),
    );
    pushPopupsFromResult(result);
    scheduleEnemyTurnIfNeeded();
    rerender();
  };

  const rerender = () => {
    if (unmounted) return;
    renderBattleView(
      container,
      {
        state,
        locale: snapshot.locale,
        snapshot,
        selectedSkillId,
        canEditTeam,
        isBusy,
        popups,
        rewardsClaimed,
      },
      {
        onSelectSkill: (skillId) => {
          const active = getActorById(state, state.activeActorId);
          if (!active || active.side !== 'player' || isBusy) return;
          const skill = active.skills.find((s) => s.id === skillId);
          if (!skill) return;

          if (selectedSkillId === skillId) {
            // Second tap on AoE / Self / single-target skill fires directly
            const targets = getValidTargetsForSkill(state, active, skill);
            if (skill.aoe || skill.targetSide === 'self' || targets.length === 1) {
              executeSelectedSkill(targets.map((t) => t.id));
              return;
            }
          }
          selectedSkillId = skillId;
          rerender();
        },
        onTargetActor: (actorId) => {
          executeSelectedSkill([actorId]);
        },
        onSwapRank: (actorId, delta) => {
          if (isBusy || state.outcome !== 'ongoing') return;
          state = swapPartyRanks(state, actorId, delta);
          battleScene.syncBattleState(state);
          pickDefaultSkill();
          rerender();
        },
        onToggleTeamCat: (catId) => {
          if (!canEditTeam || isBusy) return;
          const next = [...selectedTeamIds];
          const idx = next.indexOf(catId);
          if (idx >= 0) {
            if (next.length <= 1) return;
            next.splice(idx, 1);
          } else {
            if (next.length >= 4) next.shift();
            next.push(catId);
          }
          selectedTeamIds = next;
          onTeamChange?.(selectedTeamIds);
          state = createBattleState(biomeIndex, selectedTeamIds, snapshot, rng);
          battleScene.syncBattleState(state);
          pickDefaultSkill();
          rerender();
        },
        onRetreat: () => {
          unmount();
          onClose();
        },
        onRetry: () => {
          clearTimers();
          popups = [];
          canEditTeam = true;
          isBusy = false;
          rewardsClaimed = false;
          state = createBattleState(biomeIndex, selectedTeamIds, snapshot, rng);
          battleScene.syncBattleState(state);
          onRetry?.();
          scheduleEnemyTurnIfNeeded();
          rerender();
        },
        onClaimVictory: () => {
          if (state.outcome !== 'victory') return;
          if (!rewardsClaimed) {
            rewardsClaimed = true;
            onVictory(biomeIndex, state.encounter.rewards);
          }
          unmount();
          onClose();
        },
      },
    );
  };

  const unmount = () => {
    if (unmounted) return;
    unmounted = true;
    clearTimers();
    if (stage) {
      if (stage.getActiveMode() === 'battle') {
        stage.deactivate();
      }
      if (ownsBattleScene) {
        stage.unregisterController('battle');
      }
    }
    if (ownsBattleScene) {
      battleScene.dispose();
    }
    container.innerHTML = '';
  };

  pickDefaultSkill();
  rerender();

  const stageHost = container.querySelector<HTMLElement>('#battle-stage-host');
  if (stage && stageHost) {
    stage.registerController('battle', battleScene);
    stage.activate('battle', stageHost);
  }
  battleScene.syncBattleState(state);
  scheduleEnemyTurnIfNeeded();
  rerender();

  return {
    getState: () => state,
    unmount,
    rerender,
  };
}

export function unmountBattleView(handle: BattleViewHandle | null | undefined): void {
  handle?.unmount();
}
