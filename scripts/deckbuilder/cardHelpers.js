import { DEFAULT_THUMBNAIL_WIDTH, getDisplayImageUrl } from '../components/thumbnails.js';
import {
    SYNTHETIC_SET_CODE,
    getBasicLandMeta,
    resolveBasicLandCard
} from './basicLands.js';

let thumbnailWidth = null;

export function getThumbWidth() {
    if (thumbnailWidth === null) {
        const meta = document.querySelector('meta[name="card-thumbnail-width"]');
        thumbnailWidth = meta ? parseInt(meta.content, 10) || DEFAULT_THUMBNAIL_WIDTH : 0;
    }
    return thumbnailWidth || null;
}

export function getCardImageUrl(card, fullSize = false) {
    if (!card || card.isSyntheticBasic) return '';
    const front = card.imageExports?.front;
    if (!front) return '';
    const filePath = typeof front === 'string' ? front : front.filePath;
    if (!filePath) return '';
    const hash = typeof front === 'object' && front.hash ? `?h=${front.hash}` : '';
    const full = `${card.imageExportPath || ''}${filePath}${hash}`;
    return fullSize ? full : getDisplayImageUrl(full, getThumbWidth());
}

export function getCardHref(card) {
    if (!card || card.isSyntheticBasic || !card.setCode || !card.slug) return '';
    return `sets/${card.setCode}/cards/${card.slug}`;
}

export function isBasicLandCard(card) {
    return Boolean(card && (card.isSyntheticBasic || /\bbasic\b/i.test(card.front?.superType || '')));
}

export function resolveCardEntry(entry, allCards, cardLookup, preferredSetCode = '') {
    if (!entry) return null;
    if (entry.setCode === SYNTHETIC_SET_CODE) {
        return resolveBasicLandCard(entry.slug, allCards, preferredSetCode);
    }
    const found = cardLookup.get(`${entry.setCode}|${entry.slug}`);
    if (found) return found;

    const basic = resolveBasicLandCard(entry.slug, allCards, preferredSetCode);
    if (basic) return basic;

    const bySlug = allCards.find(c => c.slug === entry.slug);
    if (bySlug) return bySlug;

    return {
        setCode: entry.setCode || '',
        slug: entry.slug,
        baseName: entry.slug,
        color: 'C',
        colors: '',
        rarity: 'common',
        front: {
            name: entry.slug.replace(/-/g, ' '),
            superType: 'Unknown Card',
            manaCost: [],
            cmc: 0
        },
        isMissing: true
    };
}

export function renderSymbolHtml(symbol) {
    const clean = String(symbol).replace(/[{}]/g, '').replaceAll('/', '').toUpperCase();
    return `<abbr class="card-symbol" style="background-image:url('resources/symbols/${clean}.svg')" title="{${symbol}}">{${symbol}}</abbr>`;
}

export function renderManaCostHtml(manaCost) {
    if (!Array.isArray(manaCost) || !manaCost.length) return '';
    return manaCost.map(renderSymbolHtml).join('');
}

export function createSyntheticBasicNode(card) {
    const meta = card.basicMeta || getBasicLandMeta(card.front?.name || card.slug) || { code: 'C', name: 'Wastes', manaSymbol: 'C' };
    const div = document.createElement('div');
    div.className = `db-synthetic-card db-synthetic-${meta.code}`;
    div.innerHTML = `
        <div class="db-synthetic-top">${meta.name}</div>
        <div class="db-synthetic-center">
            <img src="resources/symbols/${meta.manaSymbol}.svg" alt="${meta.name}">
        </div>
        <div class="db-synthetic-bottom">Basic Land${meta.code === 'C' ? '' : ` — ${meta.name}`}</div>
    `;
    return div;
}

export function createCardVisualNode(card, fullSize = false) {
    if (card.isSyntheticBasic) return createSyntheticBasicNode(card);

    const imgUrl = getCardImageUrl(card, fullSize);
    if (!imgUrl) {
        const fallback = document.createElement('div');
        fallback.className = 'db-synthetic-card db-synthetic-C';
        fallback.innerHTML = `
            <div class="db-synthetic-top">${card.front?.name || card.baseName}</div>
            <div class="db-synthetic-center"><span>${card.front?.superType || ''}</span></div>
            <div class="db-synthetic-bottom">${card.setCode || ''}</div>
        `;
        return fallback;
    }

    const img = document.createElement('img');
    img.src = imgUrl;
    img.alt = card.front?.name || card.baseName || '';
    img.loading = 'lazy';
    img.dataset.fullImage = getCardImageUrl(card, true);
    return img;
}

export function formatDate(ts) {
    if (!ts) return '';
    try {
        return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    } catch {
        return '';
    }
}

export function formatFormatLabel(format) {
    switch (format) {
        case 'commander': return 'Commander';
        case 'limited': return 'Limited';
        case 'custom': return 'Custom';
        default: return 'Constructed';
    }
}
