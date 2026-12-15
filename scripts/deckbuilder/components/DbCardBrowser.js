import { SearchEngine } from '../../search/SearchEngine.js';
import { SYNTHETIC_SET_CODE, WUBRG_BASICS, resolveBasicLandCard } from '../basicLands.js';
import { createCardVisualNode, renderManaCostHtml } from '../cardHelpers.js';

export class DbCardBrowser extends HTMLElement {
    constructor() {
        super();
        this._searchEngine = new SearchEngine();
        this._allCards = [];
        this._preferredSetCode = '';
        this._acResults = [];
        this._acIndex = -1;
    }

    connectedCallback() {
        if (this._bound) return;
        this._bound = true;

        this._quickAddWrap = this.querySelector('#db-quickadd-wrap');
        this._quickAddInput = this.querySelector('#db-quickadd-input');
        this._quickAddZone = this.querySelector('#db-quickadd-zone');
        this._acList = this.querySelector('#db-autocomplete-list');
        this._browseToggleBtn = this.querySelector('#db-browse-toggle-btn');

        this._drawer = this.querySelector('#db-browser-drawer');
        this._queryInput = this.querySelector('#db-browser-query');
        this._setSelect = this.querySelector('#db-browser-set');
        this._countEl = this.querySelector('#db-browser-count');
        this._closeBtn = this.querySelector('#db-browser-close-btn');
        this._basicsBar = this.querySelector('#db-browser-basics');
        this._resultsEl = this.querySelector('#db-browser-results');

        this._bindEvents();
    }

    configure({ allCards, preferredSetCode = '', enabled = true }) {
        if (allCards) this._allCards = allCards;
        this._preferredSetCode = preferredSetCode;
        if (this._quickAddWrap) this._quickAddWrap.hidden = !enabled;
        if (!enabled && this._drawer) this._drawer.hidden = true;
    }

    _emit(name, detail = {}) {
        this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true }));
    }

    _bindEvents() {
        this._quickAddInput?.addEventListener('input', () => this._updateAutocomplete());
        this._quickAddInput?.addEventListener('focus', () => this._updateAutocomplete());
        this._quickAddInput?.addEventListener('blur', () => {
            setTimeout(() => { if (this._acList) this._acList.hidden = true; }, 140);
        });
        this._quickAddInput?.addEventListener('keydown', e => this._handleAcKeydown(e));

        this._browseToggleBtn?.addEventListener('click', () => {
            this._drawer.hidden = !this._drawer.hidden;
            if (!this._drawer.hidden) {
                this._renderDrawer();
                this._queryInput.focus();
            }
        });
        this._closeBtn?.addEventListener('click', () => { this._drawer.hidden = true; });
        this._queryInput?.addEventListener('input', () => this._renderDrawer());
        this._setSelect?.addEventListener('change', () => this._renderDrawer());

        this._basicsBar?.addEventListener('click', e => {
            const btn = e.target.closest('[data-basic]');
            if (!btn) return;
            const basicCard = resolveBasicLandCard(btn.dataset.basic, this._allCards, this._preferredSetCode);
            if (basicCard) {
                this._emit('db-add-card', { card: basicCard, zone: this._quickAddZone.value || 'main', toast: `Added ${basicCard.front?.name}` });
            }
        });
    }

    _handleAcKeydown(e) {
        if (this._acList.hidden || !this._acResults.length) return;
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            this._acIndex = (this._acIndex + 1) % this._acResults.length;
            this._renderAutocomplete();
            this._emit('db-preview-card', { card: this._acResults[this._acIndex] });
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            this._acIndex = (this._acIndex - 1 + this._acResults.length) % this._acResults.length;
            this._renderAutocomplete();
            this._emit('db-preview-card', { card: this._acResults[this._acIndex] });
        } else if (e.key === 'Enter') {
            e.preventDefault();
            const chosen = this._acResults[Math.max(0, this._acIndex)];
            if (chosen) {
                const targetZone = e.shiftKey ? 'side' : this._quickAddZone.value;
                this._emit('db-add-card', { card: chosen, zone: targetZone, toast: `Added ${chosen.front?.name || chosen.baseName} to ${targetZone}` });
                this._quickAddInput.value = '';
                this._acList.hidden = true;
            }
        } else if (e.key === 'Escape') {
            this._acList.hidden = true;
        }
    }

    _updateAutocomplete() {
        const query = this._quickAddInput.value.trim();
        if (!query) {
            this._acResults = [];
            this._acIndex = -1;
            this._acList.hidden = true;
            return;
        }

        const qLower = query.toLowerCase();
        const matches = [];
        for (const basic of WUBRG_BASICS) {
            if (basic.name.toLowerCase().includes(qLower)) {
                matches.push(resolveBasicLandCard(basic.code, this._allCards, this._preferredSetCode));
            }
        }

        const prefixMatches = [];
        const subMatches = [];
        for (const card of this._allCards) {
            const name = (card.front?.name || card.baseName || '').toLowerCase();
            if (!name.includes(qLower)) continue;
            if (matches.some(m => m.setCode === card.setCode && m.slug === card.slug)) continue;
            if (name.startsWith(qLower)) prefixMatches.push(card);
            else subMatches.push(card);
        }

        this._acResults = [...matches, ...prefixMatches, ...subMatches].slice(0, 12);
        this._acIndex = this._acResults.length > 0 ? 0 : -1;
        this._renderAutocomplete();
    }

    _renderAutocomplete() {
        if (!this._acResults.length) {
            this._acList.hidden = true;
            return;
        }

        this._acList.hidden = false;
        this._acList.replaceChildren(
            ...this._acResults.map((card, idx) => {
                const item = document.createElement('div');
                item.className = `db-ac-item${idx === this._acIndex ? ' is-selected' : ''}`;
                item.addEventListener('mouseenter', () => {
                    this._acIndex = idx;
                    this._emit('db-preview-card', { card });
                });
                item.addEventListener('mousedown', e => {
                    e.preventDefault();
                    this._emit('db-add-card', { card, zone: this._quickAddZone.value, toast: `Added ${card.front?.name || card.baseName}` });
                    this._quickAddInput.value = '';
                    this._acList.hidden = true;
                });

                const nameSpan = document.createElement('span');
                nameSpan.className = 'db-ac-name';
                nameSpan.textContent = card.front?.name || card.baseName;

                const metaSpan = document.createElement('span');
                metaSpan.className = 'db-ac-meta';
                metaSpan.innerHTML = `${renderManaCostHtml(card.front?.manaCost)}<span>${card.setCode === SYNTHETIC_SET_CODE ? 'BASIC' : card.setCode}</span>`;

                item.append(nameSpan, metaSpan);
                return item;
            })
        );
    }

    _renderDrawer() {
        if (this._drawer.hidden) return;
        const query = this._queryInput.value.trim();
        const setCode = this._setSelect.value;

        let results;
        try {
            results = this._searchEngine.filter(this._allCards, query, 'all', setCode);
        } catch {
            results = this._allCards.filter(c => (c.front?.name || '').toLowerCase().includes(query.toLowerCase()));
        }

        this._countEl.textContent = `${results.length} card${results.length === 1 ? '' : 's'}`;
        this._resultsEl.replaceChildren(
            ...results.slice(0, 60).map(card => {
                const tile = document.createElement('div');
                tile.className = 'db-browser-tile';
                tile.addEventListener('mouseenter', () => this._emit('db-preview-card', { card }));

                const visual = createCardVisualNode(card, false);
                visual.addEventListener('click', () => {
                    this._emit('db-add-card', { card, zone: this._quickAddZone.value || 'main', toast: `Added ${card.front?.name || card.baseName}` });
                });

                const actions = document.createElement('div');
                actions.className = 'db-browser-tile-actions';

                const addMain = document.createElement('button');
                addMain.type = 'button';
                addMain.textContent = '+ Main';
                addMain.addEventListener('click', () => this._emit('db-add-card', { card, zone: 'main' }));

                const addSide = document.createElement('button');
                addSide.type = 'button';
                addSide.textContent = '+ Side';
                addSide.addEventListener('click', () => this._emit('db-add-card', { card, zone: 'side' }));

                actions.append(addMain, addSide);
                tile.append(visual, actions);
                return tile;
            })
        );
    }
}

if (!customElements.get('db-card-browser')) customElements.define('db-card-browser', DbCardBrowser);
