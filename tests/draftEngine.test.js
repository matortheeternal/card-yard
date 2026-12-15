import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DraftEngine } from '../scripts/draft/DraftEngine.js';

function makeMockGenerator(packs) {
    let cursor = 0;
    return {
        nextPack() {
            const pack = packs[cursor % packs.length];
            cursor++;
            return pack.slice();
        }
    };
}

describe('DraftEngine', () => {
    it('passes packs left in round 1 and right in round 2', () => {
        const engine = new DraftEngine({
            setCode: 'TST',
            packCount: 2,
            packGenerator: makeMockGenerator([
                [1, 2],
                [3, 4],
                [5, 6],
                [11, 12],
                [13, 14],
                [15, 16]
            ])
        });

        engine.addPlayer({ id: 'a', name: 'Alice', isHost: true });
        engine.addPlayer({ id: 'b', name: 'Bob' });
        engine.addPlayer({ id: 'c', name: 'Cara' });

        assert.equal(engine.start().ok, true);
        assert.equal(engine.round, 1);
        assert.equal(engine.direction, 'left');

        // Round 1: Alice gets [1, 2], picks 1, passes [2] left to Bob
        const aliceStart = engine.getSeatState('a');
        assert.deepEqual(aliceStart.currentPack.cards.map(c => c.cardId), [1, 2]);
        assert.equal(engine.submitPick('a', aliceStart.currentPack.cards[0].uid).ok, true);

        // Bob has his original pack [3, 4] + Alice's [2] queued behind it
        const bobState1 = engine.getSeatState('b');
        assert.equal(bobState1.queuedPackCount, 2);
        assert.deepEqual(bobState1.currentPack.cards.map(c => c.cardId), [3, 4]);

        // Bob picks 3 (passes [4] to Cara), then immediately sees Alice's [2]
        assert.equal(engine.submitPick('b', bobState1.currentPack.cards[0].uid).ok, true);
        const bobState2 = engine.getSeatState('b');
        assert.deepEqual(bobState2.currentPack.cards.map(c => c.cardId), [2]);

        // Finish round 1
        assert.equal(engine.submitPick('b', bobState2.currentPack.cards[0].uid).ok, true);
        const cara1 = engine.getSeatState('c');
        assert.equal(engine.submitPick('c', cara1.currentPack.cards[0].uid).ok, true);
        const cara2 = engine.getSeatState('c');
        assert.equal(engine.submitPick('c', cara2.currentPack.cards[0].uid).ok, true);
        const alice2 = engine.getSeatState('a');
        assert.equal(engine.submitPick('a', alice2.currentPack.cards[0].uid).ok, true);

        // Round 2 should now be active and passing right
        assert.equal(engine.round, 2);
        assert.equal(engine.direction, 'right');

        // Alice picks from [11, 12] -> passes [12] right to Cara
        const aliceR2 = engine.getSeatState('a');
        assert.deepEqual(aliceR2.currentPack.cards.map(c => c.cardId), [11, 12]);
        assert.equal(engine.submitPick('a', aliceR2.currentPack.cards[0].uid).ok, true);

        const caraR2 = engine.getSeatState('c');
        assert.equal(caraR2.queuedPackCount, 2);
    });

    it('auto-picks for bots and completes a solo + bots draft', () => {
        const engine = new DraftEngine({
            setCode: 'TST',
            packCount: 2,
            autofillSeats: 4,
            packGenerator: makeMockGenerator([[1, 2, 3, 4]]),
            random: () => 0
        });

        engine.addPlayer({ id: 'host', name: 'Host', isHost: true });
        assert.equal(engine.seats.length, 4);
        assert.equal(engine.botCount, 3);
        assert.equal(engine.start().ok, true);

        let picks = 0;
        while (engine.phase === 'drafting') {
            const state = engine.getSeatState('host');
            assert.ok(state.currentPack, 'Human should always have a pack when drafting with bots');
            const res = engine.submitPick('host', state.currentPack.cards[0].uid);
            assert.equal(res.ok, true);
            picks++;
        }

        assert.equal(engine.phase, 'complete');
        assert.equal(picks, 8);
        assert.equal(engine.getSeatState('host').picks.length, 8);
    });

    it('autofills bots dynamically as players join/leave and supports manual add/remove', () => {
        const engine = new DraftEngine({
            setCode: 'TST',
            autofillSeats: 4,
            packGenerator: makeMockGenerator([[1, 2]])
        });

        engine.addPlayer({ id: 'host', name: 'Host', isHost: true });
        assert.equal(engine.seats.length, 4);
        assert.equal(engine.botCount, 3);

        // Second human joins -> replaces one bot to stay at 4 seats
        engine.addPlayer({ id: 'p2', name: 'Guest' });
        assert.equal(engine.seats.length, 4);
        assert.equal(engine.botCount, 2);
        assert.deepEqual(engine.seats.map(s => s.name), ['Host', 'Guest', 'Bot 1', 'Bot 2']);

        // Second human leaves -> bot fills back in
        engine.removePlayer('p2');
        assert.equal(engine.seats.length, 4);
        assert.equal(engine.botCount, 3);

        // Changing autofill target adjusts bots
        engine.setAutofillSeats(8);
        assert.equal(engine.seats.length, 8);
        assert.equal(engine.botCount, 7);

        // Manual remove switches autofill to manual (null) and renumbers bots
        const firstBot = engine.seats.find(s => s.isBot);
        assert.equal(engine.removeBot(firstBot.id).ok, true);
        assert.equal(engine.autofillSeats, null);
        assert.equal(engine.botCount, 6);
        assert.equal(engine.seats.find(s => s.isBot).name, 'Bot 1');

        // Manual add adds a bot
        assert.equal(engine.addBot().ok, true);
        assert.equal(engine.botCount, 7);
    });

    it('handles duplicate card IDs in the same pack via unique card uids', () => {
        const engine = new DraftEngine({
            setCode: 'TST',
            packCount: 1,
            packGenerator: makeMockGenerator([[7, 7]])
        });

        engine.addPlayer({ id: 'host', name: 'Host', isHost: true });
        engine.start();

        const state1 = engine.getSeatState('host');
        assert.equal(state1.currentPack.cards.length, 2);
        assert.notEqual(state1.currentPack.cards[0].uid, state1.currentPack.cards[1].uid);

        engine.submitPick('host', state1.currentPack.cards[0].uid);
        const state2 = engine.getSeatState('host');
        assert.equal(state2.currentPack.cards.length, 1);
        assert.equal(state2.currentPack.cards[0].cardId, 7);
    });

    it('allows disconnected players to rejoin mid-draft without losing their seat', () => {
        const engine = new DraftEngine({
            setCode: 'TST',
            packCount: 1,
            packGenerator: makeMockGenerator([[1, 2], [3, 4]])
        });

        engine.addPlayer({ id: 'host', name: 'Host', isHost: true });
        engine.addPlayer({ id: 'guest', name: 'Guest' });
        engine.start();

        engine.setPlayerConnected('guest', false);
        assert.equal(engine.getSeatState('host').seats[1].connected, false);

        const rejoin = engine.addPlayer({ id: 'guest', name: 'Guest' });
        assert.equal(rejoin.ok, true);
        assert.equal(rejoin.rejoined, true);
        assert.equal(engine.getSeatState('guest').currentPack.cards.length, 2);

        const latecomer = engine.addPlayer({ id: 'late', name: 'Late' });
        assert.equal(latecomer.ok, false);
    });

    it('serializes and restores mid-draft state accurately via fromSnapshot', () => {
        const generator = makeMockGenerator([[1, 2, 3], [4, 5, 6], [7, 8, 9], [10, 11, 12]]);
        const engine = new DraftEngine({
            setCode: 'TST',
            packCount: 2,
            packGenerator: generator
        });

        engine.addPlayer({ id: 'host', name: 'Host', isHost: true });
        engine.addPlayer({ id: 'guest', name: 'Guest' });
        engine.start();

        // Host makes 1 pick, passing remaining 2 cards to guest
        const hostStart = engine.getSeatState('host');
        engine.submitPick('host', hostStart.currentPack.cards[0].uid);

        const snapshot = engine.serialize();
        const restored = DraftEngine.fromSnapshot(snapshot, { packGenerator: generator });

        assert.equal(restored.phase, 'drafting');
        assert.equal(restored.round, 1);
        assert.equal(restored.getSeatState('host').picks.length, 1);
        // Remote guest starts disconnected on restore until they re-handshake
        assert.equal(restored.getSeatState('host').seats[0].connected, true);
        assert.equal(restored.getSeatState('host').seats[1].connected, false);
        assert.equal(restored.getSeatState('guest').queuedPackCount, 2);

        // Guest reconnects and finishes picks cleanly
        const rejoin = restored.addPlayer({ id: 'guest', name: 'Guest' });
        assert.equal(rejoin.ok, true);
        assert.equal(rejoin.rejoined, true);
        assert.equal(restored.getSeatState('host').seats[1].connected, true);
    });
});
