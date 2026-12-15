import { extractColorPips } from './basicLands.js';

export const TYPE_ORDER = [
    'Creature',
    'Planeswalker',
    'Battle',
    'Instant',
    'Sorcery',
    'Artifact',
    'Enchantment',
    'Land',
    'Other',
];

export const COLOR_ORDER = ['W', 'U', 'B', 'R', 'G', 'M', 'C', 'L'];
export const COLOR_LABELS = {
    W: 'White',
    U: 'Blue',
    B: 'Black',
    R: 'Red',
    G: 'Green',
    M: 'Multicolor',
    C: 'Colorless',
    L: 'Lands',
};

export const RARITY_ORDER = ['mythic', 'rare', 'uncommon', 'common', 'basic', 'special'];

export function getPrimaryType(card) {
    const superType = (card?.front?.superType || '').toLowerCase();
    if (/\bcreature\b/.test(superType)) return 'Creature';
    if (/\bplaneswalker\b/.test(superType)) return 'Planeswalker';
    if (/\bbattle\b/.test(superType)) return 'Battle';
    if (/\binstant\b/.test(superType)) return 'Instant';
    if (/\bsorcery\b/.test(superType)) return 'Sorcery';
    if (/\bartifact\b/.test(superType)) return 'Artifact';
    if (/\benchantment\b/.test(superType)) return 'Enchantment';
    if (/\bland\b/.test(superType)) return 'Land';
    return 'Other';
}

export function isLandCard(card) {
    return /\bland\b/i.test(card?.front?.superType || '');
}

export function isCreatureCard(card) {
    return /\bcreature\b/i.test(card?.front?.superType || '');
}

export function getCardCmc(card) {
    const cmc = card?.front?.cmc;
    return typeof cmc === 'number' && Number.isFinite(cmc) ? cmc : 0;
}

export function getLimitedCurveBucket(card) {
    if (isLandCard(card)) return 'Lands';
    const cmc = Math.floor(getCardCmc(card));
    if (cmc <= 1) return '0–1';
    if (cmc >= 6) return '6+';
    return String(cmc);
}

export const LIMITED_CURVE_BUCKETS = ['0–1', '2', '3', '4', '5', '6+', 'Lands'];

/**
 * Computes full deck statistics from resolved mainboard + commander entries.
 * Each item is `{ entry, card }`.
 */
export function computeDeckStats(resolvedEntries) {
    const curve = [0, 1, 2, 3, 4, 5, 6].map(mv => ({
        label: mv === 6 ? '6+' : String(mv),
        creatures: 0,
        nonCreatures: 0,
        total: 0,
    }));

    const pips = { W: 0, U: 0, B: 0, R: 0, G: 0 };
    const typeCounts = {};
    const identitySet = new Set();

    let totalCards = 0;
    let landCount = 0;
    let spellCount = 0;
    let creatureCount = 0;
    let nonCreatureSpellCount = 0;
    let totalSpellCmc = 0;

    for (const { entry, card } of resolvedEntries) {
        const qty = entry?.qty || 0;
        if (!card || qty <= 0) continue;

        totalCards += qty;
        const primaryType = getPrimaryType(card);
        typeCounts[primaryType] = (typeCounts[primaryType] || 0) + qty;

        const idStr = card.commanderColors || card.colors || '';
        for (const ch of idStr.toUpperCase()) {
            if (ch in pips) identitySet.add(ch);
        }

        if (isLandCard(card)) {
            landCount += qty;
            continue;
        }

        spellCount += qty;
        const cmc = getCardCmc(card);
        totalSpellCmc += cmc * qty;

        const bucketIdx = Math.min(6, Math.max(0, Math.floor(cmc)));
        if (isCreatureCard(card)) {
            creatureCount += qty;
            curve[bucketIdx].creatures += qty;
        } else {
            nonCreatureSpellCount += qty;
            curve[bucketIdx].nonCreatures += qty;
        }
        curve[bucketIdx].total += qty;

        const cardPips = extractColorPips(card);
        for (const color of Object.keys(pips)) {
            pips[color] += cardPips[color] * qty;
            if (cardPips[color] > 0) identitySet.add(color);
        }
    }

    const colorIdentity = ['W', 'U', 'B', 'R', 'G'].filter(c => identitySet.has(c));
    const avgCmc = spellCount > 0 ? totalSpellCmc / spellCount : 0;

    return {
        totalCards,
        landCount,
        spellCount,
        creatureCount,
        nonCreatureSpellCount,
        avgCmc,
        curve,
        pips,
        typeCounts,
        colorIdentity,
    };
}

export function sortResolvedEntries(items, sortBy = 'cmc') {
    return [...items].sort((a, b) => {
        const cardA = a.card;
        const cardB = b.card;
        const nameA = (cardA?.front?.name || cardA?.baseName || a.entry.slug || '').toLowerCase();
        const nameB = (cardB?.front?.name || cardB?.baseName || b.entry.slug || '').toLowerCase();

        if (sortBy === 'name') return nameA.localeCompare(nameB);

        if (sortBy === 'color') {
            const idxA = COLOR_ORDER.indexOf(cardA?.color || 'C');
            const idxB = COLOR_ORDER.indexOf(cardB?.color || 'C');
            if (idxA !== idxB) return idxA - idxB;
            return getCardCmc(cardA) - getCardCmc(cardB) || nameA.localeCompare(nameB);
        }

        if (sortBy === 'rarity') {
            const idxA = RARITY_ORDER.indexOf((cardA?.rarity || 'common').toLowerCase());
            const idxB = RARITY_ORDER.indexOf((cardB?.rarity || 'common').toLowerCase());
            if (idxA !== idxB) return idxA - idxB;
            return getCardCmc(cardA) - getCardCmc(cardB) || nameA.localeCompare(nameB);
        }

        // Default: mana value, then name
        const cmcDiff = getCardCmc(cardA) - getCardCmc(cardB);
        if (cmcDiff !== 0) return cmcDiff;
        return nameA.localeCompare(nameB);
    });
}

export function groupResolvedEntries(items, groupBy = 'type', sortBy = 'cmc') {
    const groups = new Map();

    const add = (key, item) => {
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(item);
    };

    for (const item of items) {
        const card = item.card;
        if (groupBy === 'cmc') {
            const key = isLandCard(card)
                ? 'Lands'
                : getCardCmc(card) >= 6
                    ? '6+ MV'
                    : `${Math.floor(getCardCmc(card))} MV`;
            add(key, item);
        } else if (groupBy === 'color') {
            const key = COLOR_LABELS[card?.color] || 'Colorless';
            add(key, item);
        } else if (groupBy === 'rarity') {
            const raw = (card?.rarity || 'common').toLowerCase();
            const key = raw.charAt(0).toUpperCase() + raw.slice(1);
            add(key, item);
        } else {
            add(getPrimaryType(card), item);
        }
    }

    let orderedKeys;
    if (groupBy === 'type') {
        orderedKeys = TYPE_ORDER.filter(k => groups.has(k));
    } else if (groupBy === 'cmc') {
        const cmcOrder = ['0 MV', '1 MV', '2 MV', '3 MV', '4 MV', '5 MV', '6+ MV', 'Lands'];
        orderedKeys = cmcOrder.filter(k => groups.has(k));
    } else if (groupBy === 'color') {
        orderedKeys = COLOR_ORDER.map(c => COLOR_LABELS[c]).filter(k => groups.has(k));
    } else if (groupBy === 'rarity') {
        orderedKeys = RARITY_ORDER.map(r => r.charAt(0).toUpperCase() + r.slice(1)).filter(k => groups.has(k));
    } else {
        orderedKeys = Array.from(groups.keys());
    }

    return orderedKeys.map(label => {
        const sorted = sortResolvedEntries(groups.get(label), sortBy);
        const count = sorted.reduce((sum, item) => sum + (item.entry?.qty || 0), 0);
        return { label, count, items: sorted };
    });
}

/**
 * Expands deck entries into a shuffled library array for sample hand testing.
 */
export function buildShuffledLibrary(resolvedEntries, rng = Math.random) {
    const library = [];
    for (const { entry, card } of resolvedEntries) {
        const qty = entry?.qty || 0;
        for (let i = 0; i < qty; i++) {
            library.push({ entry, card });
        }
    }
    for (let i = library.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [library[i], library[j]] = [library[j], library[i]];
    }
    return library;
}
