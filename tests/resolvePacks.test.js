import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolvePackSlots } from '../tasks/resolvePacks.js';

function card(name, rarity, colors, superType = 'Creature') {
    return {
        front: {
            name,
            rarity,
            superType,
            colors: colors.split('').map(char => ({ char }))
        }
    };
}

const cards = [
    card('White One', 'common', 'w'),
    card('Blue One', 'common', 'u'),
    card('White Two', 'common', 'w'),
    card('Azorius One', 'common', 'wu'),
    card('Artifact One', 'common', '', 'Artifact'),
    card('Rare One', 'rare', 'b'),
    card('Mythic One', 'mythic', 'r'),
    card('Token One', 'common', 'g', 'Token Creature')
];

test('resolves runs slots into color-count and color-identity buckets', () => {
    const [slot] = resolvePackSlots({
        cards,
        pack: [{
            label: 'Common',
            count: '3',
            collation: 'runs',
            pool: [{ expression: 'r:c -t:token', weight: 1 }]
        }]
    });
    assert.equal(slot.count, 3);
    assert.equal(slot.pools.length, 1);
    const [pool] = slot.pools;
    assert.deepEqual(pool.cardIds, [1, 2, 3, 4, 5]);
    assert.deepEqual(pool.runBuckets, [
        { colorCount: 0, size: 1, identities: [{ colorIdentity: 'c', size: 1, cardIds: [5] }] },
        {
            colorCount: 1,
            size: 3,
            identities: [
                { colorIdentity: 'u', size: 1, cardIds: [2] },
                { colorIdentity: 'w', size: 2, cardIds: [1, 3] }
            ]
        },
        { colorCount: 2, size: 1, identities: [{ colorIdentity: 'wu', size: 1, cardIds: [4] }] }
    ]);
});

test('resolves sheet slots with numeric weights and drops empty pools', () => {
    const [slot] = resolvePackSlots({
        cards,
        pack: [{
            label: 'Rare',
            count: 1,
            collation: 'sheet',
            pool: [
                { expression: 'r:r', weight: '2' },
                { expression: 'r:m', weight: 1 },
                { expression: 'r:special', weight: 1 }
            ]
        }]
    });
    assert.deepEqual(slot.pools, [
        { weight: 2, size: 1, cardIds: [6], runBuckets: undefined },
        { weight: 1, size: 1, cardIds: [7], runBuckets: undefined }
    ]);
});

test('uses pre-resolved packSlots when the set provides them', () => {
    const packSlots = [{ label: 'X', count: 1, collation: 'sheet', pools: [] }];
    assert.equal(resolvePackSlots({ cards, packSlots, pack: [] }), packSlots);
});

test('returns null when there is no pack configuration', () => {
    assert.equal(resolvePackSlots({ cards }), null);
    assert.equal(resolvePackSlots({ cards, pack: [] }), null);
});

test('rejects invalid pack configuration', () => {
    const slot = { label: 'Bad', count: 1, collation: 'runs', pool: [{ expression: 'r:c', weight: 1 }] };
    assert.throws(() => resolvePackSlots({ cards, pack: [{ ...slot, collation: 'random' }] }), /Unsupported pack collation/);
    assert.throws(() => resolvePackSlots({ cards, pack: [{ ...slot, count: '1.5' }] }), /count/);
    assert.throws(() => resolvePackSlots({ cards, pack: [{ ...slot, pool: [{ expression: 'r:c', weight: 0 }] }] }), /weight/);
    assert.throws(() => resolvePackSlots({ cards, pack: [{ ...slot, pool: [{ expression: 'r:special', weight: 1 }] }] }), /resolves to no cards/);
});
