import { buildDeckShareUrl, shortenShareUrl } from '../deckCodec.js';

export class DbShareModal extends HTMLElement {
    connectedCallback() {
        if (this._bound) return;
        this._bound = true;

        this._modal = this.querySelector('#db-share-modal');
        this._closeBtn = this.querySelector('#db-share-close');
        this._fullInput = this.querySelector('#db-share-full-input');
        this._fullLen = this.querySelector('#db-share-full-len');
        this._copyFullBtn = this.querySelector('#db-share-copy-full');
        this._shortenBtn = this.querySelector('#db-share-shorten-btn');
        this._shortRow = this.querySelector('#db-share-short-row');
        this._shortInput = this.querySelector('#db-share-short-input');
        this._copyShortBtn = this.querySelector('#db-share-copy-short');
        this._shortError = this.querySelector('#db-share-short-error');

        this._closeBtn?.addEventListener('click', () => this.close());
        this._modal?.addEventListener('click', e => { if (e.target === this._modal) this.close(); });

        this._copyFullBtn?.addEventListener('click', async () => {
            await navigator.clipboard.writeText(this._fullInput.value);
            this._emit('db-toast', { message: 'Copied direct share link' });
        });

        this._copyShortBtn?.addEventListener('click', async () => {
            await navigator.clipboard.writeText(this._shortInput.value);
            this._emit('db-toast', { message: 'Copied short link' });
        });

        this._shortenBtn?.addEventListener('click', () => this._shorten());
    }

    _emit(name, detail = {}) {
        this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true }));
    }

    async open(deck) {
        if (!deck) return;
        try {
            const base = new URL('deckbuilder', document.baseURI).toString();
            const shareUrl = await buildDeckShareUrl(deck, base);
            this._fullInput.value = shareUrl;
            this._fullLen.textContent = String(shareUrl.length);
            this._shortRow.hidden = true;
            this._shortInput.value = '';
            this._shortError.hidden = true;
            this._shortenBtn.disabled = false;
            this._shortenBtn.textContent = 'Generate Short Link';
            this._modal.hidden = false;
        } catch (err) {
            console.error('Share link error:', err);
            this._emit('db-toast', { message: 'Could not generate share link' });
        }
    }

    close() {
        if (this._modal) this._modal.hidden = true;
    }

    async _shorten() {
        const longUrl = this._fullInput.value;
        if (!longUrl) return;
        this._shortenBtn.disabled = true;
        this._shortenBtn.textContent = 'Shortening…';
        this._shortError.hidden = true;
        try {
            const shortUrl = await shortenShareUrl(longUrl);
            this._shortInput.value = shortUrl;
            this._shortRow.hidden = false;
            this._shortenBtn.textContent = 'Shortened';
            try {
                await navigator.clipboard.writeText(shortUrl);
                this._emit('db-toast', { message: `Copied short link: ${shortUrl}` });
            } catch {
                this._emit('db-toast', { message: 'Short link ready' });
            }
        } catch (err) {
            this._shortError.textContent = `Could not shorten URL (${err.message}). Note: local/private URLs cannot be shortened by is.gd — use the Direct Link above instead.`;
            this._shortError.hidden = false;
            this._shortenBtn.disabled = false;
            this._shortenBtn.textContent = 'Retry Short Link';
        }
    }
}

if (!customElements.get('db-share-modal')) customElements.define('db-share-modal', DbShareModal);
