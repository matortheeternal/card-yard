import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PackGenerator, createSlotCollator, nextCard } from '../scripts/simulator/collation.js';

function seededRandom(seed = 1) {
    return () => {
        seed = (seed * 1664525 + 1013904223) % 4294967296;
        return seed / 4294967296;
    };
}

function countBy(values, key = v => v) {
    const counts = new Map();
    for (const value of values) counts.set(key(value), (counts.get(key(value)) || 0) + 1);
    return counts;
}

function draw(collator, count, random) {
    return Array.from({ length: count }, () => nextCard(collator, random));
}

test('sheet collation draws each card weight times per pass through the sheet', () => {
    const slot = {
        count: 1,
        collation: 'sheet',
        pools: [
            { weight: 2, size: 3, cardIds: [1, 2, 3] },
            { weight: 1, size: 2, cardIds: [4, 5] }
        ]
    };
    const random = seededRandom(7);
    const collator = createSlotCollator(slot, random);
    for (let pass = 0; pass < 3; pass++) {
        const counts = countBy(draw(collator, 8, random));
        assert.deepEqual(
            [1, 2, 3, 4, 5].map(id => counts.get(id)),
            [2, 2, 2, 1, 1]
        );
    }
});

test('runs collation spreads evenly across equally sized color groups', () => {
    const colors = ['w', 'u', 'b', 'r', 'g'];
    const colorOf = new Map();
    const identities = colors.map((colorIdentity, i) => {
        const cardIds = Array.from({ length: 10 }, (_, n) => i * 10 + n + 1);
        cardIds.forEach(id => colorOf.set(id, colorIdentity));
        return { colorIdentity, size: 10, cardIds };
    });
    const slot = {
        count: 10,
        collation: 'runs',
        pools: [{
            weight: 1,
            size: 50,
            cardIds: [...colorOf.keys()],
            runBuckets: [{ colorCount: 1, size: 50, identities }]
        }]
    };
    const generator = new PackGenerator([slot], seededRandom(3));
    for (let i = 0; i < 20; i++) {
        const pack = generator.nextPack();
        const counts = countBy(pack, id => colorOf.get(id));
        assert.deepEqual(colors.map(c => counts.get(c)), [2, 2, 2, 2, 2]);
    }
});

test('runs collation weights color-count groups by size', () => {
    const slot = {
        count: 10,
        collation: 'runs',
        pools: [{
            weight: 1,
            size: 100,
            cardIds: [],
            runBuckets: [
                { colorCount: 1, size: 80, identities: [{ colorIdentity: 'w', size: 80, cardIds: Array.from({ length: 80 }, (_, i) => i + 1) }] },
                { colorCount: 2, size: 20, identities: [{ colorIdentity: 'wu', size: 20, cardIds: Array.from({ length: 20 }, (_, i) => i + 81) }] }
            ]
        }]
    };
    const generator = new PackGenerator([slot], seededRandom(11));
    let gold = 0;
    for (let i = 0; i < 50; i++)
        gold += generator.nextPack().filter(id => id > 80).length;
    assert.equal(gold, 100);
});

test('pack generator fills each slot with its count, in slot order', () => {
    const slots = [
        { count: 3, collation: 'sheet', pools: [{ weight: 1, size: 5, cardIds: [1, 2, 3, 4, 5] }] },
        { count: 0, collation: 'sheet', pools: [{ weight: 1, size: 1, cardIds: [9] }] },
        { count: 1, collation: 'sheet', pools: [{ weight: 1, size: 2, cardIds: [6, 7] }] }
    ];
    const pack = new PackGenerator(slots, seededRandom(5)).nextPack();
    assert.equal(pack.length, 4);
    assert.ok(pack.slice(0, 3).every(id => id <= 5));
    assert.ok([6, 7].includes(pack[3]));
    assert.equal(new Set(pack.slice(0, 3)).size, 3);
});

function hasDuplicate(values) {
    return new Set(values).size !== values.length;
}

function runSlot(count, groups, firstId = 1) {
    let nextId = firstId;
    const identities = groups.map((size, index) => ({
        colorIdentity: String(index),
        size,
        cardIds: Array.from({ length: size }, () => nextId++)
    }));
    const size = groups.reduce((total, groupSize) => total + groupSize, 0);
    return {
        count,
        collation: 'runs',
        pools: [{
            weight: 1,
            size,
            cardIds: identities.flatMap(identity => identity.cardIds),
            runBuckets: [{ colorCount: 1, size, identities }]
        }]
    };
}

test('runs collation never repeats a card within a pack across reshuffles', () => {
    // Unequal group sizes bunch a group's picks where its cycle wraps; this
    // layout (TPA's mono-color uncommons) used to give duplicate packs.
    const slots = [
        runSlot(4, [19, 18, 18, 18, 18]),
        runSlot(10, [19, 19, 19, 19, 19, 2, 2, 2, 1], 1000)
    ];
    for (let seed = 1; seed <= 5; seed++) {
        const generator = new PackGenerator(slots, seededRandom(seed));
        for (let i = 0; i < 4000; i++)
            assert.equal(hasDuplicate(generator.nextPack()), false);
    }
});

test('sheet collation never repeats a card within a pack across reshuffles', () => {
    const slot = {
        count: 3,
        collation: 'sheet',
        pools: [{ weight: 1, size: 7, cardIds: [1, 2, 3, 4, 5, 6, 7] }]
    };
    const generator = new PackGenerator([slot], seededRandom(9));
    for (let i = 0; i < 4000; i++)
        assert.equal(hasDuplicate(generator.nextPack()), false);
});

test('reshuffles keep every card dealt once per pass', () => {
    const slot = {
        count: 4,
        collation: 'sheet',
        pools: [{ weight: 1, size: 9, cardIds: [1, 2, 3, 4, 5, 6, 7, 8, 9] }]
    };
    const random = seededRandom(13);
    const collator = createSlotCollator(slot, random);
    for (let pass = 0; pass < 200; pass++) {
        const dealt = draw(collator, 9, random).sort((a, b) => a - b);
        assert.deepEqual(dealt, [1, 2, 3, 4, 5, 6, 7, 8, 9]);
    }
});
