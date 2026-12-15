import { DraftEngine } from './DraftEngine.js';
import { createBotPicker } from './BotPicker.js';
import { getClientId } from './trysteroRoom.js';

export function createLocalSession({
    playerName,
    setCode,
    autofillSeats = 8,
    packGenerator,
    cards = null,
    onState,
    onStatus,
    onError
}) {
    const clientId = getClientId();
    const engine = new DraftEngine({
        setCode,
        autofillSeats,
        packGenerator,
        botPicker: createBotPicker(cards)
    });
    engine.addPlayer({ id: clientId, name: playerName, isHost: true });

    const startRes = engine.start();
    if (!startRes.ok) {
        onError?.(startRes.error);
    } else {
        onStatus?.(`Solo draft vs. ${engine.botCount} bots (local — no P2P connection).`);
        onState(engine.getSeatState(clientId));
    }

    return {
        role: 'local',
        roomCode: null,
        clientId,
        submitPick(cardUid) {
            const res = engine.submitPick(clientId, cardUid);
            if (!res.ok) {
                onError?.(res.error);
                return res;
            }
            onState(engine.getSeatState(clientId));
            return res;
        },
        async leave() {}
    };
}
