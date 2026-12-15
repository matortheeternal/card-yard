import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createBotPicker } from '../scripts/draft/BotPicker.js';
import { DraftEngine } from '../scripts/draft/DraftEngine.js';

function makePack(cardIds) {
    return {
        id: 1,
        round: 1,
        cards: cardIds.map((cardId, i) => ({ uid: `p1-s${i}`, cardId }))
    };
}

describe('BotPicker', () => {
    const catalog = [
        // 1: White mythic bomb
        { name: 'Angel Bomb', rarity: 'mythic', colors: 'W', identity: 'W', cmc: 5, isCreature: true, isLand: false, isBasic: false },
        // 2: Blue common
        { name: 'Blue Common', rarity: 'common', colors: 'U', identity: 'U', cmc: 3, isCreature: true, isLand: false, isBasic: false },
        // 3: White common
        { name: 'White Common', rarity: 'common', colors: 'W', identity: 'W', cmc: 2, isCreature: true, isLand: false, isBasic: false },
        // 4: Red uncommon (off-color for UW)
        { name: 'Red Uncommon', rarity: 'uncommon', colors: 'R', identity: 'R', cmc: 3, isCreature: true, isLand: false, isBasic: false },
        // 5: Basic Plains
        { name: 'Plains', rarity: 'land', colors: '', identity: 'W', cmc: 0, isCreature: false, isLand: true, isBasic: true },
        // 6: UW dual land (common)
        { name: 'Azorius Tapland', rarity: 'common', colors: '', identity: 'UW', cmc: 0, isCreature: false, isLand: true, isBasic: false },
        // 7: White 6-drop noncreature
        { name: 'Expensive Enchantment', rarity: 'common', colors: 'W', identity: 'W', cmc: 6, isCreature: false, isLand: false, isBasic: false },
        // 8: Common with explicit high rating override
        { name: 'Premium Removal', rarity: 'common', colors: 'B', identity: 'B', cmc: 2, isCreature: false, isLand: false, isBasic: false, rating: 4.5 }
    ];

    it('takes the highest-rarity bomb on pick 1 while staying open', () => {
        const picker = createBotPicker(catalog, { jitterScale: 0 });
        const idx = picker(makePack([2, 1, 3, 5]), { picks: [] });
        assert.equal(idx, 1); // Angel Bomb (id 1)
    });

    it('commits to its top 2 colors and prefers an on-color common over an off-color uncommon', () => {
        const picker = createBotPicker(catalog, { jitterScale: 0 });
        // Bot already has 6 UW picks (locked into W/U)
        const seat = { picks: [1, 3, 3, 2, 2, 2] };
        const idx = picker(makePack([4, 3]), seat); // Red Uncommon vs White Common
        assert.equal(idx, 1); // Picks White Common
    });

    it('values on-color fixing dual lands over basic lands and off-color cards', () => {
        const picker = createBotPicker(catalog, { jitterScale: 0 });
        const seat = { picks: [1, 3, 3, 2, 2, 2, 3, 2] };
        const idx = picker(makePack([5, 4, 6]), seat); // Basic Plains, Red Uncommon, UW Dual
        assert.equal(idx, 2); // Picks Azorius Tapland
    });

    it('prefers curve creatures when light on creatures and heavy on high-CMC spells', () => {
        const picker = createBotPicker(catalog, { jitterScale: 0 });
        // 5 expensive non-creatures in white
        const seat = { picks: [7, 7, 7, 7, 7] };
        const idx = picker(makePack([7, 3]), seat); // 6-drop noncreature vs 2-drop creature
        assert.equal(idx, 1); // Picks White Common 2-drop creature
    });

    it('respects explicit per-card rating overrides', () => {
        const picker = createBotPicker(catalog, { jitterScale: 0 });
        const idx = picker(makePack([1, 8]), { picks: [] }); // Mythic (4.0) vs rated common (4.5)
        assert.equal(idx, 1); // Picks Premium Removal
    });

    it('integrates with DraftEngine end-to-end', () => {
        const picker = createBotPicker(catalog, { jitterScale: 0 });
        const engine = new DraftEngine({
            setCode: 'TST',
            packCount: 1,
            autofillSeats: 2,
            botPicker: picker,
            packGenerator: {
                nextPack: () => [2, 1, 5]
            }
        });
        engine.addPlayer({ id: 'host', name: 'Host', isHost: true });
        engine.start();

        // Bot 1 should have automatically picked Angel Bomb (id 1) from its opening pack
        const botSeat = engine.seats.find(s => s.isBot);
        assert.equal(botSeat.picks[0], 1);
    });
});
