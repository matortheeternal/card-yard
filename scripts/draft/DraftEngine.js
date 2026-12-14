export class DraftEngine {
    constructor({
        setCode = '',
        packCount = 3,
        botCount = 0,
        packGenerator = null,
        random = Math.random
    } = {}) {
        this.setCode = setCode;
        this.packCount = Math.max(1, Math.min(6, Number(packCount) || 3));
        this.botCount = Math.max(0, Math.min(7, Number(botCount) || 0));
        this.packGenerator = packGenerator;
        this.random = random;

        this.phase = 'lobby'; // 'lobby' | 'drafting' | 'complete'
        this.round = 0;
        this.seats = [];
        this._nextPackId = 1;
    }

    get direction() {
        return this.round % 2 === 1 ? 'left' : 'right';
    }

    updateSettings({ setCode, packCount, botCount, packGenerator } = {}) {
        if (this.phase !== 'lobby')
            return { ok: false, error: 'Cannot change settings after draft has started.' };

        if (setCode !== undefined) this.setCode = setCode;
        if (packCount !== undefined) this.packCount = Math.max(1, Math.min(6, Number(packCount) || 1));
        if (botCount !== undefined) this.botCount = Math.max(0, Math.min(7, Number(botCount) || 0));
        if (packGenerator !== undefined) this.packGenerator = packGenerator;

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
        this.seats.push(seat);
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
        const index = this.seats.findIndex(s => s.id === id && !s.isHost);
        if (index === -1) return false;
        this.seats.splice(index, 1);
        return true;
    }

    start() {
        if (this.phase !== 'lobby')
            return { ok: false, error: 'Draft has already started.' };
        if (!this.packGenerator)
            return { ok: false, error: 'No pack generator configured for the selected set.' };
        if (this.seats.length === 0)
            return { ok: false, error: 'At least one player is required to start.' };

        for (let i = 1; i <= this.botCount; i++) {
            this.seats.push({
                id: `bot-${i}`,
                name: `Bot ${i}`,
                isHost: false,
                isBot: true,
                connected: true,
                picks: [],
                packQueue: []
            });
        }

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

                const pickIndex = Math.floor(this.random() * pack.cards.length);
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
