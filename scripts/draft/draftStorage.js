const HOST_PREFIX = 'card-yard-draft-host:';
const GUEST_PREFIX = 'card-yard-draft-guest:';
const ACTIVE_TAB_KEY = 'card-yard-draft-active-tab';
const CLIENT_ID_KEY = 'card-yard-draft-client-id';

const RECORD_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

function safeGet(storage, key) {
    try {
        const raw = storage?.getItem(key);
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
}

function safeSet(storage, key, value) {
    try {
        storage?.setItem(key, JSON.stringify(value));
    } catch {
        // Ignore quota / privacy mode errors
    }
}

function safeRemove(storage, key) {
    try {
        storage?.removeItem(key);
    } catch {
        // Ignore storage errors
    }
}

function normalizeRoom(roomCode) {
    return String(roomCode || '').trim().toUpperCase();
}

function isExpired(record, now = Date.now()) {
    return !record || typeof record.updatedAt !== 'number' || (now - record.updatedAt) > RECORD_TTL_MS;
}

export function getTabClientId(session = globalThis.sessionStorage) {
    let id = null;
    try {
        id = session?.getItem(CLIENT_ID_KEY);
    } catch {
        // ignore
    }
    if (!id) {
        id = globalThis.crypto?.randomUUID
            ? globalThis.crypto.randomUUID().slice(0, 12)
            : Math.random().toString(36).slice(2, 14);
        try {
            session?.setItem(CLIENT_ID_KEY, id);
        } catch {
            // ignore
        }
    }
    return id;
}

export function setTabClientId(clientId, session = globalThis.sessionStorage) {
    if (!clientId) return;
    try {
        session?.setItem(CLIENT_ID_KEY, clientId);
    } catch {
        // ignore
    }
}

export function saveActiveTabSession(data, session = globalThis.sessionStorage) {
    safeSet(session, ACTIVE_TAB_KEY, {
        ...data,
        roomCode: normalizeRoom(data.roomCode),
        updatedAt: Date.now()
    });
}

export function loadActiveTabSession(session = globalThis.sessionStorage) {
    return safeGet(session, ACTIVE_TAB_KEY);
}

export function clearActiveTabSession(session = globalThis.sessionStorage) {
    safeRemove(session, ACTIVE_TAB_KEY);
}

export function saveHostDraft({ roomCode, setCode, hostClientId, playerName, snapshot }, local = globalThis.localStorage) {
    const code = normalizeRoom(roomCode);
    if (!code || !snapshot) return;
    safeSet(local, `${HOST_PREFIX}${code}`, {
        role: 'host',
        roomCode: code,
        setCode: setCode || snapshot.setCode || '',
        hostClientId,
        playerName: playerName || 'Host',
        snapshot,
        updatedAt: Date.now()
    });
}

export function loadHostDraft(roomCode, local = globalThis.localStorage, now = Date.now()) {
    const code = normalizeRoom(roomCode);
    if (!code) return null;
    const key = `${HOST_PREFIX}${code}`;
    const record = safeGet(local, key);
    if (!record || isExpired(record, now)) {
        if (record) safeRemove(local, key);
        return null;
    }
    return record;
}

export function clearHostDraft(roomCode, local = globalThis.localStorage) {
    const code = normalizeRoom(roomCode);
    if (!code) return;
    safeRemove(local, `${HOST_PREFIX}${code}`);
}

export function saveGuestSeat({ roomCode, setCode, clientId, playerName, disconnected = false }, local = globalThis.localStorage) {
    const code = normalizeRoom(roomCode);
    if (!code || !clientId) return;
    safeSet(local, `${GUEST_PREFIX}${code}`, {
        role: 'guest',
        roomCode: code,
        setCode: setCode || '',
        clientId,
        playerName: playerName || 'Player',
        disconnected: Boolean(disconnected),
        updatedAt: Date.now()
    });
}

export function markGuestSeatDisconnected(roomCode, clientId, local = globalThis.localStorage) {
    const existing = loadGuestSeat(roomCode, local);
    if (!existing || existing.clientId !== clientId) return;
    saveGuestSeat({ ...existing, disconnected: true }, local);
}

export function loadGuestSeat(roomCode, local = globalThis.localStorage, now = Date.now()) {
    const code = normalizeRoom(roomCode);
    if (!code) return null;
    const key = `${GUEST_PREFIX}${code}`;
    const record = safeGet(local, key);
    if (!record || isExpired(record, now)) {
        if (record) safeRemove(local, key);
        return null;
    }
    return record;
}

export function clearGuestSeat(roomCode, local = globalThis.localStorage) {
    const code = normalizeRoom(roomCode);
    if (!code) return;
    safeRemove(local, `${GUEST_PREFIX}${code}`);
}

export function listSavedDrafts(local = globalThis.localStorage, now = Date.now()) {
    if (!local) return [];
    const results = [];
    const expiredKeys = [];

    for (let i = 0; i < local.length; i++) {
        const key = local.key(i);
        if (!key || (!key.startsWith(HOST_PREFIX) && !key.startsWith(GUEST_PREFIX))) continue;
        const record = safeGet(local, key);
        if (!record || isExpired(record, now)) {
            expiredKeys.push(key);
            continue;
        }
        // Skip completed host drafts from the resume list
        if (record.role === 'host' && record.snapshot?.phase === 'complete') continue;
        results.push(record);
    }

    for (const key of expiredKeys) safeRemove(local, key);

    return results.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}
