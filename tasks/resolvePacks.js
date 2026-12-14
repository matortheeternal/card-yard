// Resolves a set's `pack` configuration into collation-ready slots, in the
// same shape card-magician's TTS spawner writes to pack.json (`packSlots`).
// Card ids are 1-based positions in `set.cards`, as in pack.json.
//
// Mirrors PackArtifact.createPackSlot in card-magician. When the WebExporter
// starts writing resolved `packSlots` into set.json, those are used as-is.
import { SearchEngine } from '../scripts/search/SearchEngine.js';

const colorOrder = ['w', 'u', 'b', 'r', 'g'];

function getCardColors(card) {
    const colors = new Set(
        (card?.front?.colors || [])
            .map(color => String(color.char || '').toLowerCase())
            .filter(Boolean)
    );
    return [...colors].sort((a, b) => {
        const aIndex = colorOrder.indexOf(a);
        const bIndex = colorOrder.indexOf(b);
        if (aIndex === -1 && bIndex === -1) return a.localeCompare(b);
        if (aIndex === -1) return 1;
        if (bIndex === -1) return -1;
        return aIndex - bIndex;
    });
}

function createRunBuckets(cards, cardIds) {
    const colorCountGroups = new Map();
    for (const card of cards) {
        const colors = getCardColors(card);
        const colorIdentity = colors.join('') || 'c';
        if (!colorCountGroups.has(colors.length))
            colorCountGroups.set(colors.length, new Map());
        const identityGroups = colorCountGroups.get(colors.length);
        if (!identityGroups.has(colorIdentity))
            identityGroups.set(colorIdentity, []);
        identityGroups.get(colorIdentity).push(cardIds.get(card));
    }

    return [...colorCountGroups.entries()]
        .sort(([a], [b]) => a - b)
        .map(([colorCount, identityGroups]) => {
            const identities = [...identityGroups.entries()]
                .sort(([a], [b]) => a.localeCompare(b))
                .map(([colorIdentity, ids]) => ({
                    colorIdentity,
                    size: ids.length,
                    cardIds: ids
                }));
            return {
                colorCount,
                size: identities.reduce((total, identity) => total + identity.size, 0),
                identities
            };
        });
}

function resolvePool(pool, cards, engine) {
    const weight = Number(pool.weight);
    if (!Number.isInteger(weight) || weight <= 0)
        throw new Error(`Pack pool weight must be a positive integer: ${pool.weight}`);
    return { weight, cards: engine.filter(cards, pool.expression) };
}

function createPackSlot(slot, cards, cardIds, engine) {
    const count = Number(slot.count);
    if (!Number.isInteger(count) || count < 0)
        throw new Error(`Pack slot count must be a non-negative integer: ${slot.count}`);
    if (!['runs', 'sheet'].includes(slot.collation))
        throw new Error(`Unsupported pack collation "${slot.collation}" for ${slot.label}.`);

    const pools = (slot.pool || [])
        .map(pool => resolvePool(pool, cards, engine))
        .filter(pool => pool.cards.length > 0);
    if (count > 0 && pools.length === 0)
        throw new Error(`Pack slot "${slot.label}" resolves to no cards.`);

    return {
        label: slot.label,
        count,
        collation: slot.collation,
        pools: pools.map(pool => ({
            weight: pool.weight,
            size: pool.cards.length,
            cardIds: pool.cards.map(card => cardIds.get(card)),
            runBuckets: slot.collation === 'runs'
                ? createRunBuckets(pool.cards, cardIds)
                : undefined
        }))
    };
}

export function resolvePackSlots(set, engine = new SearchEngine()) {
    if (Array.isArray(set.packSlots)) return set.packSlots;
    if (!Array.isArray(set.pack) || set.pack.length === 0) return null;
    const cards = set.cards ?? [];
    const cardIds = new Map(cards.map((card, index) => [card, index + 1]));
    return set.pack.map(slot => createPackSlot(slot, cards, cardIds, engine));
}
