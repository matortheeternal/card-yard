import {
    SYNTHETIC_SET_CODE,
    getBasicLandMeta,
    resolveBasicLandCard
} from './basicLands.js';

function escapeXml(text) {
    return String(text || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function unescapeXml(text) {
    return String(text || '')
        .replace(/&quot;/g, '"')
        .replace(/&gt;/g, '>')
        .replace(/&lt;/g, '<')
        .replace(/&amp;/g, '&');
}

/**
 * Exports a resolved deck to Moxfield / Arena / MTGO plain-text format.
 */
export function exportDeckToText(deck, resolveCard) {
    const sections = [];

    const formatZone = (entries, includeSet = false) =>
        entries
            .filter(e => e.qty > 0)
            .map(e => {
                const card = resolveCard(e);
                const name = card?.front?.name || card?.baseName || e.slug;
                if (includeSet && e.setCode && e.setCode !== SYNTHETIC_SET_CODE) {
                    return `${e.qty} ${name} (${e.setCode})`;
                }
                return `${e.qty} ${name}`;
            });

    if (deck.zones.commander?.length) {
        sections.push(['Commander', ...formatZone(deck.zones.commander)].join('\n'));
    }

    if (deck.zones.main?.length) {
        const lines = formatZone(deck.zones.main);
        sections.push(deck.zones.commander?.length ? ['Deck', ...lines].join('\n') : lines.join('\n'));
    }

    if (deck.zones.side?.length) {
        sections.push(['Sideboard', ...formatZone(deck.zones.side)].join('\n'));
    }

    if (deck.zones.considering?.length) {
        sections.push(['Considering', ...formatZone(deck.zones.considering)].join('\n'));
    }

    return sections.join('\n\n') + (sections.length ? '\n' : '');
}

/**
 * Exports a resolved deck to Cockatrice XML (.cod).
 */
export function exportDeckToCockatrice(deck, resolveCard) {
    const buildZoneCards = entries =>
        entries
            .filter(e => e.qty > 0)
            .map(e => {
                const card = resolveCard(e);
                const name = card?.front?.name || card?.baseName || e.slug;
                return `        <card number="${e.qty}" name="${escapeXml(name)}"/>`;
            })
            .join('\n');

    const mainEntries = [
        ...(deck.zones.commander || []),
        ...(deck.zones.main || []),
    ];
    const sideEntries = deck.zones.side || [];

    const lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<cockatrice_deck version="1">',
        `    <deckname>${escapeXml(deck.name || 'Untitled Deck')}</deckname>`,
        `    <comments>Exported from Card Yard Deckbuilder</comments>`,
        '    <zone name="main">',
        buildZoneCards(mainEntries),
        '    </zone>',
    ];

    if (sideEntries.length) {
        lines.push('    <zone name="side">');
        lines.push(buildZoneCards(sideEntries));
        lines.push('    </zone>');
    }

    lines.push('</cockatrice_deck>', '');
    return lines.join('\n');
}

function normalizeLookupName(name) {
    return String(name || '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, ' ');
}

function createCardMatcher(cards, preferredSetCode = '') {
    const bySetAndName = new Map();
    const byName = new Map();

    for (const card of cards) {
        const primary = normalizeLookupName(card.front?.name || card.baseName);
        const base = normalizeLookupName(card.baseName);
        const setKey = `${(card.setCode || '').toUpperCase()}|${primary}`;
        if (!bySetAndName.has(setKey)) bySetAndName.set(setKey, card);
        if (primary && !byName.has(primary)) byName.set(primary, card);
        if (base && !byName.has(base)) byName.set(base, card);
    }

    return (rawName, setHint = '') => {
        const key = normalizeLookupName(rawName);
        if (!key) return null;

        if (setHint) {
            const exact = bySetAndName.get(`${setHint.toUpperCase()}|${key}`);
            if (exact) return { setCode: exact.setCode, slug: exact.slug };
        }

        if (preferredSetCode) {
            const inPref = bySetAndName.get(`${preferredSetCode.toUpperCase()}|${key}`);
            if (inPref) return { setCode: inPref.setCode, slug: inPref.slug };
        }

        const any = byName.get(key);
        if (any) return { setCode: any.setCode, slug: any.slug };

        const basicMeta = getBasicLandMeta(key);
        if (basicMeta) {
            const resolved = resolveBasicLandCard(basicMeta.code, cards, setHint || preferredSetCode);
            if (resolved) return { setCode: resolved.setCode, slug: resolved.slug };
        }

        return null;
    };
}

function addMergedEntry(list, setCode, slug, qty) {
    const existing = list.find(e => e.setCode === setCode && e.slug === slug);
    if (existing) {
        existing.qty += qty;
    } else {
        list.push({ setCode, slug, qty });
    }
}

/**
 * Imports a deck from either Cockatrice XML (.cod) or plain text (.txt / Moxfield / Arena).
 * Returns `{ name, zones, unmatched }`.
 */
export function importDeckFromString(rawText, cards, preferredSetCode = '') {
    const text = String(rawText || '').trim();
    const matcher = createCardMatcher(cards, preferredSetCode);
    const zones = {
        commander: [],
        main: [],
        side: [],
        considering: [],
    };
    const unmatched = [];
    let name = '';

    if (text.startsWith('<?xml') || text.includes('<cockatrice_deck')) {
        const nameMatch = text.match(/<deckname>([\s\S]*?)<\/deckname>/i);
        if (nameMatch) name = unescapeXml(nameMatch[1].trim());

        const zoneRegex = /<zone\s+name="([^"]+)"[^>]*>([\s\S]*?)<\/zone>/gi;
        let zoneMatch;
        while ((zoneMatch = zoneRegex.exec(text)) !== null) {
            const rawZone = zoneMatch[1].toLowerCase();
            const targetZone = rawZone === 'side' || rawZone === 'sideboard'
                ? 'side'
                : rawZone === 'commander'
                    ? 'commander'
                    : 'main';

            const cardRegex = /<card\s+[^>]*number="(\d+)"[^>]*name="([^"]+)"[^>]*\/?>/gi;
            let cardMatch;
            while ((cardMatch = cardRegex.exec(zoneMatch[2])) !== null) {
                const qty = parseInt(cardMatch[1], 10);
                const cardName = unescapeXml(cardMatch[2]);
                const matched = matcher(cardName);
                if (matched) {
                    addMergedEntry(zones[targetZone], matched.setCode, matched.slug, qty);
                } else {
                    unmatched.push(cardName);
                }
            }
        }
        return { name, zones, unmatched };
    }

    // Plain text format (MTGO / Arena / Moxfield)
    let currentZone = 'main';
    let sawBlankAfterMain = false;

    for (const rawLine of text.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line) {
            if (currentZone === 'main' && zones.main.length > 0) {
                sawBlankAfterMain = true;
            }
            continue;
        }

        if (line.startsWith('//')) {
            const comment = line.slice(2).trim().toLowerCase();
            if (comment.startsWith('sideboard')) { currentZone = 'side'; sawBlankAfterMain = false; }
            else if (comment.startsWith('commander')) { currentZone = 'commander'; sawBlankAfterMain = false; }
            else if (comment.startsWith('considering') || comment.startsWith('maybeboard')) { currentZone = 'considering'; sawBlankAfterMain = false; }
            else if (comment.startsWith('main') || comment.startsWith('deck')) { currentZone = 'main'; sawBlankAfterMain = false; }
            continue;
        }

        const header = line.replace(/:$/, '').toLowerCase();
        if (header === 'commander') { currentZone = 'commander'; sawBlankAfterMain = false; continue; }
        if (header === 'deck' || header === 'main' || header === 'mainboard' || header === 'maindeck') {
            currentZone = 'main'; sawBlankAfterMain = false; continue;
        }
        if (header === 'sideboard' || header === 'side' || header === 'pool') {
            currentZone = 'side'; sawBlankAfterMain = false; continue;
        }
        if (header === 'considering' || header === 'maybeboard') {
            currentZone = 'considering'; sawBlankAfterMain = false; continue;
        }

        // Standard card line: "4 Lightning Bolt", "4x Lightning Bolt (TPA) 123", "SB: 2 Disenchant"
        let targetZone = currentZone;
        let cardLine = line;
        if (/^SB:\s*/i.test(cardLine)) {
            targetZone = 'side';
            cardLine = cardLine.replace(/^SB:\s*/i, '');
        } else if (sawBlankAfterMain && currentZone === 'main' && zones.side.length === 0) {
            // MTGO convention: blank line after mainboard implies sideboard
            targetZone = 'side';
            currentZone = 'side';
            sawBlankAfterMain = false;
        }

        const match = cardLine.match(/^(\d+)x?\s+(.+)$/i);
        if (!match) continue;

        const qty = parseInt(match[1], 10);
        let cardSpec = match[2].trim();
        let setHint = '';

        // Strip trailing collector number / set tag like "(TPA) 123" or "(TPA)"
        const setMatch = cardSpec.match(/\s+\(([A-Za-z0-9_-]{2,8})\)(?:\s+[A-Za-z0-9-]+)?$/);
        if (setMatch) {
            setHint = setMatch[1];
            cardSpec = cardSpec.slice(0, setMatch.index).trim();
        }

        // Strip Moxfield *F* / *E* foil tags
        cardSpec = cardSpec.replace(/\s+\*[A-Z]+\*$/g, '').trim();

        const matched = matcher(cardSpec, setHint);
        if (matched) {
            addMergedEntry(zones[targetZone], matched.setCode, matched.slug, qty);
        } else {
            unmatched.push(cardSpec);
        }
    }

    return { name, zones, unmatched };
}
