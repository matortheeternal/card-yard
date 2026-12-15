import { WUBRG_BASICS } from '../basicLands.js';
import {
    LIMITED_CURVE_BUCKETS,
    getLimitedCurveBucket,
    isCreatureCard,
    sortResolvedEntries
} from '../deckStats.js';
import { getBasicLandCountInMain, getTargetDeckSize } from '../deckMutations.js';
import { createCardVisualNode, isBasicLandCard, renderSymbolHtml } from '../cardHelpers.js';
import { attachDragHandlers, wireDropZone } from '../dragDrop.js';

function expandEntriesToInstances(resolvedItems) {
    const instances = [];
    for (const item of resolvedItems) {
        for (let i = 0; i < item.entry.qty; i++) instances.push(item);
    }
    return instances;
}

export class DbLimited extends HTMLElement {
    constructor() {
        super();
        this._isReadOnly = false;
    }

    connectedCallback() {
        if (this._bound) return;
        this._bound = true;

        this._limDeck = this.querySelector('#db-limited-deck');
        this._limPool = this.querySelector('#db-limited-pool');
        this._deckCount = this.querySelector('#lim-deck-count');
        this._poolCount = this.querySelector('#lim-pool-count');
        this._splitCreatures = this.querySelector('#lim-split-creatures');
        this._autoLandsBtn = this.querySelector('#lim-autolands-btn');
        this._deckColumns = this.querySelector('#lim-deck-columns');
        this._statSpells = this.querySelector('#lim-stat-spells');
        this._statCreatures = this.querySelector('#lim-stat-creatures');
        this._statLands = this.querySelector('#lim-stat-lands');
        this._statAvg = this.querySelector('#lim-stat-avg');
        this._statPips = this.querySelector('#lim-stat-pips');
        this._basicBar = this.querySelector('#lim-basic-bar');
        this._basicSteppers = this.querySelector('#lim-basic-steppers');
        this._colorFilters = this.querySelector('#lim-color-filters');
        this._poolSort = this.querySelector('#lim-pool-sort');
        this._poolGrid = this.querySelector('#lim-pool-grid');

        this._splitCreatures?.addEventListener('change', () => {
            this._emit('db-view-pref', { key: 'splitCreatures', value: this._splitCreatures.checked });
        });
        this._autoLandsBtn?.addEventListener('click', () => this._emit('db-auto-lands'));
        this._poolSort?.addEventListener('change', () => {
            this._emit('db-view-pref', { key: 'poolSort', value: this._poolSort.value });
        });
        this._colorFilters?.addEventListener('click', e => {
            const btn = e.target.closest('.db-color-filter');
            if (btn) this._emit('db-toggle-pool-color', { color: btn.dataset.color });
        });

        wireDropZone(this._limDeck, 'main', {
            isReadOnly: () => this._isReadOnly,
            onDropCard: detail => this._emit('db-move-card', detail)
        });
        wireDropZone(this._limPool, 'side', {
            isReadOnly: () => this._isReadOnly,
            onDropCard: detail => this._emit('db-move-card', detail)
        });
    }

    _emit(name, detail = {}) {
        this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true }));
    }

    render({ deck, mainItems, sideItems, stats, viewPrefs, isReadOnly, resolveEntry }) {
        this._isReadOnly = isReadOnly;

        const mainCount = mainItems.reduce((s, i) => s + i.entry.qty, 0);
        const poolCount = sideItems.reduce((s, i) => s + i.entry.qty, 0);
        const formatTarget = getTargetDeckSize(deck);

        this._deckCount.textContent = formatTarget ? `${mainCount} / ${formatTarget}` : String(mainCount);
        this._autoLandsBtn.title = `Suggest basic lands to reach ${formatTarget || 40} cards based on mana pips`;
        this._poolCount.textContent = String(poolCount);
        this._splitCreatures.checked = viewPrefs.splitCreatures;
        this._poolSort.value = viewPrefs.poolSort;

        this._statSpells.textContent = `${stats.spellCount} Spells`;
        this._statCreatures.textContent = `${stats.creatureCount} Creatures`;
        this._statLands.textContent = `${stats.landCount} Lands`;
        this._statAvg.textContent = `Avg MV ${stats.avgCmc.toFixed(2)}`;
        this._statPips.innerHTML = ['W', 'U', 'B', 'R', 'G']
            .filter(c => stats.pips[c] > 0)
            .map(c => `${renderSymbolHtml(c)}${Math.round(stats.pips[c] * 10) / 10}`)
            .join(' ');

        this._renderBasicSteppers(deck, isReadOnly, resolveEntry);
        this._renderDeckColumns(mainItems, viewPrefs, isReadOnly);
        this._renderPoolGrid(sideItems, viewPrefs, isReadOnly);
    }

    _renderBasicSteppers(deck, isReadOnly, resolveEntry) {
        this._basicBar.hidden = isReadOnly;
        if (isReadOnly) return;

        this._basicSteppers.replaceChildren(
            ...WUBRG_BASICS.map(basic => {
                const count = getBasicLandCountInMain(deck, basic.code, resolveEntry);
                const wrap = document.createElement('div');
                wrap.className = 'db-basic-stepper';
                wrap.title = basic.name;

                const minus = document.createElement('button');
                minus.type = 'button';
                minus.textContent = '−';
                minus.addEventListener('click', () => this._emit('db-set-basic', { code: basic.code, count: Math.max(0, count - 1) }));

                const sym = document.createElement('span');
                sym.innerHTML = renderSymbolHtml(basic.manaSymbol);

                const num = document.createElement('span');
                num.className = 'db-basic-stepper-count';
                num.textContent = String(count);

                const plus = document.createElement('button');
                plus.type = 'button';
                plus.textContent = '+';
                plus.addEventListener('click', () => this._emit('db-set-basic', { code: basic.code, count: count + 1 }));

                wrap.append(minus, sym, num, plus);
                return wrap;
            })
        );
    }

    _renderDeckColumns(mainItems, viewPrefs, isReadOnly) {
        const bucketMap = new Map(LIMITED_CURVE_BUCKETS.map(b => [b, []]));
        for (const inst of expandEntriesToInstances(sortResolvedEntries(mainItems, 'cmc'))) {
            bucketMap.get(getLimitedCurveBucket(inst.card)).push(inst);
        }

        this._deckColumns.replaceChildren(
            ...LIMITED_CURVE_BUCKETS.map(bucketLabel => {
                const col = document.createElement('div');
                col.className = 'db-lim-col';
                const items = bucketMap.get(bucketLabel) || [];

                const header = document.createElement('div');
                header.className = 'db-lim-col-header';
                const colTitle = bucketLabel === 'Lands' ? 'Lands' : `MV ${bucketLabel}`;
                header.innerHTML = `<span>${colTitle}</span><span>(${items.length} card${items.length === 1 ? '' : 's'})</span>`;
                col.appendChild(header);

                const appendStack = (stackItems, sublabel = '') => {
                    if (!stackItems.length) return;
                    if (sublabel) {
                        const lbl = document.createElement('div');
                        lbl.className = 'db-lim-sublabel';
                        lbl.textContent = `${sublabel} (${stackItems.length})`;
                        col.appendChild(lbl);
                    }
                    const stack = document.createElement('div');
                    stack.className = 'db-lim-stack';
                    for (const item of stackItems) {
                        const cardEl = document.createElement('div');
                        cardEl.className = 'db-lim-card';
                        cardEl.title = isReadOnly
                            ? (item.card.front?.name || '')
                            : `Click to move "${item.card.front?.name || item.entry.slug}" to pool`;
                        attachDragHandlers(cardEl, 'main', item.entry, isReadOnly);
                        cardEl.appendChild(createCardVisualNode(item.card, false));
                        if (!isReadOnly) {
                            cardEl.addEventListener('click', () => {
                                if (isBasicLandCard(item.card)) {
                                    this._emit('db-set-qty', { zone: 'main', setCode: item.entry.setCode, slug: item.entry.slug, qty: item.entry.qty - 1 });
                                } else {
                                    this._emit('db-move-card', { fromZone: 'main', toZone: 'side', setCode: item.entry.setCode, slug: item.entry.slug });
                                }
                            });
                        }
                        stack.appendChild(cardEl);
                    }
                    col.appendChild(stack);
                };

                if (bucketLabel === 'Lands') {
                    const nonBasics = items.filter(i => !isBasicLandCard(i.card));
                    const basics = items.filter(i => isBasicLandCard(i.card));
                    appendStack(nonBasics, nonBasics.length && basics.length ? 'Non-Basic' : '');
                    appendStack(basics, basics.length ? 'Basic Lands' : '');
                } else if (viewPrefs.splitCreatures) {
                    const creatures = items.filter(i => isCreatureCard(i.card));
                    const nonCreatures = items.filter(i => !isCreatureCard(i.card));
                    appendStack(creatures, creatures.length && nonCreatures.length ? 'Creatures' : '');
                    appendStack(nonCreatures, creatures.length && nonCreatures.length ? 'Spells' : '');
                } else {
                    appendStack(items);
                }

                return col;
            })
        );
    }

    _renderPoolGrid(sideItems, viewPrefs, isReadOnly) {
        for (const btn of this._colorFilters.querySelectorAll('.db-color-filter')) {
            btn.classList.toggle('is-active', viewPrefs.poolColors.has(btn.dataset.color));
        }

        const filteredPool = viewPrefs.poolColors.size > 0
            ? sideItems.filter(({ card }) => viewPrefs.poolColors.has(card.color || 'C'))
            : sideItems;
        const poolInstances = expandEntriesToInstances(sortResolvedEntries(filteredPool, viewPrefs.poolSort));

        this._poolGrid.replaceChildren();
        if (!poolInstances.length) {
            const empty = document.createElement('p');
            empty.className = 'db-zone-empty';
            empty.textContent = sideItems.length
                ? 'No pool cards match the active color filter.'
                : 'Your sideboard / pool is empty.';
            this._poolGrid.appendChild(empty);
            return;
        }

        for (const item of poolInstances) {
            const cardEl = document.createElement('div');
            cardEl.className = 'db-pool-card';
            cardEl.title = isReadOnly
                ? (item.card.front?.name || '')
                : `Click to add "${item.card.front?.name || item.entry.slug}" to deck`;
            attachDragHandlers(cardEl, 'side', item.entry, isReadOnly);
            cardEl.appendChild(createCardVisualNode(item.card, false));
            if (!isReadOnly) {
                cardEl.addEventListener('click', () => {
                    this._emit('db-move-card', { fromZone: 'side', toZone: 'main', setCode: item.entry.setCode, slug: item.entry.slug });
                });
            }
            this._poolGrid.appendChild(cardEl);
        }
    }
}

if (!customElements.get('db-limited')) customElements.define('db-limited', DbLimited);
