const DEFAULT_PACK_COUNT = 3;
const MAX_SEATS = 12;

export class DraftEngine {
    constructor({
        setCode = '',
        packCount = DEFAULT_PACK_COUNT,
        autofillSeats = null,
        packGenerator = null,
        botPicker = null,
        random = Math.random
    } = {}) {
        this.setCode = setCode;
        this.packCount = Math.max(1, Math.min(6, Number(packCount) || DEFAULT_PACK_COUNT));
        this.autofillSeats = autofillSeats === null ? null : Math.max(0, Math.min(MAX_SEATS, Number(autofillSeats) || 0));
        this.packGenerator = packGenerator;
        this.botPicker = botPicker;
        this.random = random;

        this.phase = 'lobby'; // 'lobby' | 'drafting' | 'complete'
        this.round = 0;
        this.seats = [];
        this._nextPackId = 1;
        this._nextBotId = 1;
    }

    get direction() {
        return this.round % 2 === 1 ? 'left' : 'right';
    }

    get botCount() {
        return this.seats.filter(s => s.isBot).length;
    }

    serialize() {
        return {
            version: 1,
            setCode: this.setCode,
            packCount: this.packCount,
            autofillSeats: this.autofillSeats,
            phase: this.phase,
            round: this.round,
            nextPackId: this._nextPackId,
            nextBotId: this._nextBotId,
            seats: this.seats.map(s => ({
                id: s.id,
                name: s.name,
                isHost: s.isHost,
                isBot: s.isBot,
                connected: s.connected,
                picks: s.picks.slice(),
                packQueue: s.packQueue.map(p => ({
                    id: p.id,
                    round: p.round,
                    cards: p.cards.map(c => ({ uid: c.uid, cardId: c.cardId }))
                }))
            }))
        };
    }

    static fromSnapshot(snapshot, { packGenerator = null, botPicker = null, random = Math.random } = {}) {
        if (!snapshot || typeof snapshot !== 'object' || !Array.isArray(snapshot.seats)) {
            throw new Error('Invalid draft snapshot.');
        }

        const engine = new DraftEngine({
            setCode: snapshot.setCode || '',
            packCount: snapshot.packCount ?? DEFAULT_PACK_COUNT,
            autofillSeats: snapshot.autofillSeats ?? null,
            packGenerator,
            botPicker,
            random
        });

        engine.phase = ['lobby', 'drafting', 'complete'].includes(snapshot.phase)
            ? snapshot.phase
            : 'lobby';
        engine.round = Number(snapshot.round) || 0;
        engine._nextPackId = Math.max(1, Number(snapshot.nextPackId) || 1);
        engine._nextBotId = Math.max(1, Number(snapshot.nextBotId) || 1);
        engine.seats = snapshot.seats.map(s => ({
            id: String(s.id),
            name: String(s.name || 'Player'),
            isHost: Boolean(s.isHost),
            isBot: Boolean(s.isBot),
            // On restore, host & bots are online; remote human peers will flip to true on reconnect.
            connected: Boolean(s.isHost || s.isBot),
            picks: Array.isArray(s.picks) ? s.picks.slice() : [],
            packQueue: Array.isArray(s.packQueue)
                ? s.packQueue.map(p => ({
                    id: p.id,
                    round: p.round,
                    cards: Array.isArray(p.cards)
                        ? p.cards.map(c => ({ uid: c.uid, cardId: c.cardId }))
                        : []
                }))
                : []
        }));

        return engine;
    }

    setAutofillSeats(targetSeats) {
        if (this.phase !== 'lobby')
            return { ok: false, error: 'Cannot change bots after draft has started.' };

        this.autofillSeats = Math.max(0, Math.min(MAX_SEATS, Number(targetSeats) || 0));
        this._syncAutofillBots();
        return { ok: true };
    }

    addBot() {
        if (this.phase !== 'lobby')
            return { ok: false, error: 'Cannot add bots after draft has started.' };
        if (this.seats.length >= MAX_SEATS)
            return { ok: false, error: `Maximum of ${MAX_SEATS} seats reached.` };

        this.autofillSeats = null;
        this._appendBot();
        return { ok: true };
    }

    removeBot(botId) {
        if (this.phase !== 'lobby')
            return { ok: false, error: 'Cannot remove bots after draft has started.' };

        const index = this.seats.findIndex(s => s.id === botId && s.isBot);
        if (index === -1)
            return { ok: false, error: 'Bot seat not found.' };

        this.autofillSeats = null;
        this.seats.splice(index, 1);
        this._renumberBots();
        return { ok: true };
    }

    addPlayer({ id, name, isHost = false }) {
        const existing = this.seats.find(s => s.id === id);
        if (existing) {
            if (name) existing.name = name;
            existing.connected = true;
            return { ok: true, seat: existing, rejoined: true };
        }

        if (this.phase !== 'lobby')
            return { ok: false, error: 'Draft is already in progress.' };

        const seat = {
            id,
            name: name || 'Player',
            isHost: Boolean(isHost),
            isBot: false,
            connected: true,
            picks: [],
            packQueue: []
        };

        // Insert humans before bots so the lobby seat list stays tidy
        const firstBotIndex = this.seats.findIndex(s => s.isBot);
        if (firstBotIndex === -1) {
            this.seats.push(seat);
        } else {
            this.seats.splice(firstBotIndex, 0, seat);
        }

        this._syncAutofillBots();
        return { ok: true, seat, rejoined: false };
    }

    setPlayerConnected(id, connected) {
        const seat = this.seats.find(s => s.id === id);
        if (!seat || seat.isBot) return false;
        seat.connected = Boolean(connected);
        return true;
    }

    removePlayer(id) {
        if (this.phase !== 'lobby') return false;
        const index = this.seats.findIndex(s => s.id === id && !s.isHost && !s.isBot);
        if (index === -1) return false;
        this.seats.splice(index, 1);
        this._syncAutofillBots();
        return true;
    }

    start() {
        if (this.phase !== 'lobby')
            return { ok: false, error: 'Draft has already started.' };
        if (!this.packGenerator)
            return { ok: false, error: 'No pack generator configured for the selected set.' };
        if (this.seats.length === 0)
            return { ok: false, error: 'At least one player is required to start.' };

        this.phase = 'drafting';
        this.round = 1;
        this._dealRound();
        return { ok: true };
    }

    submitPick(seatId, cardUid) {
        if (this.phase !== 'drafting')
            return { ok: false, error: 'Draft is not active.' };

        const seatIndex = this.seats.findIndex(s => s.id === seatId);
        if (seatIndex === -1)
            return { ok: false, error: 'Unknown player seat.' };

        const seat = this.seats[seatIndex];
        if (seat.packQueue.length === 0)
            return { ok: false, error: 'No pack is currently waiting for you.' };

        const pack = seat.packQueue[0];
        const cardIndex = pack.cards.findIndex(c => c.uid === cardUid);
        if (cardIndex === -1)
            return { ok: false, error: 'Card is not in your current pack.' };

        const [picked] = pack.cards.splice(cardIndex, 1);
        seat.picks.push(picked.cardId);
        seat.packQueue.shift();

        if (pack.cards.length > 0) {
            const nextIndex = this._nextSeatIndex(seatIndex);
            this.seats[nextIndex].packQueue.push(pack);
        }

        this._processBots();
        this._checkRoundCompletion();
        return { ok: true, pickedCardId: picked.cardId };
    }

    getSeatState(seatId) {
        const seat = this.seats.find(s => s.id === seatId) || null;
        const currentPack = seat?.packQueue[0]
            ? {
                id: seat.packQueue[0].id,
                round: seat.packQueue[0].round,
                cards: seat.packQueue[0].cards.map(c => ({ uid: c.uid, cardId: c.cardId }))
            }
            : null;

        return {
            phase: this.phase,
            setCode: this.setCode,
            packCount: this.packCount,
            autofillSeats: this.autofillSeats,
            botCount: this.botCount,
            round: this.round,
            direction: this.direction,
            selfSeatId: seat ? seat.id : null,
            seats: this.seats.map(s => ({
                id: s.id,
                name: s.name,
                isHost: s.isHost,
                isBot: s.isBot,
                connected: s.connected,
                queuedPacks: s.packQueue.length,
                pickCount: s.picks.length
            })),
            currentPack,
            queuedPackCount: seat ? seat.packQueue.length : 0,
            picks: seat ? seat.picks.slice() : []
        };
    }

    _appendBot() {
        const id = `bot-${this._nextBotId++}`;
        this.seats.push({
            id,
            name: '',
            isHost: false,
            isBot: true,
            connected: true,
            picks: [],
            packQueue: []
        });
        this._renumberBots();
    }

    _renumberBots() {
        let n = 1;
        for (const seat of this.seats) {
            if (seat.isBot) seat.name = `Bot ${n++}`;
        }
    }

    _syncAutofillBots() {
        if (this.phase !== 'lobby' || this.autofillSeats === null) return;
        const humanCount = this.seats.filter(s => !s.isBot).length;
        const desiredBots = Math.max(0, this.autofillSeats - humanCount);

        while (this.botCount < desiredBots) {
            this._appendBot();
        }
        while (this.botCount > desiredBots) {
            const lastBotIndex = this.seats.findLastIndex(s => s.isBot);
            if (lastBotIndex === -1) break;
            this.seats.splice(lastBotIndex, 1);
        }
        this._renumberBots();
    }

    _nextSeatIndex(index) {
        const count = this.seats.length;
        return this.direction === 'left'
            ? (index + 1) % count
            : (index - 1 + count) % count;
    }

    _dealRound() {
        for (const seat of this.seats) {
            const packId = this._nextPackId++;
            const cardIds = this.packGenerator.nextPack();
            const cards = cardIds.map((cardId, slotIndex) => ({
                uid: `p${packId}-s${slotIndex}`,
                cardId
            }));
            if (cards.length > 0) {
                seat.packQueue.push({ id: packId, round: this.round, cards });
            }
        }
        this._processBots();
        this._checkRoundCompletion();
    }

    _processBots() {
        let progressed = true;
        while (progressed) {
            progressed = false;
            for (let i = 0; i < this.seats.length; i++) {
                const seat = this.seats[i];
                if (!seat.isBot || seat.packQueue.length === 0) continue;

                const pack = seat.packQueue.shift();
                if (pack.cards.length === 0) continue;

                const rawIndex = typeof this.botPicker === 'function'
                    ? this.botPicker(pack, seat)
                    : Math.floor(this.random() * pack.cards.length);
                const pickIndex = Number.isInteger(rawIndex) && rawIndex >= 0 && rawIndex < pack.cards.length
                    ? rawIndex
                    : 0;
                const [picked] = pack.cards.splice(pickIndex, 1);
                seat.picks.push(picked.cardId);

                if (pack.cards.length > 0) {
                    const nextIndex = this._nextSeatIndex(i);
                    this.seats[nextIndex].packQueue.push(pack);
                }
                progressed = true;
            }
        }
    }

    _checkRoundCompletion() {
        if (this.phase !== 'drafting') return;
        const anyPacksLeft = this.seats.some(s => s.packQueue.length > 0);
        if (anyPacksLeft) return;

        if (this.round < this.packCount) {
            this.round++;
            this._dealRound();
        } else {
            this.phase = 'complete';
        }
    }
}
