import { joinRoom } from 'trystero';
import { getTabClientId } from './draftStorage.js';

const APP_ID = `card-yard-draft-v1:${globalThis.location?.host || 'local'}`;

export function getClientId() {
    return getTabClientId();
}

export function generateRoomCode() {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, b => alphabet[b % alphabet.length]).join('');
}

export function connectRoom(roomCode, onStatus) {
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
