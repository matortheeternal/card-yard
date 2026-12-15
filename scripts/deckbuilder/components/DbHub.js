import { computeDeckStats } from '../deckStats.js';
import { formatDate, formatFormatLabel, renderSymbolHtml } from '../cardHelpers.js';

export class DbHub extends HTMLElement {
    connectedCallback() {
        if (this._bound) return;
        this._bound = true;

        this.querySelector('#hub-new-constructed-btn')?.addEventListener('click', () => {
            this._emit('db-create-deck', { name: 'New Constructed Deck', format: 'constructed', mode: 'constructed' });
        });
        this.querySelector('#hub-new-commander-btn')?.addEventListener('click', () => {
            this._emit('db-create-deck', { name: 'New Commander Deck', format: 'commander', mode: 'constructed' });
        });
        this.querySelector('#hub-import-btn')?.addEventListener('click', () => {
            this._emit('db-open-io', { tab: 'import' });
        });
    }

    _emit(name, detail = {}) {
        this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true }));
    }

    render(decks, resolveEntry) {
        const emptyEl = this.querySelector('#hub-empty');
        const gridEl = this.querySelector('#hub-deck-grid');
        if (!gridEl) return;

        if (emptyEl) emptyEl.hidden = decks.length > 0;
        gridEl.replaceChildren();

        for (const deck of decks) {
            const mainEntries = [
                ...(deck.zones.commander || []),
                ...(deck.zones.main || [])
            ].map(entry => ({ entry, card: resolveEntry(entry, deck.setCode) }));
            const sideCount = (deck.zones.side || []).reduce((s, e) => s + e.qty, 0);
            const stats = computeDeckStats(mainEntries);

            const card = document.createElement('article');
            card.className = 'db-deck-card';
            card.addEventListener('click', () => this._emit('db-open-deck', { deckId: deck.id }));

            const pipsHtml = stats.colorIdentity.length
                ? stats.colorIdentity.map(renderSymbolHtml).join('')
                : renderSymbolHtml('C');

            card.innerHTML = `
                <div class="db-deck-card-top">
                    <div class="db-deck-card-title"></div>
                    <span class="db-identity-pips">${pipsHtml}</span>
                </div>
                <div class="db-deck-card-meta">
                    <span class="db-badge db-badge-accent">${formatFormatLabel(deck.format)}</span>
                    <span class="db-badge">${deck.mode === 'limited' ? 'Limited UI' : 'Constructed UI'}</span>
                    <span>${stats.totalCards} main${sideCount ? ` · ${sideCount} side` : ''}</span>
                </div>
                <div class="db-deck-card-meta">
                    <span>Updated ${formatDate(deck.updatedAt)}</span>
                </div>
                <div class="db-deck-card-actions">
                    <button type="button" class="db-btn db-btn-secondary db-btn-sm" data-action="open">Open</button>
                    <button type="button" class="db-btn db-btn-ghost db-btn-sm" data-action="duplicate">Duplicate</button>
                    <button type="button" class="db-btn db-btn-danger db-btn-sm" data-action="delete" style="margin-left:auto;">Delete</button>
                </div>
            `;
            card.querySelector('.db-deck-card-title').textContent = deck.name;

            card.querySelector('[data-action="open"]').addEventListener('click', e => {
                e.stopPropagation();
                this._emit('db-open-deck', { deckId: deck.id });
            });
            card.querySelector('[data-action="duplicate"]').addEventListener('click', e => {
                e.stopPropagation();
                this._emit('db-duplicate-deck', { deckId: deck.id, name: deck.name });
            });
            card.querySelector('[data-action="delete"]').addEventListener('click', e => {
                e.stopPropagation();
                this._emit('db-delete-deck', { deckId: deck.id, name: deck.name });
            });

            gridEl.appendChild(card);
        }
    }
}

if (!customElements.get('db-hub')) customElements.define('db-hub', DbHub);
