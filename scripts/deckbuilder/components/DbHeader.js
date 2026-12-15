import { renderSymbolHtml } from '../cardHelpers.js';

export class DbHeader extends HTMLElement {
    connectedCallback() {
        if (this._bound) return;
        this._bound = true;

        this._sharedBanner = this.querySelector('#db-shared-banner');
        this._cloneSharedBtn = this.querySelector('#db-clone-shared-btn');
        this._backBtn = this.querySelector('#db-back-btn');
        this._titleInput = this.querySelector('#db-title-input');
        this._formatSelect = this.querySelector('#db-format-select');
        this._identityPips = this.querySelector('#db-identity-pips');
        this._countBadge = this.querySelector('#db-count-badge');
        this._modeConstructedBtn = this.querySelector('#db-mode-constructed');
        this._modeLimitedBtn = this.querySelector('#db-mode-limited');
        this._shareBtn = this.querySelector('#db-share-btn');
        this._ioBtn = this.querySelector('#db-io-btn');
        this._playtestBtn = this.querySelector('#db-playtest-btn');

        this._backBtn?.addEventListener('click', () => this._emit('db-go-hub'));
        this._cloneSharedBtn?.addEventListener('click', () => this._emit('db-clone-deck'));
        this._titleInput?.addEventListener('input', () => {
            this._emit('db-rename-deck', { name: this._titleInput.value.trim() || 'Untitled Deck' });
        });
        this._formatSelect?.addEventListener('change', () => {
            this._emit('db-change-format', { format: this._formatSelect.value });
        });
        this._modeConstructedBtn?.addEventListener('click', () => this._emit('db-switch-mode', { mode: 'constructed' }));
        this._modeLimitedBtn?.addEventListener('click', () => this._emit('db-switch-mode', { mode: 'limited' }));
        this._shareBtn?.addEventListener('click', () => this._emit('db-open-share'));
        this._ioBtn?.addEventListener('click', () => this._emit('db-open-io', { tab: 'export' }));
        this._playtestBtn?.addEventListener('click', () => this._emit('db-open-playtest'));
    }

    _emit(name, detail = {}) {
        this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true }));
    }

    render({ deck, stats, sideCount, mode, isReadOnly, isLimited }) {
        this._sharedBanner.hidden = !isReadOnly;
        this._titleInput.value = deck.name;
        this._titleInput.readOnly = isReadOnly;
        this._formatSelect.value = deck.format;
        this._formatSelect.disabled = isReadOnly || isLimited;

        this._identityPips.innerHTML = stats.colorIdentity.length
            ? stats.colorIdentity.map(renderSymbolHtml).join('')
            : '';

        const targetLabel = deck.format === 'commander' ? ' / 100'
            : deck.format === 'limited' ? ' / 40'
                : deck.format === 'constructed' ? ' / 60' : '';
        this._countBadge.textContent = `${stats.totalCards}${targetLabel} main${sideCount ? ` · ${sideCount} side` : ''}`;

        this._modeConstructedBtn.classList.toggle('is-active', mode === 'constructed');
        this._modeLimitedBtn.classList.toggle('is-active', mode === 'limited');
    }
}

if (!customElements.get('db-header')) customElements.define('db-header', DbHeader);
