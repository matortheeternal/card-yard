import {
    SYNTHETIC_SET_CODE,
    WUBRG_BASICS,
    getBasicLandMeta,
    resolveBasicLandCard,
    suggestBasicLands
} from './basicLands.js';

export function isLimitedDeck(deck) {
    return Boolean(deck && deck.format === 'limited');
}

export function addCardToZone(deck, card, zone = 'main', delta = 1) {
    const list = deck?.zones?.[zone];
    if (!list || !card) return false;

    const setCode = card.setCode || SYNTHETIC_SET_CODE;
    const slug = card.slug;
    const existing = list.find(e => e.setCode === setCode && e.slug === slug);
    if (existing) {
        existing.qty += delta;
        if (existing.qty <= 0) {
            deck.zones[zone] = list.filter(e => e !== existing);
        }
    } else if (delta > 0) {
        list.push({ setCode, slug, qty: delta });
    }
    return true;
}

export function setCardQtyInZone(deck, zone, setCode, slug, newQty) {
    const list = deck?.zones?.[zone];
    if (!list) return false;

    const idx = list.findIndex(e => e.setCode === setCode && e.slug === slug);
    if (newQty <= 0) {
        if (idx >= 0) list.splice(idx, 1);
    } else if (idx >= 0) {
        list[idx].qty = newQty;
    } else {
        list.push({ setCode, slug, qty: newQty });
    }
    return true;
}

export function moveOneCard(deck, fromZone, toZone, setCode, slug) {
    if (!deck || fromZone === toZone) return false;
    const source = deck.zones?.[fromZone];
    const target = deck.zones?.[toZone];
    if (!source || !target) return false;

    const entry = source.find(e => e.setCode === setCode && e.slug === slug);
    if (!entry) return false;

    entry.qty -= 1;
    if (entry.qty <= 0) {
        deck.zones[fromZone] = source.filter(e => e !== entry);
    }

    const dest = target.find(e => e.setCode === setCode && e.slug === slug);
    if (dest) dest.qty += 1;
    else target.push({ setCode, slug, qty: 1 });
    return true;
}

export function getBasicLandCountInMain(deck, code, resolveEntry) {
    if (!deck) return 0;
    const meta = getBasicLandMeta(code);
    if (!meta) return 0;
    let total = 0;
    for (const entry of deck.zones.main) {
        const card = resolveEntry(entry);
        const name = (card?.front?.name || card?.baseName || '').toLowerCase();
        if (name === meta.name.toLowerCase()) total += entry.qty;
    }
    return total;
}

export function setBasicLandCountInMain(deck, code, count, allCards, resolveEntry) {
    if (!deck) return false;
    const meta = getBasicLandMeta(code);
    if (!meta) return false;

    deck.zones.main = deck.zones.main.filter(entry => {
        const card = resolveEntry(entry);
        const name = (card?.front?.name || card?.baseName || '').toLowerCase();
        return name !== meta.name.toLowerCase();
    });

    if (count > 0) {
        const basicCard = resolveBasicLandCard(code, allCards, deck.setCode);
        deck.zones.main.push({
            setCode: basicCard.setCode,
            slug: basicCard.slug,
            qty: count
        });
    }
    return true;
}

export function getTargetDeckSize(deck) {
    if (!deck) return 40;
    const commanderCount = (deck.zones.commander || []).reduce((s, e) => s + (e.qty || 0), 0);
    if (deck.format === 'commander') return Math.max(0, 100 - commanderCount);
    if (deck.format === 'constructed') return 60;
    if (deck.format === 'limited') return 40;
    return 0;
}

export function applyAutoBasicLands(deck, allCards, resolveEntry) {
    if (!deck) return 0;
    const targetSize = getTargetDeckSize(deck) || 40;
    const resolvedMain = deck.zones.main.map(entry => ({
        card: resolveEntry(entry),
        qty: entry.qty
    }));
    const suggested = suggestBasicLands(resolvedMain, targetSize);

    for (const basic of WUBRG_BASICS) {
        setBasicLandCountInMain(deck, basic.code, suggested[basic.code] || 0, allCards, resolveEntry);
    }
    return Object.values(suggested).reduce((a, b) => a + b, 0);
}
