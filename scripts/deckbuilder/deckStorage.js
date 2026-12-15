const STORAGE_KEY = 'card-yard-decks-v1';

function generateDeckId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }
    return `deck-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function readAllRaw() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

function writeAllRaw(decks) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(decks));
}

export function normalizeDeck(input = {}) {
    const now = Date.now();
    return {
        id: input.id || generateDeckId(),
        name: String(input.name || 'Untitled Deck').trim() || 'Untitled Deck',
        format: input.format || 'constructed',
        mode: input.mode || (input.format === 'limited' ? 'limited' : 'constructed'),
        setCode: input.setCode || '',
        zones: {
            commander: Array.isArray(input.zones?.commander) ? input.zones.commander : [],
            main: Array.isArray(input.zones?.main) ? input.zones.main : [],
            side: Array.isArray(input.zones?.side) ? input.zones.side : [],
            considering: Array.isArray(input.zones?.considering) ? input.zones.considering : [],
        },
        createdAt: input.createdAt || now,
        updatedAt: input.updatedAt || now,
    };
}

export function listDecks() {
    return readAllRaw()
        .map(normalizeDeck)
        .sort((a, b) => b.updatedAt - a.updatedAt);
}

export function getDeck(id) {
    if (!id) return null;
    const found = readAllRaw().find(d => d.id === id);
    return found ? normalizeDeck(found) : null;
}

export function saveDeck(deck) {
    const normalized = normalizeDeck({
        ...deck,
        updatedAt: Date.now(),
    });
    const decks = readAllRaw();
    const idx = decks.findIndex(d => d.id === normalized.id);
    if (idx >= 0) {
        decks[idx] = normalized;
    } else {
        decks.unshift(normalized);
    }
    writeAllRaw(decks);
    return normalized;
}

export function createDeck(overrides = {}) {
    const deck = normalizeDeck({
        ...overrides,
        id: generateDeckId(),
        createdAt: Date.now(),
        updatedAt: Date.now(),
    });
    return saveDeck(deck);
}

export function duplicateDeck(id) {
    const original = getDeck(id);
    if (!original) return null;
    return createDeck({
        ...original,
        name: `${original.name} (Copy)`,
        zones: {
            commander: original.zones.commander.map(e => ({ ...e })),
            main: original.zones.main.map(e => ({ ...e })),
            side: original.zones.side.map(e => ({ ...e })),
            considering: original.zones.considering.map(e => ({ ...e })),
        },
    });
}

export function deleteDeck(id) {
    const decks = readAllRaw().filter(d => d.id !== id);
    writeAllRaw(decks);
}
