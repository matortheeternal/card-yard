import { SearchEngine } from './search/SearchEngine.js';
import { CardTile } from './components/CardTile.js';
import { DEFAULT_THUMBNAIL_WIDTH, getDisplayImageUrl } from './components/thumbnails.js';
import {
    WUBRG_BASICS,
    SYNTHETIC_SET_CODE,
    getBasicLandMeta,
    resolveBasicLandCard,
    suggestBasicLands,
} from './deckbuilder/basicLands.js';
import {
    decodeDeckFromHash,
    buildDeckShareUrl,
    shortenShareUrl,
} from './deckbuilder/deckCodec.js';
import {
    exportDeckToText,
    exportDeckToCockatrice,
    importDeckFromString,
} from './deckbuilder/deckFormats.js';
import {
    LIMITED_CURVE_BUCKETS,
    computeDeckStats,
    getLimitedCurveBucket,
    groupResolvedEntries,
    isCreatureCard,
    sortResolvedEntries,
    buildShuffledLibrary,
} from './deckbuilder/deckStats.js';
import {
    listDecks,
    getDeck,
    saveDeck,
    createDeck,
    duplicateDeck,
    deleteDeck,
} from './deckbuilder/deckStorage.js';

// ============================================================
// State
// ============================================================

const searchEngine = new SearchEngine();
let allCards = [];
let cardLookup = new Map();
let thumbnailWidth = null;

let activeDeck = null;
let isReadOnly = false;
let viewPrefs = {
    view: 'text',       // text | stacks | grid
    group: 'type',      // type | cmc | color | rarity
    sort: 'cmc',        // cmc | name | color | rarity
    showStats: false,
    splitCreatures: true,
    poolSort: 'cmc',
    poolColors: new Set(),
};

let autocompleteResults = [];
let autocompleteIndex = -1;
let dragPayload = null;
let toastTimer = null;

// Playtest state
let playtestLibrary = [];
let playtestHand = [];
let playtestMulligans = 0;

const el = {};

// ============================================================
// Helpers
// ============================================================

function cacheElements() {
    el.toast = document.getElementById('db-toast');
    el.viewHub = document.getElementById('view-hub');
    el.hubEmpty = document.getElementById('hub-empty');
    el.hubGrid = document.getElementById('hub-deck-grid');
    el.hubNewConstructed = document.getElementById('hub-new-constructed-btn');
    el.hubNewCommander = document.getElementById('hub-new-commander-btn');
    el.hubImportBtn = document.getElementById('hub-import-btn');

    el.viewWorkspace = document.getElementById('view-workspace');
    el.sharedBanner = document.getElementById('db-shared-banner');
    el.cloneSharedBtn = document.getElementById('db-clone-shared-btn');
    el.backBtn = document.getElementById('db-back-btn');
    el.titleInput = document.getElementById('db-title-input');
    el.identityPips = document.getElementById('db-identity-pips');
    el.formatSelect = document.getElementById('db-format-select');
    el.countBadge = document.getElementById('db-count-badge');
    el.modeConstructedBtn = document.getElementById('db-mode-constructed');
    el.modeLimitedBtn = document.getElementById('db-mode-limited');
    el.playtestBtn = document.getElementById('db-playtest-btn');
    el.ioBtn = document.getElementById('db-io-btn');
    el.shareBtn = document.getElementById('db-share-btn');

    // Constructed
    el.wsConstructed = document.getElementById('workspace-constructed');
    el.quickAddWrap = document.getElementById('db-quickadd-wrap');
    el.quickAddInput = document.getElementById('db-quickadd-input');
    el.quickAddZone = document.getElementById('db-quickadd-zone');
    el.acList = document.getElementById('db-autocomplete-list');
    el.browseToggleBtn = document.getElementById('db-browse-toggle-btn');
    el.viewSelect = document.getElementById('db-view-select');
    el.groupSelect = document.getElementById('db-group-select');
    el.sortSelect = document.getElementById('db-sort-select');
    el.statsToggleBtn = document.getElementById('db-stats-toggle-btn');

    el.browserDrawer = document.getElementById('db-browser-drawer');
    el.browserQuery = document.getElementById('db-browser-query');
    el.browserSet = document.getElementById('db-browser-set');
    el.browserCount = document.getElementById('db-browser-count');
    el.browserCloseBtn = document.getElementById('db-browser-close-btn');
    el.browserBasics = document.getElementById('db-browser-basics');
    el.browserResults = document.getElementById('db-browser-results');

    el.analytics = document.getElementById('db-analytics');
    el.curveChart = document.getElementById('db-curve-chart');
    el.analyticsSummary = document.getElementById('db-analytics-summary');

    el.previewCard = document.getElementById('db-preview-card');
    el.previewMeta = document.getElementById('db-preview-meta');

    el.zoneCommander = document.getElementById('db-zone-commander');
    el.zoneMain = document.getElementById('db-zone-main');
    el.zoneSide = document.getElementById('db-zone-side');
    el.zoneConsidering = document.getElementById('db-zone-considering');
    el.listCommander = document.getElementById('db-list-commander');
    el.listMain = document.getElementById('db-list-main');
    el.listSide = document.getElementById('db-list-side');
    el.listConsidering = document.getElementById('db-list-considering');
    el.countCommander = document.getElementById('db-count-commander');
    el.countMain = document.getElementById('db-count-main');
    el.countSide = document.getElementById('db-count-side');
    el.countConsidering = document.getElementById('db-count-considering');

    // Limited
    el.wsLimited = document.getElementById('workspace-limited');
    el.limDeck = document.getElementById('db-limited-deck');
    el.limPool = document.getElementById('db-limited-pool');
    el.limDeckCount = document.getElementById('lim-deck-count');
    el.limPoolCount = document.getElementById('lim-pool-count');
    el.limSplitCreatures = document.getElementById('lim-split-creatures');
    el.limDeckColumns = document.getElementById('lim-deck-columns');
    el.limStatSpells = document.getElementById('lim-stat-spells');
    el.limStatCreatures = document.getElementById('lim-stat-creatures');
    el.limStatLands = document.getElementById('lim-stat-lands');
    el.limStatAvg = document.getElementById('lim-stat-avg');
    el.limStatPips = document.getElementById('lim-stat-pips');
    el.limBasicBar = document.getElementById('lim-basic-bar');
    el.limBasicSteppers = document.getElementById('lim-basic-steppers');
    el.limAutoLandsBtn = document.getElementById('lim-autolands-btn');
    el.limColorFilters = document.getElementById('lim-color-filters');
    el.limPoolSort = document.getElementById('lim-pool-sort');
    el.limPoolGrid = document.getElementById('lim-pool-grid');

    // Import/Export Modal
    el.ioModal = document.getElementById('db-io-modal');
    el.ioClose = document.getElementById('db-io-close');
    el.tabExport = document.getElementById('db-tab-export');
    el.tabImport = document.getElementById('db-tab-import');
    el.panelExport = document.getElementById('db-panel-export');
    el.panelImport = document.getElementById('db-panel-import');
    el.copyTxtBtn = document.getElementById('db-copy-txt-btn');
    el.downloadTxtBtn = document.getElementById('db-download-txt-btn');
    el.downloadCodBtn = document.getElementById('db-download-cod-btn');
    el.exportPreview = document.getElementById('db-export-preview');
    el.importFile = document.getElementById('db-import-file');
    el.importName = document.getElementById('db-import-name');
    el.importTextarea = document.getElementById('db-import-textarea');
    el.importWarning = document.getElementById('db-import-warning');
    el.importReplaceBtn = document.getElementById('db-import-replace-btn');
    el.importNewBtn = document.getElementById('db-import-new-btn');

    // Share Modal
    el.shareModal = document.getElementById('db-share-modal');
    el.shareClose = document.getElementById('db-share-close');
    el.shareFullInput = document.getElementById('db-share-full-input');
    el.shareFullLen = document.getElementById('db-share-full-len');
    el.shareCopyFull = document.getElementById('db-share-copy-full');
    el.shareShortenBtn = document.getElementById('db-share-shorten-btn');
    el.shareShortRow = document.getElementById('db-share-short-row');
    el.shareShortInput = document.getElementById('db-share-short-input');
    el.shareCopyShort = document.getElementById('db-share-copy-short');
    el.shareShortError = document.getElementById('db-share-short-error');

    // Playtest Modal
    el.playtestModal = document.getElementById('db-playtest-modal');
    el.playtestClose = document.getElementById('db-playtest-close');
    el.handNewBtn = document.getElementById('db-hand-new-btn');
    el.handMulliganBtn = document.getElementById('db-hand-mulligan-btn');
    el.handDrawBtn = document.getElementById('db-hand-draw-btn');
    el.playtestInfo = document.getElementById('db-playtest-info');
    el.handGrid = document.getElementById('db-hand-grid');
}

function showToast(message) {
    el.toast.textContent = message;
    el.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
        el.toast.hidden = true;
    }, 2600);
}

function getThumbWidth() {
    if (thumbnailWidth === null) {
        const meta = document.querySelector('meta[name="card-thumbnail-width"]');
        thumbnailWidth = meta ? parseInt(meta.content, 10) || DEFAULT_THUMBNAIL_WIDTH : 0;
    }
    return thumbnailWidth || null;
}

function getCardImageUrl(card, fullSize = false) {
    if (!card || card.isSyntheticBasic) return '';
    const front = card.imageExports?.front;
    if (!front) return '';
    const filePath = typeof front === 'string' ? front : front.filePath;
    if (!filePath) return '';
    const hash = typeof front === 'object' && front.hash ? `?h=${front.hash}` : '';
    const full = `${card.imageExportPath || ''}${filePath}${hash}`;
    return fullSize ? full : getDisplayImageUrl(full, getThumbWidth());
}

function getCardHref(card) {
    if (!card || card.isSyntheticBasic || !card.setCode || !card.slug) return '';
    return `sets/${card.setCode}/cards/${card.slug}`;
}

function resolveCardEntry(entry) {
    if (!entry) return null;
    if (entry.setCode === SYNTHETIC_SET_CODE) {
        return resolveBasicLandCard(entry.slug, allCards, activeDeck?.setCode || '');
    }
    const key = `${entry.setCode}|${entry.slug}`;
    const found = cardLookup.get(key);
    if (found) return found;

    // Fallback: basic land by slug or any set with matching slug
    const basic = resolveBasicLandCard(entry.slug, allCards, activeDeck?.setCode || '');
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
            cmc: 0,
        },
        isMissing: true,
    };
}

function renderSymbolHtml(symbol) {
    const clean = String(symbol).replace(/[{}]/g, '').replaceAll('/', '').toUpperCase();
    return `<abbr class="card-symbol" style="background-image:url('resources/symbols/${clean}.svg')" title="{${symbol}}">{${symbol}}</abbr>`;
}

function renderManaCostHtml(manaCost) {
    if (!Array.isArray(manaCost) || !manaCost.length) return '';
    return manaCost.map(renderSymbolHtml).join('');
}

function createSyntheticBasicNode(card) {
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

function createCardVisualNode(card, fullSize = false) {
    if (card.isSyntheticBasic) {
        return createSyntheticBasicNode(card);
    }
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

function formatDate(ts) {
    if (!ts) return '';
    try {
        return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    } catch {
        return '';
    }
}

function formatFormatLabel(format) {
    switch (format) {
        case 'commander': return 'Commander';
        case 'limited': return 'Limited';
        case 'custom': return 'Custom';
        default: return 'Constructed';
    }
}

// ============================================================
// Deck Mutations (auto-saved when not read-only)
// ============================================================

function persistActiveDeck() {
    if (!activeDeck || isReadOnly) return;
    activeDeck = saveDeck(activeDeck);
}

function addCardToZone(card, zone = 'main', delta = 1) {
    if (!activeDeck || isReadOnly || !card) return;
    const list = activeDeck.zones[zone];
    if (!list) return;

    const setCode = card.setCode || SYNTHETIC_SET_CODE;
    const slug = card.slug;
    const existing = list.find(e => e.setCode === setCode && e.slug === slug);
    if (existing) {
        existing.qty += delta;
        if (existing.qty <= 0) {
            activeDeck.zones[zone] = list.filter(e => e !== existing);
        }
    } else if (delta > 0) {
        list.push({ setCode, slug, qty: delta });
    }

    persistActiveDeck();
    renderWorkspace();
}

function setCardQtyInZone(zone, setCode, slug, newQty) {
    if (!activeDeck || isReadOnly) return;
    const list = activeDeck.zones[zone];
    if (!list) return;

    const idx = list.findIndex(e => e.setCode === setCode && e.slug === slug);
    if (newQty <= 0) {
        if (idx >= 0) list.splice(idx, 1);
    } else if (idx >= 0) {
        list[idx].qty = newQty;
    } else {
        list.push({ setCode, slug, qty: newQty });
    }

    persistActiveDeck();
    renderWorkspace();
}

function moveOneCard(fromZone, toZone, setCode, slug) {
    if (!activeDeck || isReadOnly || fromZone === toZone) return;
    const source = activeDeck.zones[fromZone];
    const target = activeDeck.zones[toZone];
    if (!source || !target) return;

    const entry = source.find(e => e.setCode === setCode && e.slug === slug);
    if (!entry) return;

    entry.qty -= 1;
    if (entry.qty <= 0) {
        activeDeck.zones[fromZone] = source.filter(e => e !== entry);
    }

    const dest = target.find(e => e.setCode === setCode && e.slug === slug);
    if (dest) {
        dest.qty += 1;
    } else {
        target.push({ setCode, slug, qty: 1 });
    }

    persistActiveDeck();
    renderWorkspace();
}

function getBasicLandCountInMain(code) {
    if (!activeDeck) return 0;
    const meta = getBasicLandMeta(code);
    if (!meta) return 0;
    let total = 0;
    for (const entry of activeDeck.zones.main) {
        const card = resolveCardEntry(entry);
        const name = (card?.front?.name || card?.baseName || '').toLowerCase();
        if (name === meta.name.toLowerCase()) {
            total += entry.qty;
        }
    }
    return total;
}

function setBasicLandCountInMain(code, count) {
    if (!activeDeck || isReadOnly) return;
    const meta = getBasicLandMeta(code);
    if (!meta) return;

    // Remove existing entries for this basic land in mainboard
    activeDeck.zones.main = activeDeck.zones.main.filter(entry => {
        const card = resolveCardEntry(entry);
        const name = (card?.front?.name || card?.baseName || '').toLowerCase();
        return name !== meta.name.toLowerCase();
    });

    if (count > 0) {
        const basicCard = resolveBasicLandCard(code, allCards, activeDeck.setCode);
        activeDeck.zones.main.push({
            setCode: basicCard.setCode,
            slug: basicCard.slug,
            qty: count,
        });
    }

    persistActiveDeck();
    renderWorkspace();
}

function isLimitedDeck() {
    return Boolean(activeDeck && activeDeck.format === 'limited');
}

function isBasicLandCard(card) {
    return Boolean(card && (card.isSyntheticBasic || /\bbasic\b/i.test(card.front?.superType || '')));
}

function applyAutoBasicLands() {
    if (!activeDeck || isReadOnly) return;
    const commanderCount = (activeDeck.zones.commander || []).reduce((s, e) => s + (e.qty || 0), 0);
    const targetSize = activeDeck.format === 'commander'
        ? Math.max(0, 100 - commanderCount)
        : activeDeck.format === 'constructed'
            ? 60
            : 40;
    const resolvedMain = activeDeck.zones.main.map(entry => ({
        card: resolveCardEntry(entry),
        qty: entry.qty,
    }));
    const suggested = suggestBasicLands(resolvedMain, targetSize);

    for (const basic of WUBRG_BASICS) {
        setBasicLandCountInMain(basic.code, suggested[basic.code] || 0);
    }

    const totalAdded = Object.values(suggested).reduce((a, b) => a + b, 0);
    showToast(totalAdded > 0 ? `Suggested ${totalAdded} basic lands` : 'Deck is already at or above target size');
}

// ============================================================
// Navigation & Routing
// ============================================================

function setHash(hashStr) {
    const base = window.location.pathname + window.location.search;
    const target = hashStr ? `${base}#${hashStr}` : base;
    history.replaceState(null, '', target);
}

function openHub() {
    activeDeck = null;
    isReadOnly = false;
    setHash('');
    el.viewWorkspace.hidden = true;
    el.viewHub.hidden = false;
    renderHub();
}

function openLocalDeck(deckId) {
    const deck = getDeck(deckId);
    if (!deck) {
        openHub();
        return;
    }
    activeDeck = deck;
    isReadOnly = false;
    setHash(`id=${encodeURIComponent(deck.id)}`);
    el.viewHub.hidden = true;
    el.viewWorkspace.hidden = false;
    renderWorkspace();
}

function openSharedDeck(deck, readOnly = true) {
    activeDeck = deck;
    isReadOnly = readOnly;
    el.viewHub.hidden = true;
    el.viewWorkspace.hidden = false;
    renderWorkspace();
}

async function handleInitialRoute() {
    const rawHash = window.location.hash.replace(/^#/, '');
    if (!rawHash) {
        openHub();
        return;
    }

    const params = new URLSearchParams(rawHash);
    const encoded = params.get('d');
    const localId = params.get('id');

    if (encoded) {
        try {
            const decoded = await decodeDeckFromHash(encoded);
            if (params.get('edit') === 'new') {
                // Handoff from Draft or Sealed Simulator: save immediately as a local Limited deck
                const saved = createDeck(decoded);
                showToast(`Loaded "${saved.name}" into Limited Deckbuilder`);
                openLocalDeck(saved.id);
                return;
            }
            openSharedDeck(decoded, true);
            return;
        } catch (err) {
            console.error('Failed to decode deck hash:', err);
            showToast('Could not read shared deck link.');
            openHub();
            return;
        }
    }

    if (localId) {
        openLocalDeck(localId);
        return;
    }

    openHub();
}

// ============================================================
// Render: My Decks Hub
// ============================================================

function renderHub() {
    const decks = listDecks();
    el.hubEmpty.hidden = decks.length > 0;
    el.hubGrid.replaceChildren();

    for (const deck of decks) {
        const mainEntries = [
            ...(deck.zones.commander || []),
            ...(deck.zones.main || []),
        ].map(entry => ({ entry, card: resolveCardEntry(entry) }));
        const sideCount = (deck.zones.side || []).reduce((s, e) => s + e.qty, 0);
        const stats = computeDeckStats(mainEntries);

        const card = document.createElement('article');
        card.className = 'db-deck-card';
        card.addEventListener('click', () => openLocalDeck(deck.id));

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
            openLocalDeck(deck.id);
        });
        card.querySelector('[data-action="duplicate"]').addEventListener('click', e => {
            e.stopPropagation();
            const copy = duplicateDeck(deck.id);
            if (copy) {
                showToast(`Duplicated "${deck.name}"`);
                renderHub();
            }
        });
        card.querySelector('[data-action="delete"]').addEventListener('click', e => {
            e.stopPropagation();
            if (confirm(`Delete "${deck.name}"?`)) {
                deleteDeck(deck.id);
                renderHub();
            }
        });

        el.hubGrid.appendChild(card);
    }
}

// ============================================================
// Render: Workspace Header & Mode Switching
// ============================================================

function getResolvedZone(zone) {
    return (activeDeck?.zones?.[zone] || []).map(entry => ({
        entry,
        card: resolveCardEntry(entry),
    }));
}

function renderWorkspace() {
    if (!activeDeck) return;

    const mainPlusCmd = [
        ...getResolvedZone('commander'),
        ...getResolvedZone('main'),
    ];
    const sideResolved = getResolvedZone('side');
    const stats = computeDeckStats(mainPlusCmd);
    const sideCount = sideResolved.reduce((sum, item) => sum + item.entry.qty, 0);

    // Banner & Read-Only state
    const limitedLocked = isLimitedDeck();
    el.sharedBanner.hidden = !isReadOnly;
    el.titleInput.value = activeDeck.name;
    el.titleInput.readOnly = isReadOnly;
    el.formatSelect.value = activeDeck.format;
    el.formatSelect.disabled = isReadOnly || limitedLocked;

    el.identityPips.innerHTML = stats.colorIdentity.length
        ? stats.colorIdentity.map(renderSymbolHtml).join('')
        : '';

    const targetLabel = activeDeck.format === 'commander'
        ? ' / 100'
        : activeDeck.format === 'limited'
            ? ' / 40'
            : activeDeck.format === 'constructed'
                ? ' / 60'
                : '';
    el.countBadge.textContent = `${stats.totalCards}${targetLabel} main${sideCount ? ` · ${sideCount} side` : ''}`;

    // In read-only shared view, default to Moxfield-style Constructed presentation unless user clicks Limited
    const mode = activeDeck.mode === 'limited' && !isReadOnly ? 'limited' : (activeDeck.viewOverrideMode || (isReadOnly ? 'constructed' : activeDeck.mode));

    el.modeConstructedBtn.classList.toggle('is-active', mode === 'constructed');
    el.modeLimitedBtn.classList.toggle('is-active', mode === 'limited');

    el.wsConstructed.hidden = mode !== 'constructed';
    el.wsLimited.hidden = mode !== 'limited';

    if (mode === 'constructed') {
        renderConstructedWorkspace(stats);
    } else {
        renderLimitedWorkspace(stats);
    }
}

// ============================================================
// Render: Constructed Mode (Moxfield-inspired)
// ============================================================

function setCardPreview(card) {
    if (!card) return;
    const fullImageUrl = !card.isSyntheticBasic ? getCardImageUrl(card, true) : null;
    const name = card.front?.name || card.baseName || '';

    if (fullImageUrl) {
        el.previewCard.replaceChildren(CardTile.create({
            image: fullImageUrl,
            name
        }));
    } else {
        el.previewCard.replaceChildren(createCardVisualNode(card, false));
    }

    const href = getCardHref(card);
    const type = card.front?.superType || '';
    el.previewMeta.innerHTML = '';

    const infoSpan = document.createElement('span');
    infoSpan.textContent = `${type}${card.setCode && card.setCode !== SYNTHETIC_SET_CODE ? ` · ${card.setCode}` : ''}`;
    el.previewMeta.appendChild(infoSpan);

    if (href) {
        const link = document.createElement('a');
        link.href = href;
        link.target = '_blank';
        link.rel = 'noopener';
        link.textContent = 'Card Page ↗';
        link.title = `Open ${name}`;
        el.previewMeta.appendChild(link);
    }
}

function renderAnalytics(stats) {
    el.analytics.hidden = !viewPrefs.showStats;
    if (!viewPrefs.showStats) return;

    const maxBucket = Math.max(1, ...stats.curve.map(b => b.total));
    el.curveChart.replaceChildren(
        ...stats.curve.map(bucket => {
            const col = document.createElement('div');
            col.className = 'db-curve-col';
            const creaturePct = (bucket.creatures / maxBucket) * 100;
            const nonCreaturePct = (bucket.nonCreatures / maxBucket) * 100;

            col.innerHTML = `
                <span class="db-curve-count">${bucket.total || ''}</span>
                <div class="db-curve-bar-wrap" title="${bucket.creatures} creatures, ${bucket.nonCreatures} non-creatures">
                    <div class="db-curve-seg-noncreature" style="height:${nonCreaturePct}%"></div>
                    <div class="db-curve-seg-creature" style="height:${creaturePct}%"></div>
                </div>
                <span class="db-curve-label">${bucket.label}</span>
            `;
            return col;
        })
    );

    const pipsHtml = ['W', 'U', 'B', 'R', 'G']
        .filter(c => stats.pips[c] > 0)
        .map(c => `<span>${renderSymbolHtml(c)} ${Math.round(stats.pips[c] * 10) / 10}</span>`)
        .join('');

    el.analyticsSummary.innerHTML = `
        <div class="db-analytics-row">
            <span class="db-stat-pill">${stats.spellCount} Spells</span>
            <span class="db-stat-pill">${stats.creatureCount} Creatures</span>
            <span class="db-stat-pill">${stats.nonCreatureSpellCount} Non-Creatures</span>
            <span class="db-stat-pill">${stats.landCount} Lands</span>
            <span class="db-stat-pill">Avg MV: ${stats.avgCmc.toFixed(2)}</span>
        </div>
        <div class="db-analytics-row">
            <span style="color:var(--color-text-muted);font-size:0.68rem;">Color Pips:</span>
            ${pipsHtml || '<span style="color:var(--color-text-muted);font-size:0.68rem;">None</span>'}
        </div>
        <div class="db-analytics-legend">
            <span><span class="db-legend-dot" style="background:var(--color-accent)"></span>Creatures</span>
            <span><span class="db-legend-dot" style="background:#6da8d6"></span>Non-Creatures</span>
        </div>
    `;
}

function attachDragHandlers(node, zone, entry) {
    if (isReadOnly) return;
    node.draggable = true;
    node.addEventListener('dragstart', e => {
        dragPayload = { fromZone: zone, setCode: entry.setCode, slug: entry.slug };
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', `${zone}|${entry.setCode}|${entry.slug}`);
    });
    node.addEventListener('dragend', () => {
        dragPayload = null;
    });
}

function createConstructedTextRow(item, zone) {
    const { entry, card } = item;
    const row = document.createElement('div');
    row.className = 'db-card-row';
    attachDragHandlers(row, zone, entry);
    row.addEventListener('mouseenter', () => setCardPreview(card));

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

    if (!isReadOnly) {
        const actions = document.createElement('span');
        actions.className = 'db-row-actions';
        const allowQtyEdit = !isLimitedDeck() || isBasicLandCard(card);

        if (allowQtyEdit) {
            const minusBtn = document.createElement('button');
            minusBtn.type = 'button';
            minusBtn.className = 'db-mini-btn';
            minusBtn.textContent = '−';
            minusBtn.title = 'Remove one';
            minusBtn.addEventListener('click', () => setCardQtyInZone(zone, entry.setCode, entry.slug, entry.qty - 1));

            const plusBtn = document.createElement('button');
            plusBtn.type = 'button';
            plusBtn.className = 'db-mini-btn';
            plusBtn.textContent = '+';
            plusBtn.title = 'Add one';
            plusBtn.addEventListener('click', () => setCardQtyInZone(zone, entry.setCode, entry.slug, entry.qty + 1));

            actions.append(minusBtn, plusBtn);
        }

        const moveTarget = zone === 'side' ? 'main' : 'side';
        const moveBtn = document.createElement('button');
        moveBtn.type = 'button';
        moveBtn.className = 'db-mini-btn';
        moveBtn.textContent = moveTarget === 'side' ? 'SB' : 'MB';
        moveBtn.title = moveTarget === 'side' ? 'Move one to Sideboard' : 'Move one to Mainboard';
        moveBtn.addEventListener('click', () => moveOneCard(zone, moveTarget, entry.setCode, entry.slug));

        actions.append(moveBtn);
        row.appendChild(actions);
    }

    return row;
}

function createConstructedCardVisualItem(item, zone, itemClass) {
    const { entry, card } = item;
    const elItem = document.createElement('div');
    elItem.className = itemClass;
    attachDragHandlers(elItem, zone, entry);
    elItem.addEventListener('mouseenter', () => setCardPreview(card));

    elItem.appendChild(createCardVisualNode(card, false));

    if (entry.qty > 1) {
        const qtyBadge = document.createElement('span');
        qtyBadge.className = 'db-stack-qty';
        qtyBadge.textContent = `${entry.qty}×`;
        elItem.appendChild(qtyBadge);
    }

    if (!isReadOnly) {
        const overlay = document.createElement('div');
        overlay.className = 'db-stack-overlay';
        const allowQtyEdit = !isLimitedDeck() || isBasicLandCard(card);

        if (allowQtyEdit) {
            const minusBtn = document.createElement('button');
            minusBtn.type = 'button';
            minusBtn.className = 'db-mini-btn';
            minusBtn.textContent = '−';
            minusBtn.addEventListener('click', e => {
                e.stopPropagation();
                setCardQtyInZone(zone, entry.setCode, entry.slug, entry.qty - 1);
            });

            const plusBtn = document.createElement('button');
            plusBtn.type = 'button';
            plusBtn.className = 'db-mini-btn';
            plusBtn.textContent = '+';
            plusBtn.addEventListener('click', e => {
                e.stopPropagation();
                setCardQtyInZone(zone, entry.setCode, entry.slug, entry.qty + 1);
            });

            overlay.append(minusBtn, plusBtn);
        } else {
            const moveTarget = zone === 'side' ? 'main' : 'side';
            const moveBtn = document.createElement('button');
            moveBtn.type = 'button';
            moveBtn.className = 'db-mini-btn';
            moveBtn.textContent = moveTarget === 'side' ? 'SB' : 'MB';
            moveBtn.title = moveTarget === 'side' ? 'Move one to Sideboard' : 'Move one to Mainboard';
            moveBtn.addEventListener('click', e => {
                e.stopPropagation();
                moveOneCard(zone, moveTarget, entry.setCode, entry.slug);
            });
            overlay.append(moveBtn);
        }

        elItem.appendChild(overlay);
    }

    return elItem;
}

function renderZoneContent(container, items, zone, useGrouping = true) {
    container.replaceChildren();
    if (!items.length) {
        const empty = document.createElement('p');
        empty.className = 'db-zone-empty';
        empty.textContent = zone === 'main'
            ? (isLimitedDeck()
                ? 'No cards in Mainboard yet — move cards from Sideboard or switch to Limited view.'
                : 'No cards yet — use the quick-add bar or Browse Cards above.')
            : 'Empty';
        container.appendChild(empty);
        return;
    }

    const groups = useGrouping
        ? groupResolvedEntries(items, viewPrefs.group, viewPrefs.sort)
        : [{ label: '', count: items.reduce((s, i) => s + i.entry.qty, 0), items: sortResolvedEntries(items, viewPrefs.sort) }];

    if (viewPrefs.view === 'text') {
        const wrapper = document.createElement('div');
        wrapper.className = useGrouping ? 'db-groups-text' : '';
        for (const group of groups) {
            const block = document.createElement('div');
            block.className = 'db-group-block';
            if (group.label) {
                const heading = document.createElement('div');
                heading.className = 'db-group-heading';
                heading.innerHTML = `<span>${group.label}</span><span>${group.count}</span>`;
                block.appendChild(heading);
            }
            for (const item of group.items) {
                block.appendChild(createConstructedTextRow(item, zone));
            }
            wrapper.appendChild(block);
        }
        container.appendChild(wrapper);
    } else if (viewPrefs.view === 'stacks') {
        const wrapper = document.createElement('div');
        wrapper.className = 'db-groups-stacks';
        for (const group of groups) {
            const col = document.createElement('div');
            col.className = 'db-stack-col';
            if (group.label) {
                const heading = document.createElement('div');
                heading.className = 'db-group-heading';
                heading.innerHTML = `<span>${group.label}</span><span>${group.count}</span>`;
                col.appendChild(heading);
            }
            const stack = document.createElement('div');
            stack.className = 'db-stack-list';
            for (const item of group.items) {
                stack.appendChild(createConstructedCardVisualItem(item, zone, 'db-stack-item'));
            }
            col.appendChild(stack);
            wrapper.appendChild(col);
        }
        container.appendChild(wrapper);
    } else {
        const wrapper = document.createElement('div');
        wrapper.className = 'db-groups-grid';
        for (const group of groups) {
            const block = document.createElement('div');
            if (group.label) {
                const heading = document.createElement('div');
                heading.className = 'db-group-heading';
                heading.innerHTML = `<span>${group.label}</span><span>${group.count}</span>`;
                block.appendChild(heading);
            }
            const grid = document.createElement('div');
            grid.className = 'db-visual-grid';
            for (const item of group.items) {
                grid.appendChild(createConstructedCardVisualItem(item, zone, 'db-grid-item'));
            }
            block.appendChild(grid);
            wrapper.appendChild(block);
        }
        container.appendChild(wrapper);
    }
}

function renderConstructedWorkspace(stats) {
    const canAddArbitrary = !isReadOnly && !isLimitedDeck();
    el.quickAddWrap.hidden = !canAddArbitrary;
    if (!canAddArbitrary) el.browserDrawer.hidden = true;

    el.viewSelect.value = viewPrefs.view;
    el.groupSelect.value = viewPrefs.group;
    el.sortSelect.value = viewPrefs.sort;
    el.statsToggleBtn.classList.toggle('db-btn-secondary', viewPrefs.showStats);

    renderAnalytics(stats);

    const cmdItems = getResolvedZone('commander');
    const mainItems = getResolvedZone('main');
    const sideItems = getResolvedZone('side');
    const consItems = getResolvedZone('considering');

    const showCommander = activeDeck.format === 'commander' || cmdItems.length > 0;
    el.zoneCommander.hidden = !showCommander;
    el.zoneConsidering.hidden = isReadOnly && consItems.length === 0;
    el.zoneSide.hidden = isReadOnly && sideItems.length === 0;

    el.countCommander.textContent = String(cmdItems.reduce((s, i) => s + i.entry.qty, 0));
    el.countMain.textContent = String(mainItems.reduce((s, i) => s + i.entry.qty, 0));
    el.countSide.textContent = String(sideItems.reduce((s, i) => s + i.entry.qty, 0));
    el.countConsidering.textContent = String(consItems.reduce((s, i) => s + i.entry.qty, 0));

    if (showCommander) renderZoneContent(el.listCommander, cmdItems, 'commander', false);
    renderZoneContent(el.listMain, mainItems, 'main', true);
    renderZoneContent(el.listSide, sideItems, 'side', false);
    renderZoneContent(el.listConsidering, consItems, 'considering', false);

    // Seed sticky preview with first card if currently empty
    if (!el.previewCard.querySelector('img, .db-synthetic-card')) {
        const first = cmdItems[0] || mainItems[0] || sideItems[0];
        if (first) setCardPreview(first.card);
    }
}

// ============================================================
// Render: Limited Mode (MTG Arena / Draftmancer-inspired)
// ============================================================

function expandEntriesToInstances(resolvedItems) {
    const instances = [];
    for (const item of resolvedItems) {
        for (let i = 0; i < item.entry.qty; i++) {
            instances.push(item);
        }
    }
    return instances;
}

function renderLimitedWorkspace(stats) {
    const mainItems = getResolvedZone('main');
    const sideItems = getResolvedZone('side');

    const mainCount = mainItems.reduce((s, i) => s + i.entry.qty, 0);
    const poolCount = sideItems.reduce((s, i) => s + i.entry.qty, 0);
    const commanderCount = (activeDeck.zones.commander || []).reduce((s, e) => s + (e.qty || 0), 0);
    const formatTarget = activeDeck.format === 'commander'
        ? Math.max(0, 100 - commanderCount)
        : activeDeck.format === 'constructed'
            ? 60
            : activeDeck.format === 'limited'
                ? 40
                : 0;

    el.limDeckCount.textContent = formatTarget ? `${mainCount} / ${formatTarget}` : String(mainCount);
    el.limAutoLandsBtn.title = `Suggest basic lands to reach ${formatTarget || 40} cards based on mana pips`;
    el.limPoolCount.textContent = String(poolCount);
    el.limSplitCreatures.checked = viewPrefs.splitCreatures;
    el.limPoolSort.value = viewPrefs.poolSort;

    // Middle Stats Bar
    el.limStatSpells.textContent = `${stats.spellCount} Spells`;
    el.limStatCreatures.textContent = `${stats.creatureCount} Creatures`;
    el.limStatLands.textContent = `${stats.landCount} Lands`;
    el.limStatAvg.textContent = `Avg MV ${stats.avgCmc.toFixed(2)}`;
    el.limStatPips.innerHTML = ['W', 'U', 'B', 'R', 'G']
        .filter(c => stats.pips[c] > 0)
        .map(c => `${renderSymbolHtml(c)}${Math.round(stats.pips[c] * 10) / 10}`)
        .join(' ');

    // Basic Lands Stepper
    el.limBasicBar.hidden = isReadOnly;
    if (!isReadOnly) {
        el.limBasicSteppers.replaceChildren(
            ...WUBRG_BASICS.map(basic => {
                const count = getBasicLandCountInMain(basic.code);
                const wrap = document.createElement('div');
                wrap.className = 'db-basic-stepper';
                wrap.title = basic.name;

                const minus = document.createElement('button');
                minus.type = 'button';
                minus.textContent = '−';
                minus.addEventListener('click', () => setBasicLandCountInMain(basic.code, Math.max(0, count - 1)));

                const sym = document.createElement('span');
                sym.innerHTML = renderSymbolHtml(basic.manaSymbol);

                const num = document.createElement('span');
                num.className = 'db-basic-stepper-count';
                num.textContent = String(count);

                const plus = document.createElement('button');
                plus.type = 'button';
                plus.textContent = '+';
                plus.addEventListener('click', () => setBasicLandCountInMain(basic.code, count + 1));

                wrap.append(minus, sym, num, plus);
                return wrap;
            })
        );
    }

    // Top Pane: Mainboard Curve Columns
    const bucketMap = new Map(LIMITED_CURVE_BUCKETS.map(b => [b, []]));
    for (const inst of expandEntriesToInstances(sortResolvedEntries(mainItems, 'cmc'))) {
        const bucket = getLimitedCurveBucket(inst.card);
        bucketMap.get(bucket).push(inst);
    }

    el.limDeckColumns.replaceChildren(
        ...LIMITED_CURVE_BUCKETS.map(bucketLabel => {
            const col = document.createElement('div');
            col.className = 'db-lim-col';
            const items = bucketMap.get(bucketLabel) || [];

            const header = document.createElement('div');
            header.className = 'db-lim-col-header';
            const colTitle = bucketLabel === 'Lands' ? 'Lands' : `MV ${bucketLabel}`;
            const countLabel = `(${items.length} card${items.length === 1 ? '' : 's'})`;
            header.innerHTML = `<span>${colTitle}</span><span>${countLabel}</span>`;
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
                    attachDragHandlers(cardEl, 'main', item.entry);
                    cardEl.appendChild(createCardVisualNode(item.card, false));
                    if (!isReadOnly) {
                        cardEl.addEventListener('click', () => {
                            // If it's a basic land, decrement rather than cluttering pool unless user prefers
                            const isBasic = item.card.isSyntheticBasic || /\bbasic\b/i.test(item.card.front?.superType || '');
                            if (isBasic) {
                                setCardQtyInZone('main', item.entry.setCode, item.entry.slug, item.entry.qty - 1);
                            } else {
                                moveOneCard('main', 'side', item.entry.setCode, item.entry.slug);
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

    // Bottom Pane: Pool / Sideboard with Color Filters
    for (const btn of el.limColorFilters.querySelectorAll('.db-color-filter')) {
        btn.classList.toggle('is-active', viewPrefs.poolColors.has(btn.dataset.color));
    }

    let filteredPool = sideItems;
    if (viewPrefs.poolColors.size > 0) {
        filteredPool = sideItems.filter(({ card }) => viewPrefs.poolColors.has(card.color || 'C'));
    }
    const sortedPool = sortResolvedEntries(filteredPool, viewPrefs.poolSort);
    const poolInstances = expandEntriesToInstances(sortedPool);

    el.limPoolGrid.replaceChildren();
    if (!poolInstances.length) {
        const empty = document.createElement('p');
        empty.className = 'db-zone-empty';
        empty.textContent = sideItems.length
            ? 'No pool cards match the active color filter.'
            : 'Your sideboard / pool is empty.';
        el.limPoolGrid.appendChild(empty);
        return;
    }

    for (const item of poolInstances) {
        const cardEl = document.createElement('div');
        cardEl.className = 'db-pool-card';
        cardEl.title = isReadOnly
            ? (item.card.front?.name || '')
            : `Click to add "${item.card.front?.name || item.entry.slug}" to deck`;
        attachDragHandlers(cardEl, 'side', item.entry);
        cardEl.appendChild(createCardVisualNode(item.card, false));
        if (!isReadOnly) {
            cardEl.addEventListener('click', () => {
                moveOneCard('side', 'main', item.entry.setCode, item.entry.slug);
            });
        }
        el.limPoolGrid.appendChild(cardEl);
    }
}

// ============================================================
// Quick-Add Autocomplete & Slide-Out Visual Browser
// ============================================================

function updateAutocomplete() {
    const query = el.quickAddInput.value.trim();
    if (!query) {
        autocompleteResults = [];
        autocompleteIndex = -1;
        el.acList.hidden = true;
        return;
    }

    const qLower = query.toLowerCase();
    const matches = [];

    // Include matching basic lands first if exact/prefix match
    for (const basic of WUBRG_BASICS) {
        if (basic.name.toLowerCase().includes(qLower)) {
            matches.push(resolveBasicLandCard(basic.code, allCards, activeDeck?.setCode || ''));
        }
    }

    // Search catalog by name (prefix matches prioritized)
    const prefixMatches = [];
    const subMatches = [];
    for (const card of allCards) {
        const name = (card.front?.name || card.baseName || '').toLowerCase();
        if (!name.includes(qLower)) continue;
        // Avoid duplicating basic land already added
        if (matches.some(m => m.setCode === card.setCode && m.slug === card.slug)) continue;
        if (name.startsWith(qLower)) prefixMatches.push(card);
        else subMatches.push(card);
    }

    autocompleteResults = [...matches, ...prefixMatches, ...subMatches].slice(0, 12);
    autocompleteIndex = autocompleteResults.length > 0 ? 0 : -1;
    renderAutocomplete();
}

function renderAutocomplete() {
    if (!autocompleteResults.length) {
        el.acList.hidden = true;
        return;
    }

    el.acList.hidden = false;
    el.acList.replaceChildren(
        ...autocompleteResults.map((card, idx) => {
            const item = document.createElement('div');
            item.className = `db-ac-item${idx === autocompleteIndex ? ' is-selected' : ''}`;
            item.addEventListener('mouseenter', () => {
                autocompleteIndex = idx;
                setCardPreview(card);
            });
            item.addEventListener('mousedown', e => {
                e.preventDefault();
                addCardToZone(card, el.quickAddZone.value, 1);
                el.quickAddInput.value = '';
                el.acList.hidden = true;
                showToast(`Added ${card.front?.name || card.baseName}`);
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

function renderBrowserDrawer() {
    if (el.browserDrawer.hidden) return;
    const query = el.browserQuery.value.trim();
    const setCode = el.browserSet.value;

    let results;
    try {
        results = searchEngine.filter(allCards, query, 'all', setCode);
    } catch {
        results = allCards.filter(c => (c.front?.name || '').toLowerCase().includes(query.toLowerCase()));
    }

    el.browserCount.textContent = `${results.length} card${results.length === 1 ? '' : 's'}`;
    const slice = results.slice(0, 60);

    el.browserResults.replaceChildren(
        ...slice.map(card => {
            const tile = document.createElement('div');
            tile.className = 'db-browser-tile';
            tile.addEventListener('mouseenter', () => setCardPreview(card));

            const visual = createCardVisualNode(card, false);
            visual.addEventListener('click', () => {
                addCardToZone(card, el.quickAddZone.value || 'main', 1);
                showToast(`Added ${card.front?.name || card.baseName}`);
            });

            const actions = document.createElement('div');
            actions.className = 'db-browser-tile-actions';

            const addMain = document.createElement('button');
            addMain.type = 'button';
            addMain.textContent = '+ Main';
            addMain.addEventListener('click', () => addCardToZone(card, 'main', 1));

            const addSide = document.createElement('button');
            addSide.type = 'button';
            addSide.textContent = '+ Side';
            addSide.addEventListener('click', () => addCardToZone(card, 'side', 1));

            actions.append(addMain, addSide);
            tile.append(visual, actions);
            return tile;
        })
    );
}

// ============================================================
// Modals: Import/Export & Sample Hand
// ============================================================

function openIoModal(tab = 'export') {
    el.ioModal.hidden = false;
    el.importWarning.hidden = true;
    el.importReplaceBtn.hidden = !activeDeck || isReadOnly || isLimitedDeck();
    switchIoTab(tab);

    if (activeDeck) {
        el.exportPreview.value = exportDeckToText(activeDeck, resolveCardEntry);
    } else {
        el.exportPreview.value = '';
    }
}

function switchIoTab(tab) {
    const isExport = tab === 'export' && Boolean(activeDeck);
    el.tabExport.hidden = !activeDeck;
    el.tabExport.classList.toggle('is-active', isExport);
    el.tabImport.classList.toggle('is-active', !isExport);
    el.panelExport.hidden = !isExport;
    el.panelImport.hidden = isExport;
}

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

function runImport(replaceCurrent) {
    const raw = el.importTextarea.value.trim();
    if (!raw) return;

    const result = importDeckFromString(raw, allCards, activeDeck?.setCode || '');
    if (result.unmatched.length > 0) {
        el.importWarning.hidden = false;
        el.importWarning.textContent = `Could not match ${result.unmatched.length} card(s): ${result.unmatched.slice(0, 6).join(', ')}${result.unmatched.length > 6 ? '…' : ''}`;
    } else {
        el.importWarning.hidden = true;
    }

    const totalImported = Object.values(result.zones).reduce(
        (sum, z) => sum + z.reduce((s, e) => s + e.qty, 0),
        0
    );
    if (totalImported === 0) {
        el.importWarning.hidden = false;
        el.importWarning.textContent = 'No matching cards were found in this site’s sets.';
        return;
    }

    if (replaceCurrent && activeDeck && !isReadOnly) {
        activeDeck.zones = result.zones;
        if (el.importName.value.trim()) activeDeck.name = el.importName.value.trim();
        persistActiveDeck();
        el.ioModal.hidden = true;
        renderWorkspace();
        showToast(`Imported ${totalImported} cards into "${activeDeck.name}"`);
    } else {
        const format = result.zones.commander.length > 0 ? 'commander' : 'constructed';
        const created = createDeck({
            name: el.importName.value.trim() || result.name || 'Imported Deck',
            format,
            mode: 'constructed',
            zones: result.zones,
        });
        el.ioModal.hidden = true;
        openLocalDeck(created.id);
        showToast(`Imported "${created.name}" (${totalImported} cards)`);
    }
}

function startSampleHand(mulligan = false) {
    if (!activeDeck) return;
    const resolvedMain = getResolvedZone('main');
    playtestLibrary = buildShuffledLibrary(resolvedMain);
    playtestMulligans = mulligan ? playtestMulligans + 1 : 0;
    const drawCount = Math.min(7, playtestLibrary.length);
    playtestHand = playtestLibrary.splice(0, drawCount);
    renderPlaytestHand();
}

function drawNextPlaytestCard() {
    if (!playtestLibrary.length) {
        showToast('Library is empty');
        return;
    }
    playtestHand.push(playtestLibrary.shift());
    renderPlaytestHand();
}

function renderPlaytestHand() {
    el.playtestInfo.textContent = `Hand: ${playtestHand.length} · Library: ${playtestLibrary.length}${playtestMulligans ? ` · Mulligans: ${playtestMulligans}` : ''}`;
    el.handGrid.replaceChildren(
        ...playtestHand.map(({ card }) => {
            const wrap = document.createElement('div');
            wrap.className = 'db-hand-card';
            wrap.appendChild(createCardVisualNode(card, false));
            return wrap;
        })
    );
}

// ============================================================
// Event Wiring
// ============================================================

function wireDropZone(zoneEl, targetZone) {
    zoneEl.addEventListener('dragover', e => {
        if (!dragPayload || isReadOnly || dragPayload.fromZone === targetZone) return;
        e.preventDefault();
        zoneEl.classList.add('is-drag-over');
    });
    zoneEl.addEventListener('dragleave', () => {
        zoneEl.classList.remove('is-drag-over');
    });
    zoneEl.addEventListener('drop', e => {
        zoneEl.classList.remove('is-drag-over');
        if (!dragPayload || isReadOnly || dragPayload.fromZone === targetZone) return;
        e.preventDefault();
        moveOneCard(dragPayload.fromZone, targetZone, dragPayload.setCode, dragPayload.slug);
    });
}

function bindEvents() {
    // Hub
    el.hubNewConstructed.addEventListener('click', () => {
        const deck = createDeck({ name: 'New Constructed Deck', format: 'constructed', mode: 'constructed' });
        openLocalDeck(deck.id);
    });
    el.hubNewCommander.addEventListener('click', () => {
        const deck = createDeck({ name: 'New Commander Deck', format: 'commander', mode: 'constructed' });
        openLocalDeck(deck.id);
    });
    el.hubImportBtn.addEventListener('click', () => openIoModal('import'));

    // Workspace header
    el.backBtn.addEventListener('click', openHub);
    el.cloneSharedBtn.addEventListener('click', () => {
        if (!activeDeck) return;
        const copy = createDeck({
            name: activeDeck.name,
            format: activeDeck.format,
            mode: activeDeck.mode,
            setCode: activeDeck.setCode,
            zones: activeDeck.zones,
        });
        showToast(`Saved "${copy.name}" to My Decks`);
        openLocalDeck(copy.id);
    });

    el.titleInput.addEventListener('input', () => {
        if (!activeDeck || isReadOnly) return;
        activeDeck.name = el.titleInput.value.trim() || 'Untitled Deck';
        persistActiveDeck();
    });

    el.formatSelect.addEventListener('change', () => {
        if (!activeDeck || isReadOnly || isLimitedDeck()) return;
        activeDeck.format = el.formatSelect.value;
        persistActiveDeck();
        renderWorkspace();
    });

    const switchMode = newMode => {
        if (!activeDeck) return;
        if (isReadOnly) {
            activeDeck.viewOverrideMode = newMode;
        } else {
            activeDeck.mode = newMode;
            persistActiveDeck();
        }
        renderWorkspace();
    };
    el.modeConstructedBtn.addEventListener('click', () => switchMode('constructed'));
    el.modeLimitedBtn.addEventListener('click', () => switchMode('limited'));

    el.shareBtn.addEventListener('click', async () => {
        if (!activeDeck) return;
        try {
            const base = new URL('deckbuilder', document.baseURI).toString();
            const shareUrl = await buildDeckShareUrl(activeDeck, base);
            el.shareFullInput.value = shareUrl;
            el.shareFullLen.textContent = String(shareUrl.length);
            el.shareShortRow.hidden = true;
            el.shareShortInput.value = '';
            el.shareShortError.hidden = true;
            el.shareShortenBtn.disabled = false;
            el.shareShortenBtn.textContent = 'Generate Short Link';
            el.shareModal.hidden = false;
        } catch (err) {
            console.error('Share link error:', err);
            showToast('Could not generate share link');
        }
    });

    el.shareClose.addEventListener('click', () => { el.shareModal.hidden = true; });
    el.shareModal.addEventListener('click', e => { if (e.target === el.shareModal) el.shareModal.hidden = true; });
    el.shareCopyFull.addEventListener('click', async () => {
        await navigator.clipboard.writeText(el.shareFullInput.value);
        showToast('Copied direct share link');
    });
    el.shareCopyShort.addEventListener('click', async () => {
        await navigator.clipboard.writeText(el.shareShortInput.value);
        showToast('Copied short link');
    });
    el.shareShortenBtn.addEventListener('click', async () => {
        const longUrl = el.shareFullInput.value;
        if (!longUrl) return;
        el.shareShortenBtn.disabled = true;
        el.shareShortenBtn.textContent = 'Shortening…';
        el.shareShortError.hidden = true;
        try {
            const shortUrl = await shortenShareUrl(longUrl);
            el.shareShortInput.value = shortUrl;
            el.shareShortRow.hidden = false;
            el.shareShortenBtn.textContent = 'Shortened';
            try {
                await navigator.clipboard.writeText(shortUrl);
                showToast(`Copied short link: ${shortUrl}`);
            } catch {
                showToast('Short link ready');
            }
        } catch (err) {
            el.shareShortError.textContent = `Could not shorten URL (${err.message}). Note: local/private URLs cannot be shortened by is.gd — use the Direct Link above instead.`;
            el.shareShortError.hidden = false;
            el.shareShortenBtn.disabled = false;
            el.shareShortenBtn.textContent = 'Retry Short Link';
        }
    });

    el.ioBtn.addEventListener('click', () => openIoModal('export'));
    el.playtestBtn.addEventListener('click', () => {
        el.playtestModal.hidden = false;
        startSampleHand(false);
    });

    // Quick-Add
    el.quickAddInput.addEventListener('input', updateAutocomplete);
    el.quickAddInput.addEventListener('focus', updateAutocomplete);
    el.quickAddInput.addEventListener('blur', () => {
        setTimeout(() => { el.acList.hidden = true; }, 140);
    });
    el.quickAddInput.addEventListener('keydown', e => {
        if (el.acList.hidden || !autocompleteResults.length) return;
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            autocompleteIndex = (autocompleteIndex + 1) % autocompleteResults.length;
            renderAutocomplete();
            setCardPreview(autocompleteResults[autocompleteIndex]);
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            autocompleteIndex = (autocompleteIndex - 1 + autocompleteResults.length) % autocompleteResults.length;
            renderAutocomplete();
            setCardPreview(autocompleteResults[autocompleteIndex]);
        } else if (e.key === 'Enter') {
            e.preventDefault();
            const chosen = autocompleteResults[Math.max(0, autocompleteIndex)];
            if (chosen) {
                const targetZone = e.shiftKey ? 'side' : el.quickAddZone.value;
                addCardToZone(chosen, targetZone, 1);
                el.quickAddInput.value = '';
                el.acList.hidden = true;
                showToast(`Added ${chosen.front?.name || chosen.baseName} to ${targetZone}`);
            }
        } else if (e.key === 'Escape') {
            el.acList.hidden = true;
        }
    });

    // Visual Browser Drawer
    el.browseToggleBtn.addEventListener('click', () => {
        el.browserDrawer.hidden = !el.browserDrawer.hidden;
        if (!el.browserDrawer.hidden) {
            renderBrowserDrawer();
            el.browserQuery.focus();
        }
    });
    el.browserCloseBtn.addEventListener('click', () => { el.browserDrawer.hidden = true; });
    el.browserQuery.addEventListener('input', renderBrowserDrawer);
    el.browserSet.addEventListener('change', renderBrowserDrawer);
    el.browserBasics.addEventListener('click', e => {
        const btn = e.target.closest('[data-basic]');
        if (!btn) return;
        const basicCard = resolveBasicLandCard(btn.dataset.basic, allCards, activeDeck?.setCode || '');
        if (basicCard) {
            addCardToZone(basicCard, el.quickAddZone.value || 'main', 1);
            showToast(`Added ${basicCard.front?.name}`);
        }
    });

    // View / Group / Sort / Stats
    el.viewSelect.addEventListener('change', () => { viewPrefs.view = el.viewSelect.value; renderWorkspace(); });
    el.groupSelect.addEventListener('change', () => { viewPrefs.group = el.groupSelect.value; renderWorkspace(); });
    el.sortSelect.addEventListener('change', () => { viewPrefs.sort = el.sortSelect.value; renderWorkspace(); });
    el.statsToggleBtn.addEventListener('click', () => { viewPrefs.showStats = !viewPrefs.showStats; renderWorkspace(); });

    // Limited controls
    el.limSplitCreatures.addEventListener('change', () => {
        viewPrefs.splitCreatures = el.limSplitCreatures.checked;
        renderWorkspace();
    });
    el.limAutoLandsBtn.addEventListener('click', applyAutoBasicLands);
    el.limPoolSort.addEventListener('change', () => {
        viewPrefs.poolSort = el.limPoolSort.value;
        renderWorkspace();
    });
    el.limColorFilters.addEventListener('click', e => {
        const btn = e.target.closest('.db-color-filter');
        if (!btn) return;
        const c = btn.dataset.color;
        if (viewPrefs.poolColors.has(c)) viewPrefs.poolColors.delete(c);
        else viewPrefs.poolColors.add(c);
        renderWorkspace();
    });

    // Drag & Drop Zones
    wireDropZone(el.zoneCommander, 'commander');
    wireDropZone(el.zoneMain, 'main');
    wireDropZone(el.zoneSide, 'side');
    wireDropZone(el.zoneConsidering, 'considering');
    wireDropZone(el.limDeck, 'main');
    wireDropZone(el.limPool, 'side');

    // IO Modal
    el.ioClose.addEventListener('click', () => { el.ioModal.hidden = true; });
    el.ioModal.addEventListener('click', e => { if (e.target === el.ioModal) el.ioModal.hidden = true; });
    el.tabExport.addEventListener('click', () => switchIoTab('export'));
    el.tabImport.addEventListener('click', () => switchIoTab('import'));
    el.copyTxtBtn.addEventListener('click', async () => {
        await navigator.clipboard.writeText(el.exportPreview.value);
        showToast('Copied decklist (.txt) to clipboard');
    });
    el.downloadTxtBtn.addEventListener('click', () => {
        if (!activeDeck) return;
        const slug = activeDeck.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'deck';
        downloadFile(`${slug}.txt`, el.exportPreview.value);
    });
    el.downloadCodBtn.addEventListener('click', () => {
        if (!activeDeck) return;
        const slug = activeDeck.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'deck';
        downloadFile(`${slug}.cod`, exportDeckToCockatrice(activeDeck, resolveCardEntry), 'application/xml;charset=utf-8');
    });
    el.importFile.addEventListener('change', async () => {
        const file = el.importFile.files?.[0];
        if (!file) return;
        el.importTextarea.value = await file.text();
        if (!el.importName.value.trim()) {
            el.importName.value = file.name.replace(/\.[^.]+$/, '');
        }
    });
    el.importNewBtn.addEventListener('click', () => runImport(false));
    el.importReplaceBtn.addEventListener('click', () => runImport(true));

    // Share Modal
    el.shareModal = document.getElementById('db-share-modal');
    el.shareClose = document.getElementById('db-share-close');
    el.shareFullInput = document.getElementById('db-share-full-input');
    el.shareFullLen = document.getElementById('db-share-full-len');
    el.shareCopyFull = document.getElementById('db-share-copy-full');
    el.shareShortenBtn = document.getElementById('db-share-shorten-btn');
    el.shareShortRow = document.getElementById('db-share-short-row');
    el.shareShortInput = document.getElementById('db-share-short-input');
    el.shareCopyShort = document.getElementById('db-share-copy-short');
    el.shareShortError = document.getElementById('db-share-short-error');

    // Playtest Modal
    el.playtestClose.addEventListener('click', () => { el.playtestModal.hidden = true; });
    el.playtestModal.addEventListener('click', e => { if (e.target === el.playtestModal) el.playtestModal.hidden = true; });
    el.handNewBtn.addEventListener('click', () => startSampleHand(false));
    el.handMulliganBtn.addEventListener('click', () => startSampleHand(true));
    el.handDrawBtn.addEventListener('click', drawNextPlaytestCard);

    // Hash navigation
    window.addEventListener('hashchange', handleInitialRoute);
}

// ============================================================
// Init
// ============================================================

async function loadCatalog() {
    const response = await fetch('search-index.json');
    if (!response.ok) throw new Error(`HTTP ${response.status} loading search-index.json`);
    const data = await response.json();
    allCards = data.cards || [];
    cardLookup = new Map(allCards.map(c => [`${c.setCode}|${c.slug}`, c]));
}

document.addEventListener('DOMContentLoaded', async () => {
    cacheElements();
    bindEvents();

    try {
        await loadCatalog();
    } catch (err) {
        console.error('Failed to load card catalog:', err);
        showToast('Failed to load card catalog.');
    }

    await handleInitialRoute();
});
