import path from 'path';
import { writeFile } from './helpers.js';
import { resolvePackSlots } from './resolvePacks.js';

function buildSearchIndex(sets) {
    const cards = [];
    for (const set of sets) {
        for (const card of set.cards ?? []) {
            card.setCode = set.setCode;
            card.imageExportPath = set.imageExportPath;
            cards.push(card);
        }
    }
    return cards;
}

export function generateSearchIndex(siteConfig, sets) {
    writeFile(
        path.join(PATHS.dist, 'search-index.json'),
        JSON.stringify({
            thumbnails: siteConfig.thumbnails,
            cards: buildSearchIndex(sets)
        })
    );
}

export function generateSetManifest(sets) {
    const setData = sets.map(s => ({
        title: s.title,
        code: s.code,
        pack: s.pack,
    }));
    writeFile(
        path.join(PATHS.dist, 'sets.json'),
        JSON.stringify(setData)
    );
}

function getFrontImagePath(card) {
    const front = card.imageExports?.front;
    if (!front) return null;
    if (typeof front === 'string') return front;
    if (!front.filePath) return null;
    return front.hash ? `${front.filePath}?h=${front.hash}` : front.filePath;
}

function resolveSimulatorPack(set) {
    try {
        const packSlots = resolvePackSlots(set);
        if (!packSlots)
            console.warn(`  Warning: ${set.setCode} has no pack configuration; simulator disabled for it`);
        return packSlots;
    } catch (error) {
        console.warn(`  Warning: ${set.setCode} pack configuration is invalid: ${error.message}`);
        return null;
    }
}

export function generateSimulatorData(sets) {
    const setData = sets.map(s => ({
        code: s.setCode,
        imageExportPath: s.imageExportPath,
        // packSlots card ids are 1-based positions in this list
        cards: (s.cards ?? []).map(c => ({
            name: c.front?.name,
            image: getFrontImagePath(c),
            slug: c.slug
        })),
        packSlots: resolveSimulatorPack(s)
    }));
    writeFile(
        path.join(PATHS.dist, 'simulator-data.json'),
        JSON.stringify(setData)
    );
}
