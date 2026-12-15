import './deckbuilder/components/DbHub.js';
import './deckbuilder/components/DbHeader.js';
import './deckbuilder/components/DbAnalytics.js';
import './deckbuilder/components/DbCardBrowser.js';
import './deckbuilder/components/DbConstructed.js';
import './deckbuilder/components/DbLimited.js';
import './deckbuilder/components/DbIoModal.js';
import './deckbuilder/components/DbShareModal.js';
import './deckbuilder/components/DbPlaytestModal.js';

import { decodeDeckFromHash } from './deckbuilder/deckCodec.js';
import { computeDeckStats } from './deckbuilder/deckStats.js';
import {
    createDeck,
    deleteDeck,
    duplicateDeck,
    getDeck,
    listDecks,
    saveDeck
} from './deckbuilder/deckStorage.js';
import { resolveCardEntry } from './deckbuilder/cardHelpers.js';
import {
    addCardToZone,
    applyAutoBasicLands,
    isLimitedDeck,
    moveOneCard,
    setBasicLandCountInMain,
    setCardQtyInZone
} from './deckbuilder/deckMutations.js';

let allCards = [];
let cardLookup = new Map();
let activeDeck = null;
let isReadOnly = false;
let toastTimer = null;

const viewPrefs = {
    view: 'text',
    group: 'type',
    sort: 'cmc',
    showStats: false,
    splitCreatures: true,
    poolSort: 'color',
    poolColors: new Set()
};

const el = {};

function cacheElements() {
    el.page = document.querySelector('main.db-page');
    el.toast = document.getElementById('db-toast');
    el.viewHub = document.getElementById('view-hub');
    el.viewWorkspace = document.getElementById('view-workspace');
    el.hub = document.querySelector('db-hub');
    el.header = document.querySelector('db-header');
    el.constructed = document.querySelector('db-constructed');
    el.limited = document.querySelector('db-limited');
    el.ioModal = document.querySelector('db-io-modal');
    el.shareModal = document.querySelector('db-share-modal');
    el.playtestModal = document.querySelector('db-playtest-modal');
    el.wsConstructed = document.getElementById('workspace-constructed');
    el.wsLimited = document.getElementById('workspace-limited');
}

function showToast(message) {
    el.toast.textContent = message;
    el.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.toast.hidden = true; }, 2600);
}

const resolveEntry = (entry, preferredSetCode = activeDeck?.setCode || '') =>
    resolveCardEntry(entry, allCards, cardLookup, preferredSetCode);

const persistActiveDeck = () => {
    if (!activeDeck || isReadOnly) return;
    activeDeck = saveDeck(activeDeck);
};

const getResolvedZone = zone =>
    (activeDeck?.zones?.[zone] || []).map(entry => ({ entry, card: resolveEntry(entry) }));

function setHash(hashStr) {
    const base = window.location.pathname + window.location.search;
    history.replaceState(null, '', hashStr ? `${base}#${hashStr}` : base);
}

function openHub() {
    activeDeck = null;
    isReadOnly = false;
    setHash('');
    el.viewWorkspace.hidden = true;
    el.viewHub.hidden = false;
    el.hub.render(listDecks(), resolveEntry);
}

function openLocalDeck(deckId) {
    const deck = getDeck(deckId);
    if (!deck) { openHub(); return; }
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
    if (!rawHash) { openHub(); return; }

    const params = new URLSearchParams(rawHash);
    const encoded = params.get('d');
    const localId = params.get('id');

    if (encoded) {
        try {
            const decoded = await decodeDeckFromHash(encoded);
            if (params.get('edit') === 'new') {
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

    if (localId) { openLocalDeck(localId); return; }
    openHub();
}

function renderWorkspace() {
    if (!activeDeck) return;

    const zones = {
        commander: getResolvedZone('commander'),
        main: getResolvedZone('main'),
        side: getResolvedZone('side'),
        considering: getResolvedZone('considering')
    };
    const stats = computeDeckStats([...zones.commander, ...zones.main]);
    const sideCount = zones.side.reduce((sum, item) => sum + item.entry.qty, 0);
    const limitedLocked = isLimitedDeck(activeDeck);
    const mode = activeDeck.mode === 'limited' && !isReadOnly
        ? 'limited'
        : (activeDeck.viewOverrideMode || (isReadOnly ? 'constructed' : activeDeck.mode));

    el.header.render({ deck: activeDeck, stats, sideCount, mode, isReadOnly, isLimited: limitedLocked });
    el.wsConstructed.hidden = mode !== 'constructed';
    el.wsLimited.hidden = mode !== 'limited';

    if (mode === 'constructed') {
        el.constructed.render({ deck: activeDeck, zones, stats, viewPrefs, isReadOnly, isLimited: limitedLocked, allCards });
    } else {
        el.limited.render({ deck: activeDeck, mainItems: zones.main, sideItems: zones.side, stats, viewPrefs, isReadOnly, resolveEntry });
    }
}

function bindEvents() {
    const on = (event, handler) => el.page.addEventListener(event, handler);

    on('db-toast', e => showToast(e.detail.message));
    on('db-go-hub', openHub);
    on('db-create-deck', e => openLocalDeck(createDeck(e.detail).id));
    on('db-open-deck', e => openLocalDeck(e.detail.deckId));
    on('db-duplicate-deck', e => {
        if (duplicateDeck(e.detail.deckId)) {
            showToast(`Duplicated "${e.detail.name}"`);
            el.hub.render(listDecks(), resolveEntry);
        }
    });
    on('db-delete-deck', e => {
        if (confirm(`Delete "${e.detail.name}"?`)) {
            deleteDeck(e.detail.deckId);
            el.hub.render(listDecks(), resolveEntry);
        }
    });
    on('db-clone-deck', () => {
        if (!activeDeck) return;
        const copy = createDeck({
            name: activeDeck.name, format: activeDeck.format, mode: activeDeck.mode,
            setCode: activeDeck.setCode, zones: activeDeck.zones
        });
        showToast(`Saved "${copy.name}" to My Decks`);
        openLocalDeck(copy.id);
    });
    on('db-rename-deck', e => {
        if (!activeDeck || isReadOnly) return;
        activeDeck.name = e.detail.name;
        persistActiveDeck();
    });
    on('db-change-format', e => {
        if (!activeDeck || isReadOnly || isLimitedDeck(activeDeck)) return;
        activeDeck.format = e.detail.format;
        persistActiveDeck();
        renderWorkspace();
    });
    on('db-switch-mode', e => {
        if (!activeDeck) return;
        if (isReadOnly) activeDeck.viewOverrideMode = e.detail.mode;
        else { activeDeck.mode = e.detail.mode; persistActiveDeck(); }
        renderWorkspace();
    });
    on('db-open-share', () => el.shareModal.open(activeDeck));
    on('db-open-playtest', () => el.playtestModal.open(getResolvedZone('main')));
    on('db-open-io', e => el.ioModal.open({
        tab: e.detail.tab, deck: activeDeck, isReadOnly, isLimited: isLimitedDeck(activeDeck), allCards, resolveEntry
    }));
    on('db-preview-card', e => el.constructed.setCardPreview(e.detail.card));

    on('db-add-card', e => {
        if (isReadOnly || !addCardToZone(activeDeck, e.detail.card, e.detail.zone, e.detail.delta ?? 1)) return;
        persistActiveDeck();
        renderWorkspace();
        if (e.detail.toast) showToast(e.detail.toast);
    });
    on('db-set-qty', e => {
        if (isReadOnly || !setCardQtyInZone(activeDeck, e.detail.zone, e.detail.setCode, e.detail.slug, e.detail.qty)) return;
        persistActiveDeck();
        renderWorkspace();
    });
    on('db-move-card', e => {
        if (isReadOnly || !moveOneCard(activeDeck, e.detail.fromZone, e.detail.toZone, e.detail.setCode, e.detail.slug)) return;
        persistActiveDeck();
        renderWorkspace();
    });
    on('db-set-basic', e => {
        if (isReadOnly || !setBasicLandCountInMain(activeDeck, e.detail.code, e.detail.count, allCards, resolveEntry)) return;
        persistActiveDeck();
        renderWorkspace();
    });
    on('db-auto-lands', () => {
        if (isReadOnly || !activeDeck) return;
        const added = applyAutoBasicLands(activeDeck, allCards, resolveEntry);
        persistActiveDeck();
        renderWorkspace();
        showToast(added > 0 ? `Suggested ${added} basic lands` : 'Deck is already at or above target size');
    });
    on('db-view-pref', e => { viewPrefs[e.detail.key] = e.detail.value; renderWorkspace(); });
    on('db-toggle-stats', () => { viewPrefs.showStats = !viewPrefs.showStats; renderWorkspace(); });
    on('db-toggle-pool-color', e => {
        const c = e.detail.color;
        if (viewPrefs.poolColors.has(c)) viewPrefs.poolColors.delete(c);
        else viewPrefs.poolColors.add(c);
        renderWorkspace();
    });
    on('db-import-deck', e => {
        const { replaceCurrent, zones, name, totalImported } = e.detail;
        if (replaceCurrent && activeDeck && !isReadOnly) {
            activeDeck.zones = zones;
            if (name) activeDeck.name = name;
            persistActiveDeck();
            renderWorkspace();
            showToast(`Imported ${totalImported} cards into "${activeDeck.name}"`);
        } else {
            const format = zones.commander.length > 0 ? 'commander' : 'constructed';
            const created = createDeck({ name, format, mode: 'constructed', zones });
            openLocalDeck(created.id);
            showToast(`Imported "${created.name}" (${totalImported} cards)`);
        }
    });

    window.addEventListener('hashchange', handleInitialRoute);
}

document.addEventListener('DOMContentLoaded', async () => {
    cacheElements();
    bindEvents();

    try {
        const response = await fetch('search-index.json');
        if (!response.ok) throw new Error(`HTTP ${response.status} loading search-index.json`);
        const data = await response.json();
        allCards = data.cards || [];
        cardLookup = new Map(allCards.map(c => [`${c.setCode}|${c.slug}`, c]));
    } catch (err) {
        console.error('Failed to load card catalog:', err);
        showToast('Failed to load card catalog.');
    }

    await handleInitialRoute();
});
