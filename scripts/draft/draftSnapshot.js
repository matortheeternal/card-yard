const VALID_PHASES = ['lobby', 'drafting', 'complete'];

function clonePack(pack) {
    return {
        id: pack.id,
        round: pack.round,
        cards: Array.isArray(pack.cards)
            ? pack.cards.map(c => ({ uid: c.uid, cardId: c.cardId }))
            : []
    };
}

export function serializeEngine(engine) {
    return {
        version: 1,
        setCode: engine.setCode,
        packCount: engine.packCount,
        autofillSeats: engine.autofillSeats,
        phase: engine.phase,
        round: engine.round,
        nextPackId: engine._nextPackId,
        nextBotId: engine._nextBotId,
        seats: engine.seats.map(s => ({
            id: s.id,
            name: s.name,
            isHost: s.isHost,
            isBot: s.isBot,
            connected: s.connected,
            picks: s.picks.slice(),
            packQueue: s.packQueue.map(clonePack)
        }))
    };
}

export function hydrateEngineFromSnapshot(engine, snapshot) {
    engine.phase = VALID_PHASES.includes(snapshot.phase) ? snapshot.phase : 'lobby';
    engine.round = Number(snapshot.round) || 0;
    engine._nextPackId = Math.max(1, Number(snapshot.nextPackId) || 1);
    engine._nextBotId = Math.max(1, Number(snapshot.nextBotId) || 1);
    engine.seats = snapshot.seats.map(s => ({
        id: String(s.id),
        name: String(s.name || 'Player'),
        isHost: Boolean(s.isHost),
        isBot: Boolean(s.isBot),
        // On restore, host & bots are online; remote human peers flip to true on reconnect.
        connected: Boolean(s.isHost || s.isBot),
        picks: Array.isArray(s.picks) ? s.picks.slice() : [],
        packQueue: Array.isArray(s.packQueue) ? s.packQueue.map(clonePack) : []
    }));
    return engine;
}

export function projectSeatState(engine, seatId) {
    const seat = engine.seats.find(s => s.id === seatId) || null;
    const currentPack = seat?.packQueue[0] ? clonePack(seat.packQueue[0]) : null;

    return {
        phase: engine.phase,
        setCode: engine.setCode,
        packCount: engine.packCount,
        autofillSeats: engine.autofillSeats,
        botCount: engine.botCount,
        round: engine.round,
        direction: engine.direction,
        selfSeatId: seat ? seat.id : null,
        seats: engine.seats.map(s => ({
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
