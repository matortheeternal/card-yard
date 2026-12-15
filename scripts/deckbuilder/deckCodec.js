import { SYNTHETIC_SET_CODE } from './basicLands.js';

/**
 * Compact URL codec for Card Yard decks.
 *
 * Plaintext payload format (v1):
 *   1
 *   <name>
 *   <format>|<mode>|<setCode>
 *   C:<set>:<qty>*<slug>,<slug>;<set2>:<slug>
 *   M:...
 *   S:...
 *   K:...
 *
 * Compressed with raw deflate (`CompressionStream('deflate-raw')`) and encoded
 * as URL-safe base64 (no padding) so even a 101-card singleton Commander deck
 * stays around ~1,200 chars in `#d=...`.
 */

const FORMAT_VERSION = '1';
const ZONE_PREFIXES = [
    ['commander', 'C'],
    ['main', 'M'],
    ['side', 'S'],
    ['considering', 'K'],
];

function bytesToBase64Url(bytes) {
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    const base64 = typeof btoa === 'function'
        ? btoa(binary)
        : Buffer.from(bytes).toString('base64');
    return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(str) {
    const normalized = str.replace(/-/g, '+').replace(/_/g, '/');
    const padLength = (4 - (normalized.length % 4)) % 4;
    const padded = normalized + '='.repeat(padLength);
    if (typeof atob === 'function') {
        const binary = atob(padded);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
            bytes[i] = binary.charCodeAt(i);
        }
        return bytes;
    }
    return new Uint8Array(Buffer.from(padded, 'base64'));
}

async function runStreamTransform(bytes, StreamCtor) {
    const stream = new StreamCtor('deflate-raw');
    const writer = stream.writable.getWriter();
    writer.write(bytes);
    writer.close();

    const reader = stream.readable.getReader();
    const chunks = [];
    let total = 0;
    while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        total += value.length;
    }
    const out = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
        out.set(chunk, offset);
        offset += chunk.length;
    }
    return out;
}

function serializeZoneEntries(entries = []) {
    if (!entries.length) return '';

    // Group by setCode to avoid repeating set codes for every card
    const bySet = new Map();
    for (const entry of entries) {
        if (!entry?.slug || !entry.qty || entry.qty <= 0) continue;
        const setCode = entry.setCode || SYNTHETIC_SET_CODE;
        if (!bySet.has(setCode)) bySet.set(setCode, []);
        const token = entry.qty === 1 ? entry.slug : `${entry.qty}*${entry.slug}`;
        bySet.get(setCode).push(token);
    }

    const groups = [];
    for (const [setCode, tokens] of bySet.entries()) {
        groups.push(`${setCode}:${tokens.join(',')}`);
    }
    return groups.join(';');
}

function parseZoneEntries(raw) {
    if (!raw) return [];
    const entries = [];
    for (const group of raw.split(';')) {
        const colonIdx = group.indexOf(':');
        if (colonIdx <= 0) continue;
        const setCode = group.slice(0, colonIdx);
        const listStr = group.slice(colonIdx + 1);
        if (!listStr) continue;
        for (const token of listStr.split(',')) {
            if (!token) continue;
            const starIdx = token.indexOf('*');
            if (starIdx > 0) {
                const qty = parseInt(token.slice(0, starIdx), 10);
                const slug = token.slice(starIdx + 1);
                if (slug && Number.isFinite(qty) && qty > 0) {
                    entries.push({ setCode, slug, qty });
                }
            } else {
                entries.push({ setCode, slug: token, qty: 1 });
            }
        }
    }
    return entries;
}

export function serializeDeckPayload(deck) {
    const safeName = String(deck.name || 'Untitled Deck').replace(/[\r\n]+/g, ' ').trim();
    const format = String(deck.format || 'constructed').replace(/[|\r\n]+/g, '');
    const mode = String(deck.mode || 'constructed').replace(/[|\r\n]+/g, '');
    const setCode = String(deck.setCode || '').replace(/[|\r\n]+/g, '');

    const lines = [
        FORMAT_VERSION,
        safeName,
        `${format}|${mode}|${setCode}`,
    ];

    const zones = deck.zones || {};
    for (const [zoneKey, prefix] of ZONE_PREFIXES) {
        const serialized = serializeZoneEntries(zones[zoneKey]);
        if (serialized) {
            lines.push(`${prefix}:${serialized}`);
        }
    }

    return lines.join('\n');
}

export function parseDeckPayload(text) {
    const lines = String(text || '').split('\n');
    if (lines.length < 3 || lines[0] !== FORMAT_VERSION) {
        throw new Error('Unsupported or corrupted deck link format.');
    }

    const name = lines[1].trim() || 'Untitled Deck';
    const [format = 'constructed', mode = 'constructed', setCode = ''] = lines[2].split('|');

    const zones = {
        commander: [],
        main: [],
        side: [],
        considering: [],
    };

    const prefixToZone = new Map(ZONE_PREFIXES.map(([k, p]) => [p, k]));
    for (let i = 3; i < lines.length; i++) {
        const line = lines[i];
        if (!line || line.length < 3 || line[1] !== ':') continue;
        const zoneKey = prefixToZone.get(line[0]);
        if (!zoneKey) continue;
        zones[zoneKey] = parseZoneEntries(line.slice(2));
    }

    return {
        name,
        format,
        mode,
        setCode,
        zones,
    };
}

export async function encodeDeckToHash(deck) {
    const payload = serializeDeckPayload(deck);
    const rawBytes = new TextEncoder().encode(payload);

    if (typeof CompressionStream === 'function') {
        const compressed = await runStreamTransform(rawBytes, CompressionStream);
        return `z.${bytesToBase64Url(compressed)}`;
    }
    return `u.${bytesToBase64Url(rawBytes)}`;
}

export async function decodeDeckFromHash(encoded) {
    if (!encoded || typeof encoded !== 'string') {
        throw new Error('Empty deck link.');
    }
    const clean = encoded.trim();
    let mode = 'z';
    let data = clean;
    if (clean.startsWith('z.') || clean.startsWith('u.')) {
        mode = clean[0];
        data = clean.slice(2);
    }

    const bytes = base64UrlToBytes(data);
    let rawBytes;
    if (mode === 'z') {
        if (typeof DecompressionStream !== 'function') {
            throw new Error('This browser does not support compressed deck links.');
        }
        rawBytes = await runStreamTransform(bytes, DecompressionStream);
    } else {
        rawBytes = bytes;
    }

    const text = new TextDecoder().decode(rawBytes);
    return parseDeckPayload(text);
}

export async function buildDeckShareUrl(deck, baseUrl, extraParams = {}) {
    const encoded = await encodeDeckToHash(deck);
    const params = new URLSearchParams();
    params.set('d', encoded);
    for (const [key, value] of Object.entries(extraParams)) {
        if (value !== undefined && value !== null && value !== '') {
            params.set(key, String(value));
        }
    }
    const url = new URL(baseUrl);
    url.hash = params.toString();
    return url.toString();
}

/**
 * Shortens a deck share URL client-side via is.gd (CORS-enabled, no auth).
 * Throws an Error with a user-friendly message if unavailable or rejected.
 */
export async function shortenShareUrl(longUrl) {
    const endpoint = `https://is.gd/create.php?format=json&url=${encodeURIComponent(longUrl)}`;
    const response = await fetch(endpoint);
    if (!response.ok) {
        throw new Error(`Shortener returned HTTP ${response.status}`);
    }
    const data = await response.json();
    if (data.shorturl) {
        return data.shorturl;
    }
    throw new Error(data.errormessage || 'Could not shorten URL.');
}
