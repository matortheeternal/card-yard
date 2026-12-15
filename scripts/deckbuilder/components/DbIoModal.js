import {
    exportDeckToCockatrice,
    exportDeckToText,
    importDeckFromString
} from '../deckFormats.js';

function downloadFile(filename, content, mime = 'text/plain;charset=utf-8') {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
}

export class DbIoModal extends HTMLElement {
    constructor() {
        super();
        this._context = null;
    }

    connectedCallback() {
        if (this._bound) return;
        this._bound = true;

        this._modal = this.querySelector('#db-io-modal');
        this._closeBtn = this.querySelector('#db-io-close');
        this._tabExport = this.querySelector('#db-tab-export');
        this._tabImport = this.querySelector('#db-tab-import');
        this._panelExport = this.querySelector('#db-panel-export');
        this._panelImport = this.querySelector('#db-panel-import');
        this._copyTxtBtn = this.querySelector('#db-copy-txt-btn');
        this._downloadTxtBtn = this.querySelector('#db-download-txt-btn');
        this._downloadCodBtn = this.querySelector('#db-download-cod-btn');
        this._exportPreview = this.querySelector('#db-export-preview');
        this._importFile = this.querySelector('#db-import-file');
        this._importName = this.querySelector('#db-import-name');
        this._importTextarea = this.querySelector('#db-import-textarea');
        this._importWarning = this.querySelector('#db-import-warning');
        this._importReplaceBtn = this.querySelector('#db-import-replace-btn');
        this._importNewBtn = this.querySelector('#db-import-new-btn');

        this._closeBtn?.addEventListener('click', () => this.close());
        this._modal?.addEventListener('click', e => { if (e.target === this._modal) this.close(); });
        this._tabExport?.addEventListener('click', () => this._switchTab('export'));
        this._tabImport?.addEventListener('click', () => this._switchTab('import'));

        this._copyTxtBtn?.addEventListener('click', async () => {
            await navigator.clipboard.writeText(this._exportPreview.value);
            this._emit('db-toast', { message: 'Copied decklist (.txt) to clipboard' });
        });

        this._downloadTxtBtn?.addEventListener('click', () => {
            const deck = this._context?.deck;
            if (!deck) return;
            const slug = deck.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'deck';
            downloadFile(`${slug}.txt`, this._exportPreview.value);
        });

        this._downloadCodBtn?.addEventListener('click', () => {
            const { deck, resolveEntry } = this._context || {};
            if (!deck) return;
            const slug = deck.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'deck';
            downloadFile(`${slug}.cod`, exportDeckToCockatrice(deck, resolveEntry), 'application/xml;charset=utf-8');
        });

        this._importFile?.addEventListener('change', async () => {
            const file = this._importFile.files?.[0];
            if (!file) return;
            this._importTextarea.value = await file.text();
            if (!this._importName.value.trim()) {
                this._importName.value = file.name.replace(/\.[^.]+$/, '');
            }
        });

        this._importNewBtn?.addEventListener('click', () => this._runImport(false));
        this._importReplaceBtn?.addEventListener('click', () => this._runImport(true));
    }

    _emit(name, detail = {}) {
        this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true }));
    }

    open({ tab = 'export', deck, isReadOnly, isLimited, allCards, resolveEntry }) {
        this._context = { deck, isReadOnly, isLimited, allCards, resolveEntry };
        this._modal.hidden = false;
        this._importWarning.hidden = true;
        this._importReplaceBtn.hidden = !deck || isReadOnly || isLimited;
        this._switchTab(tab);
        this._exportPreview.value = deck ? exportDeckToText(deck, resolveEntry) : '';
    }

    close() {
        if (this._modal) this._modal.hidden = true;
    }

    _switchTab(tab) {
        const hasDeck = Boolean(this._context?.deck);
        const isExport = tab === 'export' && hasDeck;
        this._tabExport.hidden = !hasDeck;
        this._tabExport.classList.toggle('is-active', isExport);
        this._tabImport.classList.toggle('is-active', !isExport);
        this._panelExport.hidden = !isExport;
        this._panelImport.hidden = isExport;
    }

    _runImport(replaceCurrent) {
        const raw = this._importTextarea.value.trim();
        if (!raw) return;

        const { deck, allCards } = this._context || {};
        const result = importDeckFromString(raw, allCards || [], deck?.setCode || '');
        if (result.unmatched.length > 0) {
            this._importWarning.hidden = false;
            this._importWarning.textContent = `Could not match ${result.unmatched.length} card(s): ${result.unmatched.slice(0, 6).join(', ')}${result.unmatched.length > 6 ? '…' : ''}`;
        } else {
            this._importWarning.hidden = true;
        }

        const totalImported = Object.values(result.zones).reduce(
            (sum, z) => sum + z.reduce((s, e) => s + e.qty, 0),
            0
        );
        if (totalImported === 0) {
            this._importWarning.hidden = false;
            this._importWarning.textContent = 'No matching cards were found in this site’s sets.';
            return;
        }

        this.close();
        this._emit('db-import-deck', {
            replaceCurrent,
            zones: result.zones,
            name: this._importName.value.trim() || result.name || 'Imported Deck',
            totalImported
        });
    }
}

if (!customElements.get('db-io-modal')) customElements.define('db-io-modal', DbIoModal);
