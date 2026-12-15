import { CardTile } from '../../components/CardTile.js';
import { groupResolvedEntries, sortResolvedEntries } from '../deckStats.js';
import {
    createCardVisualNode,
    getCardHref,
    getCardImageUrl,
    isBasicLandCard,
    renderManaCostHtml
} from '../cardHelpers.js';
import { attachDragHandlers, wireDropZone } from '../dragDrop.js';

export class DbConstructed extends HTMLElement {
    constructor() {
        super();
        this._isReadOnly = false;
        this._isLimited = false;
    }

    connectedCallback() {
        if (this._bound) return;
        this._bound = true;

        this._viewSelect = this.querySelector('#db-view-select');
        this._groupSelect = this.querySelector('#db-group-select');
        this._sortSelect = this.querySelector('#db-sort-select');
        this._statsToggleBtn = this.querySelector('#db-stats-toggle-btn');

        this._previewCard = this.querySelector('#db-preview-card');
        this._previewMeta = this.querySelector('#db-preview-meta');

        this._zones = {
            commander: this.querySelector('#db-zone-commander'),
            main: this.querySelector('#db-zone-main'),
            side: this.querySelector('#db-zone-side'),
            considering: this.querySelector('#db-zone-considering')
        };
        this._lists = {
            commander: this.querySelector('#db-list-commander'),
            main: this.querySelector('#db-list-main'),
            side: this.querySelector('#db-list-side'),
            considering: this.querySelector('#db-list-considering')
        };
        this._counts = {
            commander: this.querySelector('#db-count-commander'),
            main: this.querySelector('#db-count-main'),
            side: this.querySelector('#db-count-side'),
            considering: this.querySelector('#db-count-considering')
        };

        this._viewSelect?.addEventListener('change', () => this._emit('db-view-pref', { key: 'view', value: this._viewSelect.value }));
        this._groupSelect?.addEventListener('change', () => this._emit('db-view-pref', { key: 'group', value: this._groupSelect.value }));
        this._sortSelect?.addEventListener('change', () => this._emit('db-view-pref', { key: 'sort', value: this._sortSelect.value }));
        this._statsToggleBtn?.addEventListener('click', () => this._emit('db-toggle-stats'));

        for (const [zoneName, zoneEl] of Object.entries(this._zones)) {
            wireDropZone(zoneEl, zoneName, {
                isReadOnly: () => this._isReadOnly,
                onDropCard: detail => this._emit('db-move-card', detail)
            });
        }
    }

    _emit(name, detail = {}) {
        this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true }));
    }

    setCardPreview(card) {
        if (!card || !this._previewCard) return;
        const fullImageUrl = !card.isSyntheticBasic ? getCardImageUrl(card, true) : null;
        const name = card.front?.name || card.baseName || '';

        if (fullImageUrl) {
            this._previewCard.replaceChildren(CardTile.create({ image: fullImageUrl, name }));
        } else {
            this._previewCard.replaceChildren(createCardVisualNode(card, false));
        }

        const href = getCardHref(card);
        this._previewMeta.innerHTML = '';
        if (href) {
            const link = document.createElement('a');
            link.href = href;
            link.target = '_blank';
            link.rel = 'noopener';
            link.textContent = 'Card Page ↗';
            link.title = `Open ${name}`;
            this._previewMeta.appendChild(link);
        }
    }

    render({ deck, zones, stats, viewPrefs, isReadOnly, isLimited, allCards }) {
        this._isReadOnly = isReadOnly;
        this._isLimited = isLimited;

        const browser = this.querySelector('db-card-browser');
        browser?.configure({ allCards, preferredSetCode: deck.setCode || '', enabled: !isReadOnly && !isLimited });

        this._viewSelect.value = viewPrefs.view;
        this._groupSelect.value = viewPrefs.group;
        this._sortSelect.value = viewPrefs.sort;
        this._statsToggleBtn.classList.toggle('db-btn-secondary', viewPrefs.showStats);

        this.querySelector('db-analytics')?.render(stats, viewPrefs.showStats);

        const showCommander = deck.format === 'commander' || zones.commander.length > 0;
        this._zones.commander.hidden = !showCommander;
        this._zones.considering.hidden = isReadOnly && zones.considering.length === 0;
        this._zones.side.hidden = isReadOnly && zones.side.length === 0;

        for (const key of ['commander', 'main', 'side', 'considering']) {
            this._counts[key].textContent = String(zones[key].reduce((s, i) => s + i.entry.qty, 0));
        }

        if (showCommander) this._renderZone(this._lists.commander, zones.commander, 'commander', false, viewPrefs);
        this._renderZone(this._lists.main, zones.main, 'main', true, viewPrefs);
        this._renderZone(this._lists.side, zones.side, 'side', false, viewPrefs);
        this._renderZone(this._lists.considering, zones.considering, 'considering', false, viewPrefs);

        if (!this._previewCard.querySelector('ca-card, img, .db-synthetic-card')) {
            const first = zones.commander[0] || zones.main[0] || zones.side[0];
            if (first) this.setCardPreview(first.card);
        }
    }

    _createTextRow(item, zone) {
        const { entry, card } = item;
        const row = document.createElement('div');
        row.className = 'db-card-row';
        attachDragHandlers(row, zone, entry, this._isReadOnly);
        row.addEventListener('mouseenter', () => this.setCardPreview(card));

        const qtySpan = document.createElement('span');
        qtySpan.className = 'db-row-qty';
        qtySpan.textContent = String(entry.qty);

        const nameSpan = document.createElement('span');
        nameSpan.className = 'db-row-name';
        nameSpan.textContent = card.front?.name || card.baseName || entry.slug;

        const costSpan = document.createElement('span');
        costSpan.className = 'db-row-cost';
        costSpan.innerHTML = renderManaCostHtml(card.front?.manaCost);
        row.append(qtySpan, nameSpan, costSpan);

        if (!this._isReadOnly) {
            const actions = document.createElement('span');
            actions.className = 'db-row-actions';
            if (!this._isLimited || isBasicLandCard(card)) {
                actions.append(
                    this._miniBtn('−', 'Remove one', () => this._emit('db-set-qty', { zone, setCode: entry.setCode, slug: entry.slug, qty: entry.qty - 1 })),
                    this._miniBtn('+', 'Add one', () => this._emit('db-set-qty', { zone, setCode: entry.setCode, slug: entry.slug, qty: entry.qty + 1 }))
                );
            }
            const toZone = zone === 'side' ? 'main' : 'side';
            actions.append(this._miniBtn(
                toZone === 'side' ? 'SB' : 'MB',
                toZone === 'side' ? 'Move one to Sideboard' : 'Move one to Mainboard',
                () => this._emit('db-move-card', { fromZone: zone, toZone, setCode: entry.setCode, slug: entry.slug })
            ));
            row.appendChild(actions);
        }
        return row;
    }

    _createVisualItem(item, zone, itemClass) {
        const { entry, card } = item;
        const elItem = document.createElement('div');
        elItem.className = itemClass;
        attachDragHandlers(elItem, zone, entry, this._isReadOnly);
        elItem.addEventListener('mouseenter', () => this.setCardPreview(card));
        elItem.appendChild(createCardVisualNode(card, false));

        if (entry.qty > 1) {
            const qtyBadge = document.createElement('span');
            qtyBadge.className = 'db-stack-qty';
            qtyBadge.textContent = `${entry.qty}×`;
            elItem.appendChild(qtyBadge);
        }

        if (!this._isReadOnly) {
            const overlay = document.createElement('div');
            overlay.className = 'db-stack-overlay';
            if (!this._isLimited || isBasicLandCard(card)) {
                overlay.append(
                    this._miniBtn('−', 'Remove one', e => { e.stopPropagation(); this._emit('db-set-qty', { zone, setCode: entry.setCode, slug: entry.slug, qty: entry.qty - 1 }); }),
                    this._miniBtn('+', 'Add one', e => { e.stopPropagation(); this._emit('db-set-qty', { zone, setCode: entry.setCode, slug: entry.slug, qty: entry.qty + 1 }); })
                );
            } else {
                const toZone = zone === 'side' ? 'main' : 'side';
                overlay.append(this._miniBtn(
                    toZone === 'side' ? 'SB' : 'MB',
                    toZone === 'side' ? 'Move one to Sideboard' : 'Move one to Mainboard',
                    e => { e.stopPropagation(); this._emit('db-move-card', { fromZone: zone, toZone, setCode: entry.setCode, slug: entry.slug }); }
                ));
            }
            elItem.appendChild(overlay);
        }
        return elItem;
    }

    _miniBtn(text, title, onClick) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'db-mini-btn';
        btn.textContent = text;
        btn.title = title;
        btn.addEventListener('click', onClick);
        return btn;
    }

    _renderZone(container, items, zone, useGrouping, viewPrefs) {
        container.replaceChildren();
        if (!items.length) {
            const empty = document.createElement('p');
            empty.className = 'db-zone-empty';
            empty.textContent = zone === 'main'
                ? (this._isLimited
                    ? 'No cards in Mainboard yet — move cards from Sideboard or switch to Limited view.'
                    : 'No cards yet — use the quick-add bar or Browse Cards above.')
                : 'Empty';
            container.appendChild(empty);
            return;
        }

        const groups = useGrouping
            ? groupResolvedEntries(items, viewPrefs.group, viewPrefs.sort)
            : [{ label: '', count: items.reduce((s, i) => s + i.entry.qty, 0), items: sortResolvedEntries(items, viewPrefs.sort) }];

        const wrapper = document.createElement('div');
        wrapper.className = viewPrefs.view === 'text'
            ? (useGrouping ? 'db-groups-text' : '')
            : viewPrefs.view === 'stacks' ? 'db-groups-stacks' : 'db-groups-grid';

        for (const group of groups) {
            const block = document.createElement('div');
            block.className = viewPrefs.view === 'stacks' ? 'db-stack-col' : viewPrefs.view === 'text' ? 'db-group-block' : '';
            if (group.label) {
                const heading = document.createElement('div');
                heading.className = 'db-group-heading';
                heading.innerHTML = `<span>${group.label}</span><span>${group.count}</span>`;
                block.appendChild(heading);
            }

            if (viewPrefs.view === 'text') {
                for (const item of group.items) block.appendChild(this._createTextRow(item, zone));
            } else {
                const list = document.createElement('div');
                list.className = viewPrefs.view === 'stacks' ? 'db-stack-list' : 'db-visual-grid';
                const cls = viewPrefs.view === 'stacks' ? 'db-stack-item' : 'db-grid-item';
                for (const item of group.items) list.appendChild(this._createVisualItem(item, zone, cls));
                block.appendChild(list);
            }
            wrapper.appendChild(block);
        }
        container.appendChild(wrapper);
    }
}

if (!customElements.get('db-constructed')) customElements.define('db-constructed', DbConstructed);
