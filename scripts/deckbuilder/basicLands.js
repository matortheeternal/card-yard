export const BASIC_LANDS = [
    { code: 'W', name: 'Plains', slug: 'plains', color: 'W', manaSymbol: 'W', subtype: 'Plains' },
    { code: 'U', name: 'Island', slug: 'island', color: 'U', manaSymbol: 'U', subtype: 'Island' },
    { code: 'B', name: 'Swamp', slug: 'swamp', color: 'B', manaSymbol: 'B', subtype: 'Swamp' },
    { code: 'R', name: 'Mountain', slug: 'mountain', color: 'R', manaSymbol: 'R', subtype: 'Mountain' },
    { code: 'G', name: 'Forest', slug: 'forest', color: 'G', manaSymbol: 'G', subtype: 'Forest' },
    { code: 'C', name: 'Wastes', slug: 'wastes', color: 'C', manaSymbol: 'C', subtype: 'Wastes' },
];

export const WUBRG_BASICS = BASIC_LANDS.slice(0, 5);

const BASIC_BY_NAME = new Map(BASIC_LANDS.map(b => [b.name.toLowerCase(), b]));
const BASIC_BY_CODE = new Map(BASIC_LANDS.map(b => [b.code, b]));
const BASIC_BY_SLUG = new Map(BASIC_LANDS.map(b => [b.slug, b]));

export const SYNTHETIC_SET_CODE = '_';

export function getBasicLandMeta(nameOrSlugOrCode) {
    if (!nameOrSlugOrCode) return null;
    const raw = String(nameOrSlugOrCode).trim();
    return BASIC_BY_CODE.get(raw.toUpperCase())
        || BASIC_BY_NAME.get(raw.toLowerCase())
        || BASIC_BY_SLUG.get(raw.toLowerCase())
        || null;
}

export function isBasicLandName(name) {
    return Boolean(name && BASIC_BY_NAME.has(String(name).trim().toLowerCase()));
}

export function createSyntheticBasicCard(meta) {
    return {
        setCode: SYNTHETIC_SET_CODE,
        slug: meta.slug,
        baseName: meta.name,
        color: 'L',
        colors: '',
        commanderColors: meta.color === 'C' ? '' : meta.color,
        rarity: 'basic',
        isSyntheticBasic: true,
        basicMeta: meta,
        front: {
            name: meta.name,
            superType: meta.code === 'C' ? 'Basic Land' : `Basic Land`,
            subType: meta.code === 'C' ? '' : meta.subtype,
            manaCost: [],
            cmc: 0,
            colors: [],
            text: `{T}: Add {${meta.manaSymbol}}.`,
        },
        imageExports: null,
        imageExportPath: '',
    };
}

/**
 * Resolves a basic land by code/name/slug against the catalog,
 * preferring a real card from `preferredSetCode`, then any set in `cards`,
 * and falling back to a synthetic basic land card.
 */
export function resolveBasicLandCard(nameOrCode, cards = [], preferredSetCode = '') {
    const meta = getBasicLandMeta(nameOrCode);
    if (!meta) return null;

    const matchesBasic = card => {
        const cardName = (card.front?.name || card.baseName || '').trim().toLowerCase();
        return cardName === meta.name.toLowerCase();
    };

    if (preferredSetCode) {
        const inSet = cards.find(c => c.setCode === preferredSetCode && matchesBasic(c));
        if (inSet) return inSet;
    }

    const inAnySet = cards.find(matchesBasic);
    if (inAnySet) return inAnySet;

    return createSyntheticBasicCard(meta);
}

/**
 * Counts WUBRG mana pips in a card's mana cost (handles hybrid symbols like "W/U" as 0.5 each).
 */
export function extractColorPips(card) {
    const pips = { W: 0, U: 0, B: 0, R: 0, G: 0 };
    const manaCost = card?.front?.manaCost;
    if (!Array.isArray(manaCost)) return pips;

    for (const rawSymbol of manaCost) {
        if (typeof rawSymbol !== 'string') continue;
        const sym = rawSymbol.toUpperCase().replace(/[{}]/g, '');
        if (sym in pips) {
            pips[sym] += 1;
            continue;
        }
        // Hybrid or Phyrexian symbols like "W/U", "2/W", "W/P"
        if (sym.includes('/')) {
            const parts = sym.split('/').filter(p => p in pips);
            if (parts.length > 0) {
                const weight = 1 / parts.length;
                for (const p of parts) pips[p] += weight;
            }
        }
    }
    return pips;
}

/**
 * Suggests a basic land distribution for a deck based on colored mana pips
 * across non-land mainboard spells.
 *
 * @param {Array<{card: object, qty: number}>} mainEntries
 * @param {number} targetDeckSize - e.g. 40 for Limited, 60 for Constructed
 * @returns {{W: number, U: number, B: number, R: number, G: number}}
 */
export function suggestBasicLands(mainEntries, targetDeckSize = 40) {
    const result = { W: 0, U: 0, B: 0, R: 0, G: 0 };
    const pipTotals = { W: 0, U: 0, B: 0, R: 0, G: 0 };

    let nonBasicCount = 0;

    for (const entry of mainEntries) {
        const card = entry.card;
        const qty = entry.qty || 0;
        if (!card || qty <= 0) continue;

        const superType = (card.front?.superType || '').toLowerCase();
        const isBasic = card.isSyntheticBasic || /\bbasic\b/.test(superType);
        if (isBasic) continue;

        nonBasicCount += qty;

        const isLand = /\bland\b/.test(superType);
        if (isLand) continue;

        const pips = extractColorPips(card);
        for (const color of Object.keys(pipTotals)) {
            pipTotals[color] += pips[color] * qty;
        }
    }

    const landsNeeded = Math.max(0, targetDeckSize - nonBasicCount);
    if (landsNeeded === 0) return result;

    const totalPips = Object.values(pipTotals).reduce((a, b) => a + b, 0);
    if (totalPips <= 0) return result;

    // Largest-remainder method so suggested lands sum exactly to landsNeeded
    // and every color with pips gets at least 1 land when landsNeeded allows.
    const activeColors = Object.keys(pipTotals).filter(c => pipTotals[c] > 0);
    const quotas = activeColors.map(color => {
        const exact = (pipTotals[color] / totalPips) * landsNeeded;
        const floor = Math.floor(exact);
        return { color, exact, floor, remainder: exact - floor };
    });

    let allocated = 0;
    for (const q of quotas) {
        result[q.color] = q.floor;
        allocated += q.floor;
    }

    // Ensure any color with >0 pips gets at least 1 land if possible
    for (const q of quotas) {
        if (result[q.color] === 0 && allocated < landsNeeded) {
            result[q.color] = 1;
            allocated += 1;
            q.remainder = -1;
        }
    }

    let remaining = landsNeeded - allocated;
    if (remaining > 0) {
        quotas.sort((a, b) => b.remainder - a.remainder);
        for (let i = 0; i < remaining; i++) {
            result[quotas[i % quotas.length].color] += 1;
        }
    }

    return result;
}
