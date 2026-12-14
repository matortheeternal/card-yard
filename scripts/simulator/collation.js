// Pack collation, ported from card-magician's TTS spawner
// (extensions/exporters/TTSSpawnerExporter/src/spawner.lua).
// Keep the two in sync so the simulator opens packs the same way TTS does.
//
// Slots use the same shape as the spawner's pack.json `packSlots`:
//   { label, count, collation: 'runs' | 'sheet', pools: [{
//       weight, size, cardIds, runBuckets?: [{
//           colorCount, size, identities: [{ colorIdentity, size, cardIds }]
//       }]
//   }] }

function shuffle(values, random) {
    for (let index = values.length - 1; index > 0; index--) {
        const swapIndex = Math.floor(random() * (index + 1));
        [values[index], values[swapIndex]] = [values[swapIndex], values[index]];
    }
    return values;
}

// `window` is how many cards a reshuffle keeps away from the cards just dealt:
// one less than the most times this leaf can be drawn in a single pack, so a
// pass boundary can't put the same card in a pack twice.
function createLeafCollator(source, random, window = 0) {
    return {
        kind: 'leaf',
        source,
        window: Number.isFinite(window)
            ? Math.max(0, Math.min(window, Math.floor(source.length / 2)))
            : 0,
        order: shuffle(source.slice(), random),
        cursor: 0
    };
}

// Shuffles the next pass in two pieces. The leading piece holds `window`
// cards drawn only from cards not among the last `window` dealt; the
// trailing piece is everything else, shuffled. Every order that keeps the
// recently dealt cards out of the leading piece is equally likely.
function reshuffle(collator, random) {
    const { source, order, window } = collator;
    if (window === 0) return shuffle(source.slice(), random);
    const recent = new Set(order.slice(-window));
    const fresh = [];
    const held = [];
    for (const cardId of source)
        (recent.has(cardId) ? held : fresh).push(cardId);
    shuffle(fresh, random);
    const leading = fresh.slice(0, window);
    const trailing = shuffle(fresh.slice(window).concat(held), random);
    return leading.concat(trailing);
}

function createWeightedCollator(children, random) {
    let totalWeight = 0;
    for (const child of children) {
        child.accumulator = random() * 0.001;
        totalWeight += child.weight;
    }
    return { kind: 'weighted', children, totalWeight };
}

function nextLeafCard(collator, random) {
    if (collator.source.length === 0) return null;
    if (collator.cursor >= collator.order.length) {
        collator.order = reshuffle(collator, random);
        collator.cursor = 0;
    }
    return collator.order[collator.cursor++];
}

// Smooth weighted round-robin: each child gains its weight every draw, the
// child with the highest accumulator is picked and pays back the total.
function nextWeightedCard(collator, random) {
    if (collator.children.length === 0) return null;
    let selected = null;
    for (const child of collator.children) {
        child.accumulator += child.weight;
        if (!selected || child.accumulator > selected.accumulator)
            selected = child;
    }
    selected.accumulator -= collator.totalWeight;
    return nextCard(selected.collator, random);
}

export function nextCard(collator, random = Math.random) {
    return collator.kind === 'leaf'
        ? nextLeafCard(collator, random)
        : nextWeightedCard(collator, random);
}

// Window for a run leaf: a leaf with share s of the slot is drawn at most
// ceil(count * s) + 1 times per pack, so keep ceil(count * s) cards apart.
function runLeafWindow(count, share) {
    return Math.min(count - 1, Math.ceil(count * share));
}

function createRunPoolCollator(pool, slot, totalWeight, random) {
    const colorCountChildren = pool.runBuckets.map(colorCountBucket => ({
        weight: colorCountBucket.size,
        collator: createWeightedCollator(
            colorCountBucket.identities.map(identityBucket => ({
                weight: identityBucket.size,
                collator: createLeafCollator(
                    identityBucket.cardIds,
                    random,
                    runLeafWindow(
                        slot.count,
                        pool.weight * identityBucket.size / totalWeight
                    )
                )
            })),
            random
        )
    }));
    return createWeightedCollator(colorCountChildren, random);
}

function createRunsCollator(slot, random) {
    const totalWeight = slot.pools.reduce(
        (total, pool) => total + pool.weight * pool.size,
        0
    );
    const poolChildren = slot.pools.map(pool => ({
        weight: pool.weight * pool.size,
        collator: createRunPoolCollator(pool, slot, totalWeight, random)
    }));
    return createWeightedCollator(poolChildren, random);
}

function createSheetCollator(slot, random) {
    const sheet = [];
    for (const pool of slot.pools)
        for (let i = 0; i < pool.weight; i++)
            sheet.push(...pool.cardIds);
    return createLeafCollator(sheet, random, slot.count - 1);
}

export function createSlotCollator(slot, random = Math.random) {
    return slot.collation === 'sheet'
        ? createSheetCollator(slot, random)
        : createRunsCollator(slot, random);
}

// Holds collator state for one set, so consecutive packs continue the same
// runs and sheets the way repeated presses of the TTS generator do.
export class PackGenerator {
    constructor(packSlots, random = Math.random) {
        this.packSlots = packSlots;
        this.random = random;
        this.collators = packSlots.map(slot => createSlotCollator(slot, random));
    }

    nextPack() {
        const cardIds = [];
        this.packSlots.forEach((slot, index) => {
            for (let i = 0; i < slot.count; i++) {
                const cardId = nextCard(this.collators[index], this.random);
                if (cardId !== null) cardIds.push(cardId);
            }
        });
        return cardIds;
    }
}
