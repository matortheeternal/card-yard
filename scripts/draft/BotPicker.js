const RARITY_SCORE = {
    mythic: 4.0,
    rare: 3.6,
    special: 3.5,
    uncommon: 2.6,
    common: 1.8,
    land: 0.2
};

const COLOR_WEIGHT_BY_RARITY = {
    mythic: 2.0,
    rare: 1.7,
    special: 1.6,
    uncommon: 1.25,
    common: 1.0,
    land: 0.0
};

const WUBRG = ['W', 'U', 'B', 'R', 'G'];

function parseColors(colorString) {
    const out = [];
    const upper = String(colorString || '').toUpperCase();
    for (const c of WUBRG) {
        if (upper.includes(c)) out.push(c);
    }
    return out;
}

function summarizePool(picks, cards) {
    const colorWeights = { W: 0, U: 0, B: 0, R: 0, G: 0 };
    let spells = 0;
    let creatures = 0;
    let highCmc = 0;
    let nonBasicLands = 0;

    for (const cardId of picks) {
        const card = cards[cardId - 1];
        if (!card) continue;

        if (card.isLand) {
            if (!card.isBasic) nonBasicLands++;
            continue;
        }

        spells++;
        if (card.isCreature) creatures++;
        if ((card.cmc ?? 0) >= 5) highCmc++;

        const weight = COLOR_WEIGHT_BY_RARITY[card.rarity] ?? 1.0;
        for (const color of parseColors(card.colors)) {
            colorWeights[color] += weight;
        }
    }

    const topColors = WUBRG
        .filter(c => colorWeights[c] > 0)
        .sort((a, b) => colorWeights[b] - colorWeights[a])
        .slice(0, 2);

    return {
        pickCount: picks.length,
        colorWeights,
        topColors,
        spells,
        creatures,
        highCmc,
        nonBasicLands
    };
}

export function scoreCardForBot(card, pool, { jitter = 0 } = {}) {
    if (!card) return -Infinity;

    // 1. Base power: explicit rating override if present, else rarity baseline
    let score = typeof card.rating === 'number'
        ? card.rating
        : (RARITY_SCORE[card.rarity] ?? RARITY_SCORE.common);

    // Commitment ramps smoothly from 0 (picks 1–2, stay open) to 1 (pick 12+, locked in)
    const commit = Math.min(1, Math.max(0, (pool.pickCount - 1) / 10));
    const topSet = new Set(pool.topColors);

    // 2. Color commitment & land fixing
    if (card.isBasic) {
        score = 0.1;
    } else if (card.isLand) {
        const landColors = parseColors(card.identity || card.colors);
        const matches = landColors.filter(c => topSet.has(c)).length;

        if (topSet.size > 0) {
            if (matches >= 2) {
                score += 1.4 * commit;
            } else if (matches === 1 || landColors.length >= 4) {
                score += 0.2 * commit;
            } else if (landColors.length > 0) {
                score -= 1.5 * commit;
            }
        }
        if (pool.nonBasicLands >= 4) {
            score -= 0.8;
        }
    } else {
        const cardColors = parseColors(card.colors);

        if (cardColors.length === 0) {
            // Colorless artifacts/spells fit any lane
            score += 0.25 * commit;
        } else if (topSet.size > 0) {
            const matched = cardColors.filter(c => topSet.has(c)).length;
            if (matched === cardColors.length) {
                score += 1.8 * commit;
                if (cardColors.length === 1 && cardColors[0] === pool.topColors[0]) {
                    score += 0.2 * commit;
                }
            } else if (matched > 0) {
                // Partially on-color: splashable if strong, otherwise mild penalty
                score -= 0.45 * commit;
            } else {
                score -= 2.6 * commit;
            }
        }

        if (cardColors.length >= 3) {
            score -= 0.5;
        }

        // 3. Mana curve & creature balance (light touch after a few picks)
        if (pool.pickCount >= 4) {
            const cmc = card.cmc ?? 0;
            if (cmc >= 2 && cmc <= 4) {
                score += 0.25;
            } else if (cmc >= 5 && pool.highCmc >= 4) {
                score -= 0.55;
            } else if (cmc <= 1 && !card.isCreature) {
                score -= 0.2;
            }

            const creatureRatio = pool.spells > 0 ? pool.creatures / pool.spells : 0.5;
            if (card.isCreature && creatureRatio < 0.5) {
                score += 0.35;
            }
        }
    }

    return score + jitter;
}

export function createBotPicker(cards, { random = Math.random, jitterScale = 0.45 } = {}) {
    if (!Array.isArray(cards) || cards.length === 0) return null;

    return function pickCardIndex(pack, seat) {
        const pool = summarizePool(seat.picks || [], cards);
        let bestIndex = 0;
        let bestScore = -Infinity;

        for (let i = 0; i < pack.cards.length; i++) {
            const card = cards[pack.cards[i].cardId - 1];
            const jitter = jitterScale > 0 ? (random() - 0.5) * jitterScale : 0;
            const score = scoreCardForBot(card, pool, { jitter });
            if (score > bestScore) {
                bestScore = score;
                bestIndex = i;
            }
        }

        return bestIndex;
    };
}
