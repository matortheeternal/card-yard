// Fills in `commanderColors` on card faces that don't have it.
//
// @sigil-sifter/magic-cm 3.x reads color identity (`id:` searches) from
// face.commanderColors, which card-magician computes (ColorIdentity.
// commanderColors) but the WebExporter doesn't export yet. This approximates
// it: printed/indicator colors, colors from the mana cost and color override,
// and mana symbols in rules text outside reminder text.
import { ActivationCost } from 'mana-scribe';

const colorOrder = ['w', 'u', 'b', 'r', 'g'];
const MANA_SYMBOL_PATTERN = /{[^{}]+}/g;
const REMINDER_TEXT_PATTERN = /\([^()]*\)/g;

function symbolColors(text) {
    const colors = [];
    for (const match of text.matchAll(MANA_SYMBOL_PATTERN)) {
        try {
            for (const symbol of ActivationCost.parse(match[0]).symbols)
                colors.push(...(symbol.colors || []));
        } catch {
            // not a mana symbol mana-scribe knows; it adds no color
        }
    }
    return colors;
}

function costText(manaCost) {
    if (!manaCost) return '';
    if (typeof manaCost === 'string') return manaCost;
    if (Array.isArray(manaCost))
        return manaCost.map(symbol => `{${symbol}}`).join('');
    return '';
}

function faceCommanderColors(face) {
    const colors = new Set();
    const add = char => {
        const c = String(char || '').toLowerCase();
        if (colorOrder.includes(c)) colors.add(c);
    };
    (face.colors || []).forEach(color => add(color.char));
    (face.colorOverride || []).forEach(add);
    symbolColors(costText(face.manaCost)).forEach(add);
    const rulesText = [face.preText, face.rulesText, face.postText]
        .filter(Boolean).join('\n\n')
        .replace(REMINDER_TEXT_PATTERN, '');
    symbolColors(rulesText).forEach(add);
    return colorOrder.filter(c => colors.has(c));
}

function cardFaces(card) {
    const faces = [];
    for (const face of [card.front, card.back]) {
        if (!face) continue;
        faces.push(face, face.top, face.bottom, face.adventure);
    }
    return faces.filter(Boolean);
}

export function addCommanderColors(card) {
    for (const face of cardFaces(card)) {
        if (!Array.isArray(face.commanderColors))
            face.commanderColors = faceCommanderColors(face);
    }
}
