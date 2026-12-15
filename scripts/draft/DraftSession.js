import { joinRoom } from 'trystero';
import { DraftEngine } from './DraftEngine.js';
import { createBotPicker } from './BotPicker.js';
import {
    clearActiveTabSession,
    getTabClientId,
    markGuestSeatDisconnected,
    saveActiveTabSession,
    saveGuestSeat,
    saveHostDraft,
    setTabClientId
} from './draftStorage.js';

const APP_ID = `card-yard-draft-v1:${globalThis.location?.host || 'local'}`;
const RECONNECT_POLL_MS = 2500;

export function getClientId() {
    return getTabClientId();
}

export function generateRoomCode() {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, b => alphabet[b % alphabet.length]).join('');
}

function connectRoom(roomCode, onStatus) {
    const room = joinRoom(
        {
            appId: APP_ID,
            identity: 'none'
        },
        roomCode.toUpperCase()
    );

    room.onError(error => {
        console.warn('[draft] trystero error:', error);
        if (error.code === 'relay-failed') {
            onStatus?.('Signaling relay unreachable — check your network connection.');
        } else if (error.code === 'peer-connect-failed') {
            onStatus?.('A peer failed to connect over WebRTC (strict NAT/firewall).');
        }
    });

    return room;
}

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

        // If this clientId previously had a different peerId (e.g. tab refresh), replace mapping.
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

    // Emit initial state immediately and persist snapshot
    broadcastState();

    return {
        role: 'host',
        roomCode,
        clientId,
        setAutofillSeats(targetSeats) {
            const res = engine.setAutofillSeats(targetSeats);
            if (!res.ok) {
                onError?.(res.error);
                return res;
            }
            broadcastState();
            return res;
        },
        addBot() {
            const res = engine.addBot();
            if (!res.ok) {
                onError?.(res.error);
                return res;
            }
            broadcastState();
            return res;
        },
        removeBot(botId) {
            const res = engine.removeBot(botId);
            if (!res.ok) {
                onError?.(res.error);
                return res;
            }
            broadcastState();
            return res;
        },
        startDraft() {
            const res = engine.start();
            if (!res.ok) {
                onError?.(res.error);
                return res;
            }
            onStatus?.('Draft started!');
            broadcastState();
            return res;
        },
        submitPick(cardUid) {
            const res = engine.submitPick(clientId, cardUid);
            if (!res.ok) {
                onError?.(res.error);
                return res;
            }
            broadcastState();
            return res;
        },
        async leave() {
            persistHostState();
            clearActiveTabSession();
            await room.leave();
        }
    };
}

export function createGuestSession({
    roomCode,
    playerName,
    clientId: explicitClientId = null,
    onState,
    onStatus,
    onError
}) {
    const clientId = explicitClientId || getClientId();
    if (explicitClientId) setTabClientId(explicitClientId);

    const room = connectRoom(roomCode, onStatus);
    const helloAction = room.makeAction('hello');
    const pickAction = room.makeAction('pick');
    const stateAction = room.makeAction('state');
    const errorAction = room.makeAction('error');

    let hostPeerId = null;
    let left = false;

    function announceTo(target = null) {
        if (left) return;
        helloAction.send({ clientId, name: playerName }, target ? { target } : undefined).catch(() => {});
    }

    // Periodically re-announce while waiting for the host (handles host refresh / signaling races)
    const retryTimer = setInterval(() => {
        if (!hostPeerId && !left) {
            announceTo();
        }
    }, RECONNECT_POLL_MS);

    const handlePageHide = () => {
        markGuestSeatDisconnected(roomCode, clientId);
    };
    globalThis.addEventListener?.('pagehide', handlePageHide);

    room.onPeerJoin(({ peerId }) => {
        if (!hostPeerId) {
            announceTo(peerId);
        }
    }, { replay: true });

    stateAction.onMessage((state, { peerId }) => {
        const firstConnect = !hostPeerId;
        hostPeerId = peerId;
        if (firstConnect) {
            onStatus?.(`Connected to room ${roomCode}.`);
        }
        saveGuestSeat({
            roomCode,
            setCode: state.setCode,
            clientId,
            playerName,
            disconnected: false
        });
        saveActiveTabSession({
            role: 'guest',
            roomCode,
            setCode: state.setCode,
            clientId,
            playerName
        });
        onState(state);
    });

    errorAction.onMessage(data => {
        if (data?.message) onError?.(data.message);
    });

    room.onPeerLeave(({ peerId }) => {
        if (peerId === hostPeerId) {
            hostPeerId = null;
            onStatus?.('Host disconnected — waiting for host to return…');
        }
    });

    onStatus?.(`Connecting to room ${roomCode} via WebRTC…`);
    room.ready
        .then(() => announceTo())
        .catch(err => onError?.(err.message || 'Failed to connect to signaling relays.'));

    return {
        role: 'guest',
        roomCode,
        clientId,
        submitPick(cardUid) {
            if (!hostPeerId) {
                onError?.('Not connected to the host yet.');
                return { ok: false };
            }
            pickAction.send({ clientId, cardUid }, { target: hostPeerId }).catch(err => {
                onError?.(`Failed to send pick: ${err.message}`);
            });
            return { ok: true };
        },
        async leave() {
            left = true;
            clearInterval(retryTimer);
            globalThis.removeEventListener?.('pagehide', handlePageHide);
            markGuestSeatDisconnected(roomCode, clientId);
            clearActiveTabSession();
            await room.leave();
        }
    };
}
