import {
    clearActiveTabSession,
    markGuestSeatDisconnected,
    saveActiveTabSession,
    saveGuestSeat,
    setTabClientId
} from './draftStorage.js';
import { connectRoom, getClientId } from './trysteroRoom.js';

const RECONNECT_POLL_MS = 2500;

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

    const retryTimer = setInterval(() => {
        if (!hostPeerId && !left) announceTo();
    }, RECONNECT_POLL_MS);

    const handlePageHide = () => {
        markGuestSeatDisconnected(roomCode, clientId);
    };
    globalThis.addEventListener?.('pagehide', handlePageHide);

    room.onPeerJoin(({ peerId }) => {
        if (!hostPeerId) announceTo(peerId);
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
