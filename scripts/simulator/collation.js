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

function createLeafCollator(source, random) {
    return {
        kind: 'leaf',
        source,
        order: shuffle(source.slice(), random),
        cursor: 0
    };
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
        collator.order = shuffle(collator.source.slice(), random);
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

function createRunPoolCollator(pool, random) {
    const colorCountChildren = pool.runBuckets.map(colorCountBucket => ({
        weight: colorCountBucket.size,
        collator: createWeightedCollator(
            colorCountBucket.identities.map(identityBucket => ({
                weight: identityBucket.size,
                collator: createLeafCollator(identityBucket.cardIds, random)
            })),
            random
        )
    }));
    return createWeightedCollator(colorCountChildren, random);
}

function createRunsCollator(slot, random) {
    const poolChildren = slot.pools.map(pool => ({
        weight: pool.weight * pool.size,
        collator: createRunPoolCollator(pool, random)
    }));
    return createWeightedCollator(poolChildren, random);
}

function createSheetCollator(slot, random) {
    const sheet = [];
    for (const pool of slot.pools)
        for (let i = 0; i < pool.weight; i++)
            sheet.push(...pool.cardIds);
    return createLeafCollator(sheet, random);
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
