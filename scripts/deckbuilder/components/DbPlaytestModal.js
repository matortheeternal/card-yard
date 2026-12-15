import { buildShuffledLibrary } from '../deckStats.js';
import { createCardVisualNode } from '../cardHelpers.js';

export class DbPlaytestModal extends HTMLElement {
    constructor() {
        super();
        this._resolvedMain = [];
        this._library = [];
        this._hand = [];
        this._mulligans = 0;
    }

    connectedCallback() {
        if (this._bound) return;
        this._bound = true;

        this._modal = this.querySelector('#db-playtest-modal');
        this._closeBtn = this.querySelector('#db-playtest-close');
        this._infoEl = this.querySelector('#db-playtest-info');
        this._handGrid = this.querySelector('#db-hand-grid');

        this._closeBtn?.addEventListener('click', () => this.close());
        this._modal?.addEventListener('click', e => { if (e.target === this._modal) this.close(); });
        this.querySelector('#db-hand-new-btn')?.addEventListener('click', () => this._startHand(false));
        this.querySelector('#db-hand-mulligan-btn')?.addEventListener('click', () => this._startHand(true));
        this.querySelector('#db-hand-draw-btn')?.addEventListener('click', () => this._drawNext());
    }

    _emit(name, detail = {}) {
        this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true }));
    }

    open(resolvedMain) {
        this._resolvedMain = resolvedMain || [];
        this._modal.hidden = false;
        this._startHand(false);
    }

    close() {
        if (this._modal) this._modal.hidden = true;
    }

    _startHand(mulligan = false) {
        this._library = buildShuffledLibrary(this._resolvedMain);
        this._mulligans = mulligan ? this._mulligans + 1 : 0;
        const drawCount = Math.min(7, this._library.length);
        this._hand = this._library.splice(0, drawCount);
        this._render();
    }

    _drawNext() {
        if (!this._library.length) {
            this._emit('db-toast', { message: 'Library is empty' });
            return;
        }
        this._hand.push(this._library.shift());
        this._render();
    }

    _render() {
        this._infoEl.textContent = `Hand: ${this._hand.length} · Library: ${this._library.length}${this._mulligans ? ` · Mulligans: ${this._mulligans}` : ''}`;
        this._handGrid.replaceChildren(
            ...this._hand.map(({ card }) => {
                const wrap = document.createElement('div');
                wrap.className = 'db-hand-card';
                wrap.appendChild(createCardVisualNode(card, false));
                return wrap;
            })
        );
    }
}

if (!customElements.get('db-playtest-modal')) customElements.define('db-playtest-modal', DbPlaytestModal);
