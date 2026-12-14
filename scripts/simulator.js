import { CardZoom } from './CardZoom.js';
import { PackGenerator } from './simulator/collation.js';

let simulatorData = null;
const zoom = new CardZoom();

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

function getThumbnailUrl(fullImageUrl, width) {
    return [
        'https://wsrv.nl/?url=',
        encodeURIComponent(fullImageUrl),
        '&w=',
        width.toString(),
        '&output=webp'
    ].join('');
}

function getThumbnailSettings(container) {
    return {
        enabled: container.dataset.thumbnailsEnabled === 'true',
        width: parseInt(container.dataset.thumbnailWidth, 10) || 300
    };
}

// Shows a skeleton placeholder in the card slot until its image has loaded
// and decoded, then reveals the image with a fade/zoom-in.
function deferUntilLoaded(cardLink, img) {
    cardLink.classList.add('is-loading');

    const reveal = () => {
        cardLink.classList.remove('is-loading');
        cardLink.classList.add('is-loaded');
    };

    img.addEventListener('load', () => {
        img.decode().catch(() => {}).then(reveal);
    }, { once: true });

    img.addEventListener('error', () => {
        cardLink.classList.remove('is-loading');
        cardLink.classList.add('is-error');
        cardLink.dataset.cardName = img.alt;
    }, { once: true });
}

function renderPack(packData) {
    const resultsContainer = document.getElementById('pack-results');
    resultsContainer.innerHTML = '';

    const { pack, imageExportPath } = packData;
    const thumbnails = getThumbnailSettings(resultsContainer);

    pack.forEach(card => {
        const cardLink = document.createElement('a');
        cardLink.className = 'card-grid-item';
        cardLink.href = `sets/${document.getElementById('set-select').value}/cards/${card.slug}`;

        const fullImageUrl = `${imageExportPath}${card.image}`;
        const img = document.createElement('img');
        img.className = 'card-grid-image';
        img.alt = card.name;
        img.loading = 'lazy';
        deferUntilLoaded(cardLink, img);
        img.src = thumbnails.enabled
            ? getThumbnailUrl(fullImageUrl, thumbnails.width)
            : fullImageUrl;

        cardLink.dataset.imageFull = fullImageUrl;

        cardLink.appendChild(img);
        resultsContainer.appendChild(cardLink);
    });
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
