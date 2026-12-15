import path from 'path';
import {
    ensureDir,
    renderTemplate,
    writeFile
} from './helpers.js';
import { renderFlavorText, renderOracleText } from './renderCardText.js';
import { transformCardData } from './transformCardData.js';
import { generateSearchIndex, generateSetManifest, generateSimulatorData } from './generateData.js';
import { renderMarkdownTemplate } from './renderMarkdown.js';
import {
    DEFAULT_THUMBNAIL_WIDTH,
    getDisplayImageUrl
} from '../scripts/components/thumbnails.js';

function getCardImageUrlResolver(siteConfig) {
    const thumbnailWidth = siteConfig.thumbnails?.enabled
        ? siteConfig.thumbnails.width || DEFAULT_THUMBNAIL_WIDTH
        : null;
    return fullImageUrl => getDisplayImageUrl(fullImageUrl, thumbnailWidth);
}

function buildSetCardPages(siteConfig, set) {
    const cardsPath = path.join(PATHS.dist, 'sets', set.setCode, 'cards');
    const html = renderTemplate('cards', {
        site: siteConfig,
        set,
        cardImageUrl: getCardImageUrlResolver(siteConfig)
    });
    writeFile(path.join(cardsPath, 'index.html'), html);

    for (const card of set.cards ?? []) {
        const html = renderTemplate('card', {
            site: siteConfig,
            set,
            card,
            renderOracleText,
            renderFlavorText
        });
        writeFile(path.join(cardsPath, card.slug, 'index.html'), html);
    }
}

async function buildSetSupplementalPages(siteConfig, set) {
    const setPath = path.join(PATHS.dist, 'sets', set.setCode);
    for (const page of set.pages || []) {
        const html = await renderMarkdownTemplate(page, {
            site: siteConfig,
            set
        });
        writeFile(path.join(setPath, page.name, 'index.html'), html);
    }
}

function buildSetRedirectPage(siteConfig, set) {
    const html = renderTemplate('set', {
        site: siteConfig,
        set,
    });
    writeFile(path.join(PATHS.dist, 'sets', set.setCode, 'index.html'), html);
}

async function buildSetPages(siteConfig, sets) {
    for (const set of sets) {
        console.log(`  Rendering set page: ${set.setCode}`);
        await buildSetSupplementalPages(siteConfig, set);
        await buildSetRedirectPage(siteConfig, set);
        buildSetCardPages(siteConfig, set);
    }
}

function buildSearchPage(siteConfig, sets) {
    console.log('  Rendering search.html');
    const html = renderTemplate('search', {
        site: siteConfig,
        sets: sets.map(s => ({
            code: s.setCode,
            name: s.title
        }))
    });
    writeFile(path.join(PATHS.dist, 'search', 'index.html'), html);
}

function buildDeckbuilderPage(siteConfig, sets) {
    console.log('  Rendering deckbuilder.html');
    const html = renderTemplate('deckbuilder', {
        site: siteConfig,
        sets: sets.map(s => ({
            code: s.setCode,
            name: s.title
        }))
    });
    ensureDir(path.join(PATHS.dist, 'deckbuilder'));
    writeFile(path.join(PATHS.dist, 'deckbuilder', 'index.html'), html);
}

function buildSetsIndexPage(siteConfig, sets) {
    console.log(`  Rendering sets index page`);
    const html = renderTemplate('sets', {
        site: siteConfig,
        sets,
    });
    writeFile(path.join(PATHS.dist, 'sets', 'index.html'), html);
}

function buildIndex(siteConfig, sets) {
    console.log('  Rendering index.html');
    const html = renderTemplate('index', {
        site: siteConfig,
        sets: sets.map(s => ({
            code: s.setCode,
            name: s.title,
            symbol: s.symbol,
        })),
    });
    writeFile(path.join(PATHS.dist, 'index.html'), html);
}

function buildSimulatorPage(siteConfig, sets) {
    console.log('  Rendering simulator.html');
    const html = renderTemplate('simulator', {
        site: siteConfig,
        sets: sets.map(s => ({
            code: s.setCode,
            name: s.title,
        })),
    });
    ensureDir(path.join(PATHS.dist, 'simulator'));
    writeFile(path.join(PATHS.dist, 'simulator', 'index.html'), html);
}

function buildDraftPage(siteConfig, sets) {
    console.log('  Rendering draft.html');
    const html = renderTemplate('draft', {
        site: siteConfig,
        sets: sets.map(s => ({
            code: s.setCode,
            name: s.title,
        })),
    });
    ensureDir(path.join(PATHS.dist, 'draft'));
    writeFile(path.join(PATHS.dist, 'draft', 'index.html'), html);
}

function buildRandomPage(siteConfig) {
    console.log('  Rendering random.html');
    const html = renderTemplate('random', {
        site: siteConfig,
    });
    ensureDir(path.join(PATHS.dist, 'random'));
    writeFile(path.join(PATHS.dist, 'random', 'index.html'), html);
}

export async function buildPages(config, sets) {
    ensureDir(PATHS.dist);
    transformCardData(sets);
    generateSearchIndex(sets);
    generateSetManifest(sets);
    generateSimulatorData(sets);
    buildIndex(config, sets);
    buildSetsIndexPage(config, sets);
    await buildSetPages(config, sets);
    buildSearchPage(config, sets);
    buildDeckbuilderPage(config, sets);
    buildSimulatorPage(config, sets);
    buildDraftPage(config, sets);
    buildRandomPage(config);
}
