import { GAME_CONFIG } from './config.ts';
import type { GameSnapshot, TileKind } from './core/types.ts';
import { CAT_CATALOG, STANDARD_BANNER } from './gacha/catalog.ts';
import { GameStore } from './state/gameState.ts';
import './styles.css';

const TILE_LABEL: Record<TileKind, string> = {
  sun: 'SUN',
  mint: 'MNT',
  berry: 'BRY',
  sky: 'SKY',
  plum: 'PLM',
};

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) {
  throw new Error('Missing #app root element');
}

const store = new GameStore();

function render(state: GameSnapshot): void {
  const ownedCount = Object.keys(state.collection).length;
  const canPull1 = state.coins >= GAME_CONFIG.gacha.singlePullCost;
  const canPull10 = state.coins >= GAME_CONFIG.gacha.tenPullCost;

  app!.innerHTML = `
    <div class="layout">
      <header class="header">
        <div>
          <h1>Three Cats Gacha</h1>
          <div class="subtitle">Base scaffold &mdash; placeholder match-3 + gacha loop</div>
        </div>
        <div class="stats">
          <div class="stat-pill">Score: <strong>${state.score}</strong></div>
          <div class="stat-pill">Coins: <strong>${state.coins}</strong></div>
          <div class="stat-pill">Moves: <strong>${state.moves}</strong></div>
          <div class="stat-pill">Cats: <strong>${ownedCount}/${CAT_CATALOG.length}</strong></div>
        </div>
      </header>

      <main class="main-grid">
        <section class="card">
          <div class="card-header">
            <h2>Board (${GAME_CONFIG.board.rows}&times;${GAME_CONFIG.board.cols})</h2>
            <button class="btn" id="btn-reset-board" type="button">Shuffle</button>
          </div>
          <div class="board" id="board"></div>
          <div class="meta-line">
            ${
              state.lastCleared > 0
                ? `Last swap cleared ${state.lastCleared} tile(s) &middot; Combo &times;${state.lastCombo}`
                : 'Select two adjacent tiles to swap.'
            }
          </div>
        </section>

        <section class="card">
          <div class="card-header">
            <h2>${STANDARD_BANNER.name}</h2>
            <span class="subtitle">Pity SR ${state.pity.sinceSR}/${GAME_CONFIG.gacha.hardPitySR} &middot; SSR ${state.pity.sinceSSR}/${GAME_CONFIG.gacha.hardPitySSR}</span>
          </div>
          <div class="actions">
            <button class="btn primary" id="btn-pull-1" type="button" ${canPull1 ? '' : 'disabled'}>
              Pull 1 (${GAME_CONFIG.gacha.singlePullCost})
            </button>
            <button class="btn primary" id="btn-pull-10" type="button" ${canPull10 ? '' : 'disabled'}>
              Pull 10 (${GAME_CONFIG.gacha.tenPullCost})
            </button>
          </div>

          <h3>Recent Pulls</h3>
          ${
            state.lastPulls.length === 0
              ? '<p class="empty-note">No pulls yet.</p>'
              : `<div class="pull-list">
                  ${state.lastPulls
                    .map(
                      (entry) => `
                        <div class="cat-chip">
                          <span class="badge rarity-${entry.cat.rarity}">${entry.cat.symbol}</span>
                          <div class="cat-name">${entry.cat.name}</div>
                          <div class="cat-meta">${
                            entry.isNew ? 'NEW' : `+${entry.shardsGranted} shards`
                          }</div>
                        </div>
                      `,
                    )
                    .join('')}
                </div>`
          }

          <h3 style="margin-top: 16px;">Collection</h3>
          ${
            ownedCount === 0
              ? '<p class="empty-note">Pull cats to start collecting.</p>'
              : `<div class="collection-list">
                  ${CAT_CATALOG.filter((cat) => state.collection[cat.id])
                    .map((cat) => {
                      const owned = state.collection[cat.id];
                      return `
                        <div class="cat-chip">
                          <span class="badge rarity-${cat.rarity}">${cat.symbol}</span>
                          <div class="cat-name">${cat.name}</div>
                          <div class="cat-meta">Owned &times;${owned.count} &middot; ${owned.shards} shards</div>
                        </div>
                      `;
                    })
                    .join('')}
                </div>`
          }
        </section>
      </main>
    </div>
  `;

  const boardEl = app!.querySelector<HTMLDivElement>('#board')!;
  const frag = document.createDocumentFragment();
  for (let r = 0; r < state.board.length; r++) {
    for (let c = 0; c < state.board[r].length; c++) {
      const tile = state.board[r][c];
      const btn = document.createElement('button');
      btn.type = 'button';
      const isSelected = state.selected?.row === r && state.selected?.col === c;
      btn.className = `tile tile-${tile?.kind ?? 'sun'}${isSelected ? ' selected' : ''}`;
      btn.textContent = tile ? TILE_LABEL[tile.kind] : '';
      btn.setAttribute('aria-label', `${tile?.kind ?? 'empty'} tile at row ${r + 1}, col ${c + 1}`);
      btn.addEventListener('click', () => store.selectCell({ row: r, col: c }));
      frag.appendChild(btn);
    }
  }
  boardEl.appendChild(frag);

  app!.querySelector('#btn-reset-board')?.addEventListener('click', () => store.resetBoard());
  app!.querySelector('#btn-pull-1')?.addEventListener('click', () => store.pull(1));
  app!.querySelector('#btn-pull-10')?.addEventListener('click', () => store.pull(10));
}

store.subscribe(render);
