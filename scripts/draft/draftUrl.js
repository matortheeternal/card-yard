export function getInviteUrl(roomCode, setCode = '') {
    const url = new URL(window.location.href);
    const params = new URLSearchParams();
    params.set('room', roomCode);
    if (setCode) params.set('set', setCode);
    url.hash = params.toString();
    return url.toString();
}

export function parseInviteFromHash() {
    const raw = window.location.hash.replace(/^#/, '');
    if (!raw) return { roomCode: '', setCode: '' };
    const params = new URLSearchParams(raw);
    return {
        roomCode: (params.get('room') || '').trim().toUpperCase(),
        setCode: (params.get('set') || '').trim().toUpperCase()
    };
}

export function clearUrlHash() {
    if (window.location.hash) {
        history.replaceState(null, '', window.location.pathname + window.location.search);
    }
}
