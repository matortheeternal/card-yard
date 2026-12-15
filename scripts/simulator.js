import { CardTile } from './components/CardTile.js';
import { PackGenerator } from './simulator/collation.js';
import { buildDeckShareUrl } from './deckbuilder/deckCodec.js';

let simulatorData = null;
let currentPool = null; // { setCode, cards, label }

async function loadSimulatorData() {
    try {
        const response = await fetch('simulator-data.json');
        if (!response.ok)
            throw new Error(`HTTP ${response.status} fetching simulator-data.json`);
        simulatorData = await response.json();
    } catch (error) {
        console.error('Failed to load simulator data:', error);
    }
}

const generators = new Map();

function getPackGenerator(setData) {
    if (!generators.has(setData.code))
        generators.set(setData.code, new PackGenerator(setData.packSlots));
    return generators.get(setData.code);
}

function simulatePacks(setCode, packCount = 1) {
    if (!simulatorData) {
        alert('Simulator data failed to load.');
        return null;
    }

    const setData = simulatorData.find(s => s.code === setCode);
    if (!setData) return null;

    if (!setData.packSlots?.length) {
        alert('This set has no pack configuration, so packs cannot be simulated.');
        return null;
    }

    const generator = getPackGenerator(setData);
    const cards = [];
    for (let i = 0; i < packCount; i++) {
        const pack = generator
            .nextPack()
            .map(cardId => setData.cards[cardId - 1])
            .filter(Boolean);
        cards.push(...pack);
    }

    return {
        setCode,
        cards,
        packCount,
        imageExportPath: setData.imageExportPath,
    };
}

function renderPool(poolData) {
    const { setCode, cards, packCount, imageExportPath } = poolData;
    currentPool = poolData;

    const summaryEl = document.getElementById('pool-summary');
    const buildBtn = document.getElementById('build-sealed-deck-btn');
    if (summaryEl) {
        summaryEl.textContent = packCount > 1
            ? `Opened ${packCount} packs (${cards.length} cards) from ${setCode} — click "Build Deck →" to build in Limited mode.`
            : `Opened 1 pack (${cards.length} cards) from ${setCode}.`;
        summaryEl.hidden = false;
    }
    if (buildBtn) {
        buildBtn.hidden = cards.length === 0;
    }

    document.getElementById('pack-results').replaceChildren(
        ...cards.map(card => CardTile.create({
            href: `sets/${setCode}/cards/${card.slug}`,
            image: `${imageExportPath}${card.image}`,
            name: card.name
        }))
    );
}

async function openPoolInDeckbuilder() {
    if (!currentPool?.cards?.length) return;
    const { setCode, cards, packCount } = currentPool;

    const counts = new Map();
    for (const card of cards) {
        if (!card?.slug) continue;
        counts.set(card.slug, (counts.get(card.slug) || 0) + 1);
    }

    const deck = {
        name: packCount > 1 ? `${setCode} Sealed Pool` : `${setCode} Pack Pool`,
        format: 'limited',
        mode: 'limited',
        setCode,
        zones: {
            commander: [],
            main: [],
            side: Array.from(counts.entries()).map(([slug, qty]) => ({
                setCode,
                slug,
                qty,
            })),
            considering: [],
        },
    };

    try {
        const targetBase = new URL('deckbuilder', document.baseURI).toString();
        const url = await buildDeckShareUrl(deck, targetBase, { edit: 'new' });
        window.location.href = url;
    } catch (error) {
        console.error('Failed to open deckbuilder:', error);
        alert('Could not open deckbuilder with this pool.');
    }
}

document.addEventListener('DOMContentLoaded', async () => {
    await loadSimulatorData();

    const openPackBtn = document.getElementById('open-pack-btn');
    const openSealedBtn = document.getElementById('open-sealed-btn');
    const buildDeckBtn = document.getElementById('build-sealed-deck-btn');
    const setSelect = document.getElementById('set-select');

    const handleOpen = packCount => {
        const setCode = setSelect.value;
        if (!setCode) {
            alert('Please select a set first.');
            return;
        }
        const poolData = simulatePacks(setCode, packCount);
        if (poolData) renderPool(poolData);
    };

    openPackBtn.addEventListener('click', () => handleOpen(1));
    openSealedBtn?.addEventListener('click', () => handleOpen(6));
    buildDeckBtn?.addEventListener('click', openPoolInDeckbuilder);
});
