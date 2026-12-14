import { CardTile } from './components/CardTile.js';
import { PackGenerator } from './simulator/collation.js';

let simulatorData = null;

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

function simulatePack(setCode) {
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

    const pack = getPackGenerator(setData)
        .nextPack()
        .map(cardId => setData.cards[cardId - 1])
        .filter(Boolean);

    return { pack, imageExportPath: setData.imageExportPath };
}

function renderPack(packData) {
    const { pack, imageExportPath } = packData;
    const setCode = document.getElementById('set-select').value;

    document.getElementById('pack-results').replaceChildren(
        ...pack.map(card => CardTile.create({
            href: `sets/${setCode}/cards/${card.slug}`,
            image: `${imageExportPath}${card.image}`,
            name: card.name
        }))
    );
}

document.addEventListener('DOMContentLoaded', async () => {
    await loadSimulatorData();

    const openPackBtn = document.getElementById('open-pack-btn');
    const setSelect = document.getElementById('set-select');

    openPackBtn.addEventListener('click', () => {
        const setCode = setSelect.value;
        if (!setCode) {
            alert('Please select a set first.');
            return;
        }

        const packData = simulatePack(setCode);
        if (packData) {
            renderPack(packData);
        }
    });
});
