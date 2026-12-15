import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
    SYNTHETIC_SET_CODE,
    resolveBasicLandCard,
    suggestBasicLands,
} from '../scripts/deckbuilder/basicLands.js';
import {
    encodeDeckToHash,
    decodeDeckFromHash,
    buildDeckShareUrl,
} from '../scripts/deckbuilder/deckCodec.js';
import {
    exportDeckToText,
    exportDeckToCockatrice,
    importDeckFromString,
} from '../scripts/deckbuilder/deckFormats.js';
import {
    computeDeckStats,
    groupResolvedEntries,
    buildShuffledLibrary,
} from '../scripts/deckbuilder/deckStats.js';

function makeCard({
    setCode = 'TPA',
    name,
    slug,
    superType = 'Creature',
    manaCost = ['1', 'W'],
    cmc = 2,
    color = 'W',
    colors = 'W',
    rarity = 'common',
}) {
    return {
        setCode,
        slug: slug || name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        baseName: name,
        color,
        colors,
        commanderColors: colors,
        rarity,
        front: {
            name,
            superType,
            manaCost,
            cmc,
        },
    };
}

const SAMPLE_CATALOG = [
    makeCard({ name: 'Savannah Lions', manaCost: ['W'], cmc: 1, color: 'W', colors: 'W', rarity: 'rare' }),
    makeCard({ name: 'Counterspell', superType: 'Instant', manaCost: ['U', 'U'], cmc: 2, color: 'U', colors: 'U', rarity: 'uncommon' }),
    makeCard({ name: 'Lightning Bolt', superType: 'Instant', manaCost: ['R'], cmc: 1, color: 'R', colors: 'R', rarity: 'common' }),
    makeCard({ name: 'Azorius Signet', superType: 'Artifact', manaCost: ['2'], cmc: 2, color: 'C', colors: '', rarity: 'uncommon' }),
    makeCard({ name: 'Serra Angel', manaCost: ['3', 'W', 'W'], cmc: 5, color: 'W', colors: 'W', rarity: 'uncommon' }),
    makeCard({ name: 'Plains', superType: 'Basic Land', manaCost: [], cmc: 0, color: 'L', colors: '', rarity: 'basic' }),
];

describe('basicLands', () => {
    it('resolves set basic lands when present and falls back to synthetic basic lands', () => {
        const plains = resolveBasicLandCard('Plains', SAMPLE_CATALOG, 'TPA');
        assert.equal(plains.setCode, 'TPA');
        assert.equal(plains.isSyntheticBasic, undefined);

        const island = resolveBasicLandCard('U', SAMPLE_CATALOG, 'TPA');
        assert.equal(island.setCode, SYNTHETIC_SET_CODE);
        assert.equal(island.isSyntheticBasic, true);
        assert.equal(island.front.name, 'Island');
    });

    it('suggests basic lands proportionally to colored mana pips', () => {
        const entries = [
            { card: SAMPLE_CATALOG[0], qty: 10 }, // 10 W pips
            { card: SAMPLE_CATALOG[1], qty: 5 },  // 10 U pips
            { card: SAMPLE_CATALOG[2], qty: 8 },  // 8 R pips
        ];
        // 23 spells -> 17 lands needed for 40-card Limited
        const suggested = suggestBasicLands(entries, 40);
        const total = Object.values(suggested).reduce((a, b) => a + b, 0);
        assert.equal(total, 17);
        assert.equal(suggested.B, 0);
        assert.equal(suggested.G, 0);
        assert.ok(suggested.W >= 5 && suggested.U >= 5 && suggested.R >= 4);
    });
});

describe('deckCodec', () => {
    it('round-trips a deck with all zones through compressed hash encoding', async () => {
        const deck = {
            name: 'Jeskai Tempo',
            format: 'constructed',
            mode: 'constructed',
            setCode: 'TPA',
            zones: {
                commander: [{ setCode: 'TPA', slug: 'serra-angel', qty: 1 }],
                main: [
                    { setCode: 'TPA', slug: 'savannah-lions', qty: 4 },
                    { setCode: 'TPA', slug: 'counterspell', qty: 4 },
                    { setCode: '_', slug: 'island', qty: 8 },
                ],
                side: [{ setCode: 'TPA', slug: 'lightning-bolt', qty: 3 }],
                considering: [{ setCode: 'TPA', slug: 'azorius-signet', qty: 1 }],
            },
        };

        const encoded = await encodeDeckToHash(deck);
        const decoded = await decodeDeckFromHash(encoded);

        assert.deepEqual(decoded, deck);

        const shareUrl = await buildDeckShareUrl(deck, 'https://example.github.io/card-yard/deckbuilder');
        assert.ok(shareUrl.includes('#d='));
    });

    it('keeps a 101-card singleton Commander deck well under 2,000 characters', async () => {
        const main = Array.from({ length: 100 }, (_, i) => ({
            setCode: 'TPA',
            slug: `unique-custom-commander-card-name-${i + 1}`,
            qty: 1,
        }));
        const commanderDeck = {
            name: 'Five-Color Custom Legends',
            format: 'commander',
            mode: 'constructed',
            setCode: 'TPA',
            zones: {
                commander: [{ setCode: 'TPA', slug: 'legendary-commander-hero', qty: 1 }],
                main,
                side: [],
                considering: [],
            },
        };

        const encoded = await encodeDeckToHash(commanderDeck);
        assert.ok(encoded.length < 1800, `Expected <1800 chars, got ${encoded.length}`);

        const decoded = await decodeDeckFromHash(encoded);
        assert.equal(decoded.zones.commander.length, 1);
        assert.equal(decoded.zones.main.length, 100);
        assert.equal(decoded.name, 'Five-Color Custom Legends');
    });
});

describe('deckFormats', () => {
    const resolveCard = entry =>
        SAMPLE_CATALOG.find(c => c.setCode === entry.setCode && c.slug === entry.slug)
        || resolveBasicLandCard(entry.slug, SAMPLE_CATALOG, 'TPA');

    it('exports and imports plain-text Moxfield/Arena decklists', () => {
        const deck = {
            name: 'UW Flyers',
            zones: {
                commander: [],
                main: [
                    { setCode: 'TPA', slug: 'savannah-lions', qty: 4 },
                    { setCode: 'TPA', slug: 'counterspell', qty: 2 },
                    { setCode: '_', slug: 'island', qty: 6 },
                ],
                side: [{ setCode: 'TPA', slug: 'lightning-bolt', qty: 2 }],
                considering: [],
            },
        };

        const txt = exportDeckToText(deck, resolveCard);
        assert.ok(txt.includes('4 Savannah Lions'));
        assert.ok(txt.includes('Sideboard\n2 Lightning Bolt'));

        const imported = importDeckFromString(txt, SAMPLE_CATALOG, 'TPA');
        assert.equal(imported.unmatched.length, 0);
        assert.equal(imported.zones.main.length, 3);
        assert.equal(imported.zones.side.length, 1);
        assert.equal(imported.zones.side[0].slug, 'lightning-bolt');
    });

    it('exports and imports Cockatrice XML (.cod)', () => {
        const deck = {
            name: 'Boros Draft',
            zones: {
                commander: [],
                main: [
                    { setCode: 'TPA', slug: 'savannah-lions', qty: 2 },
                    { setCode: 'TPA', slug: 'plains', qty: 8 },
                ],
                side: [{ setCode: 'TPA', slug: 'lightning-bolt', qty: 1 }],
                considering: [],
            },
        };

        const xml = exportDeckToCockatrice(deck, resolveCard);
        assert.ok(xml.includes('<cockatrice_deck version="1">'));
        assert.ok(xml.includes('<deckname>Boros Draft</deckname>'));

        const imported = importDeckFromString(xml, SAMPLE_CATALOG, 'TPA');
        assert.equal(imported.name, 'Boros Draft');
        assert.equal(imported.unmatched.length, 0);
        assert.equal(imported.zones.main.length, 2);
        assert.equal(imported.zones.side.length, 1);
    });
});

describe('deckStats', () => {
    it('computes mana curve, pips, avg MV, grouping, and shuffled library', () => {
        const resolved = [
            { entry: { qty: 4, slug: 'savannah-lions' }, card: SAMPLE_CATALOG[0] },
            { entry: { qty: 2, slug: 'counterspell' }, card: SAMPLE_CATALOG[1] },
            { entry: { qty: 2, slug: 'serra-angel' }, card: SAMPLE_CATALOG[4] },
            { entry: { qty: 8, slug: 'plains' }, card: SAMPLE_CATALOG[5] },
        ];

        const stats = computeDeckStats(resolved);
        assert.equal(stats.totalCards, 16);
        assert.equal(stats.landCount, 8);
        assert.equal(stats.spellCount, 8);
        assert.equal(stats.creatureCount, 6);
        assert.equal(stats.nonCreatureSpellCount, 2);
        assert.equal(stats.pips.W, 8); // 4*1 + 2*2
        assert.equal(stats.pips.U, 4); // 2*2
        assert.deepEqual(stats.colorIdentity, ['W', 'U']);
        assert.equal(stats.curve[1].creatures, 4);
        assert.equal(stats.curve[2].nonCreatures, 2);
        assert.equal(stats.curve[5].creatures, 2);

        const groups = groupResolvedEntries(resolved, 'type', 'cmc');
        assert.deepEqual(groups.map(g => g.label), ['Creature', 'Instant', 'Land']);

        const lib = buildShuffledLibrary(resolved, () => 0.5);
        assert.equal(lib.length, 16);
    });
});
