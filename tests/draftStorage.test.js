import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    clearGuestSeat,
    clearHostDraft,
    listSavedDrafts,
    loadGuestSeat,
    loadHostDraft,
    markGuestSeatDisconnected,
    saveGuestSeat,
    saveHostDraft
} from '../scripts/draft/draftStorage.js';

function createMemoryStorage() {
    const map = new Map();
    return {
        get length() { return map.size; },
        key(index) { return Array.from(map.keys())[index] ?? null; },
        getItem(key) { return map.has(key) ? map.get(key) : null; },
        setItem(key, value) { map.set(key, String(value)); },
        removeItem(key) { map.delete(key); }
    };
}

describe('draftStorage', () => {
    it('saves, loads, lists, and clears host drafts', () => {
        const storage = createMemoryStorage();
        saveHostDraft({
            roomCode: 'abc123',
            setCode: 'TPA',
            hostClientId: 'host-1',
            playerName: 'Mator',
            snapshot: { phase: 'drafting', round: 2, packCount: 3, seats: [] }
        }, storage);

        const loaded = loadHostDraft('ABC123', storage);
        assert.ok(loaded);
        assert.equal(loaded.roomCode, 'ABC123');
        assert.equal(loaded.hostClientId, 'host-1');
        assert.equal(loaded.snapshot.round, 2);

        const list = listSavedDrafts(storage);
        assert.equal(list.length, 1);
        assert.equal(list[0].role, 'host');

        clearHostDraft('ABC123', storage);
        assert.equal(loadHostDraft('ABC123', storage), null);
    });

    it('tracks guest seats and marks them disconnected on leave', () => {
        const storage = createMemoryStorage();
        saveGuestSeat({
            roomCode: 'K9X2MP',
            setCode: 'TPA',
            clientId: 'guest-9',
            playerName: 'Alice',
            disconnected: false
        }, storage);

        assert.equal(loadGuestSeat('K9X2MP', storage).disconnected, false);

        markGuestSeatDisconnected('K9X2MP', 'guest-9', storage);
        assert.equal(loadGuestSeat('K9X2MP', storage).disconnected, true);

        clearGuestSeat('K9X2MP', storage);
        assert.equal(loadGuestSeat('K9X2MP', storage), null);
    });

    it('omits completed host drafts and prunes expired records', () => {
        const storage = createMemoryStorage();
        saveHostDraft({
            roomCode: 'DONE01',
            setCode: 'TPA',
            hostClientId: 'h1',
            playerName: 'Host',
            snapshot: { phase: 'complete', round: 3, packCount: 3, seats: [] }
        }, storage);
        saveGuestSeat({
            roomCode: 'OLD001',
            setCode: 'TPA',
            clientId: 'g1',
            playerName: 'Old'
        }, storage);

        // Completed host draft is omitted from resume list
        const nowList = listSavedDrafts(storage);
        assert.equal(nowList.length, 1);
        assert.equal(nowList[0].roomCode, 'OLD001');

        // 25 hours later, expired records are pruned
        const future = Date.now() + 25 * 60 * 60 * 1000;
        assert.equal(listSavedDrafts(storage, future).length, 0);
        assert.equal(loadGuestSeat('OLD001', storage, future), null);
    });
});
