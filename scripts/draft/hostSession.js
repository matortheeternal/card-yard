import { DraftEngine } from './DraftEngine.js';
import { createBotPicker } from './BotPicker.js';
import {
    clearActiveTabSession,
    saveActiveTabSession,
    saveHostDraft,
    setTabClientId
} from './draftStorage.js';
import { connectRoom, getClientId } from './trysteroRoom.js';

export function createHostSession({
    roomCode,
    playerName,
    setCode,
    autofillSeats = 8,
    packGenerator,
    cards = null,
    snapshot = null,
    clientId: explicitClientId = null,
    onState,
    onStatus,
    onError
}) {
    const clientId = explicitClientId || getClientId();
    if (explicitClientId) setTabClientId(explicitClientId);

    const botPicker = createBotPicker(cards);
    const engine = snapshot
        ? DraftEngine.fromSnapshot(snapshot, { packGenerator, botPicker })
        : new DraftEngine({ setCode, autofillSeats, packGenerator, botPicker });

    if (!snapshot) {
        engine.addPlayer({ id: clientId, name: playerName, isHost: true });
    } else {
        engine.setPlayerConnected(clientId, true);
    }

    const room = connectRoom(roomCode, onStatus);
    const helloAction = room.makeAction('hello');
    const pickAction = room.makeAction('pick');
    const stateAction = room.makeAction('state');
    const errorAction = room.makeAction('error');

    const peerToClient = new Map();
    const clientToPeer = new Map();

    function persistHostState() {
        saveHostDraft({
            roomCode,
            setCode: engine.setCode,
            hostClientId: clientId,
            playerName,
            snapshot: engine.serialize()
        });
        saveActiveTabSession({
            role: 'host',
            roomCode,
            setCode: engine.setCode,
            clientId,
            playerName
        });
    }

    function broadcastState() {
        persistHostState();
        onState(engine.getSeatState(clientId));
        for (const [peerId, peerClientId] of peerToClient.entries()) {
            const seatState = engine.getSeatState(peerClientId);
            stateAction.send(seatState, { target: peerId }).catch(err => {
                console.warn('[draft] failed to send state to peer', peerId, err);
            });
        }
    }

    helloAction.onMessage((data, { peerId }) => {
        if (!data || typeof data.clientId !== 'string') return;
        const guestId = data.clientId;
        const guestName = String(data.name || 'Player').trim().slice(0, 24) || 'Player';

        const prevPeer = clientToPeer.get(guestId);
        if (prevPeer && prevPeer !== peerId) {
            peerToClient.delete(prevPeer);
        }

        const result = engine.addPlayer({ id: guestId, name: guestName, isHost: false });
        if (!result.ok) {
            errorAction.send({ message: result.error }, { target: peerId }).catch(() => {});
            return;
        }

        peerToClient.set(peerId, guestId);
        clientToPeer.set(guestId, peerId);
        onStatus?.(`${guestName} ${result.rejoined ? 'reconnected' : 'joined the room'}.`);
        broadcastState();
    });

    pickAction.onMessage((data, { peerId }) => {
        if (!data || typeof data.cardUid !== 'string') return;
        const peerClientId = peerToClient.get(peerId);
        if (!peerClientId || peerClientId !== data.clientId) return;

        const result = engine.submitPick(peerClientId, data.cardUid);
        if (!result.ok) {
            errorAction.send({ message: result.error }, { target: peerId }).catch(() => {});
            return;
        }
        broadcastState();
    });

    room.onPeerLeave(({ peerId }) => {
        const guestId = peerToClient.get(peerId);
        if (!guestId) return;
        peerToClient.delete(peerId);
        if (clientToPeer.get(guestId) === peerId) {
            clientToPeer.delete(guestId);
        }

        if (engine.phase === 'lobby') {
            engine.removePlayer(guestId);
        } else {
            engine.setPlayerConnected(guestId, false);
        }
        broadcastState();
    });

    room.ready
        .then(() => {
            onStatus?.(snapshot
                ? `Resumed hosting room ${roomCode}. Waiting for players to reconnect…`
                : `Room ${roomCode} is live. Share the invite link for players to join.`);
        })
        .catch(err => onError?.(err.message || 'Failed to initialize signaling room.'));

    broadcastState();

    function runAndBroadcast(res, statusMsg = null) {
        if (!res.ok) {
            onError?.(res.error);
            return res;
        }
        if (statusMsg) onStatus?.(statusMsg);
        broadcastState();
        return res;
    }

    return {
        role: 'host',
        roomCode,
        clientId,
        setAutofillSeats: targetSeats => runAndBroadcast(engine.setAutofillSeats(targetSeats)),
        addBot: () => runAndBroadcast(engine.addBot()),
        removeBot: botId => runAndBroadcast(engine.removeBot(botId)),
        startDraft: () => runAndBroadcast(engine.start(), 'Draft started!'),
        submitPick: cardUid => runAndBroadcast(engine.submitPick(clientId, cardUid)),
        async leave() {
            persistHostState();
            clearActiveTabSession();
            await room.leave();
        }
    };
}
