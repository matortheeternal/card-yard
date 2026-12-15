import { buildDeckShareUrl } from '../deckbuilder/deckCodec.js';

function buildCardCounts(picks, setData) {
    if (!picks?.length || !setData) return [];
    const counts = new Map();
    for (const cardId of picks) {
        const card = setData.cards?.[cardId - 1];
        if (!card?.name) continue;
        counts.set(card.name, (counts.get(card.name) || 0) + 1);
    }
    return Array.from(counts.entries());
}

function escapeXml(text) {
    return text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

export function exportDraftPoolText(picks, setData) {
    return buildCardCounts(picks, setData)
        .map(([name, count]) => `${count} ${name}`)
        .join('\n');
}

export function exportDraftPoolCockatrice(picks, setData, setCode = 'Draft') {
    const cardsXml = buildCardCounts(picks, setData)
        .map(([name, count]) => `        <card number="${count}" name="${escapeXml(name)}"/>`)
        .join('\n');
    return [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<cockatrice_deck version="1">',
        `    <deckname>${escapeXml(setCode)} Draft Pool</deckname>`,
        '    <comments>Exported from Card Yard P2P Draft</comments>',
        '    <zone name="main">',
        cardsXml,
        '    </zone>',
        '</cockatrice_deck>',
        ''
    ].join('\n');
}

export function downloadDraftPoolCockatrice(picks, setData, setCode = 'draft') {
    const xml = exportDraftPoolCockatrice(picks, setData, setCode);
    const blob = new Blob([xml], { type: 'application/xml' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${setCode || 'draft'}-pool.cod`;
    link.click();
    URL.revokeObjectURL(url);
}

export async function openDraftPoolInDeckbuilder(picks, setData, setCode = '') {
    if (!picks?.length || !setData) return;

    const counts = new Map();
    for (const cardId of picks) {
        const card = setData.cards?.[cardId - 1];
        if (!card?.slug) continue;
        counts.set(card.slug, (counts.get(card.slug) || 0) + 1);
    }

    const deck = {
        name: `${setCode || 'Draft'} Draft`,
        format: 'limited',
        mode: 'limited',
        setCode: setCode || '',
        zones: {
            commander: [],
            main: [],
            side: Array.from(counts.entries()).map(([slug, qty]) => ({
                setCode: setCode || '',
                slug,
                qty
            })),
            considering: []
        }
    };

    const targetBase = new URL('deckbuilder', document.baseURI).toString();
    const url = await buildDeckShareUrl(deck, targetBase, { edit: 'new' });
    window.open(url, '_blank', 'noopener');
}
