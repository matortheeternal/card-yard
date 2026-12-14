import fs from 'fs';
import path from 'path';
import matter from 'gray-matter';

const TRAILING_SLASHES = /\/+$/;
const TRAILING_IMAGES_SEGMENT = /\/images\/?$/;
const GITHUB_SHORTHAND = /^[^/\s]+\/[^/\s]+$/;

function parseMarkdownPage(name, source) {
    const { data, content } = matter(source);
    return { name, content, ...data };
}

function loadLocalMarkdownPages(folderPath) {
    const pages = [];
    const files = fs.readdirSync(folderPath);
    for (const file of files) {
        if (!file.endsWith('.md')) continue;
        const name = path.parse(file).name;
        const source = fs.readFileSync(path.join(folderPath, file), 'utf-8');
        pages.push(parseMarkdownPage(name, source));
    }
    return pages;
}

function resolveImageExportPath(data, fallbackBaseUrl = '') {
    if (data.imageBaseUrl) {
        const root = data.imageBaseUrl
            .replace(TRAILING_SLASHES, '')
            .replace(TRAILING_IMAGES_SEGMENT, '');
        return `${root}/`;
    }
    const base = (data.baseUrl || fallbackBaseUrl || '').replace(TRAILING_SLASHES, '');
    if (!base) return '';
    if (base.endsWith('/dist')) return `${base}/`;
    return `${base}/dist/`;
}

function finalizeSet(data, pages, fallbackBaseUrl = '') {
    data.pages = pages;
    data.imageExportPath = resolveImageExportPath(data, fallbackBaseUrl);
    return data;
}

async function fetchTextIfExists(url) {
    const response = await fetch(url, {
        headers: { 'User-Agent': 'card-yard-builder' }
    });
    if (!response.ok) return null;
    return response.text();
}

async function fetchJson(url) {
    const response = await fetch(url, {
        headers: { 'User-Agent': 'card-yard-builder' }
    });
    if (!response.ok)
        throw new Error(`HTTP ${response.status} fetching ${url}`);
    return response.json();
}

async function fetchRemotePages(pageEntries) {
    const pages = [];
    for (const entry of pageEntries || []) {
        if (!entry?.name || !entry?.url) continue;
        const source = await fetchTextIfExists(entry.url);
        if (!source) continue;
        pages.push(parseMarkdownPage(entry.name, source));
    }
    return pages;
}

const DEFAULT_PAGE_NAMES = ['design', 'lore', 'archetypes'];

class LocalSetSource {
    static matches(entry) {
        return typeof entry === 'object' && entry?.type === 'local' && Boolean(entry.path);
    }

    constructor(entry) {
        this.folderPath = entry.path;
    }

    async load() {
        const setJsonPath = path.join(this.folderPath, 'set.json');
        if (!fs.existsSync(setJsonPath)) return null;
        console.log(`  Loading local set from ${this.folderPath}`);
        const data = JSON.parse(fs.readFileSync(setJsonPath, 'utf-8'));
        return finalizeSet(data, loadLocalMarkdownPages(this.folderPath));
    }
}

class UrlSetSource {
    static matches(entry) {
        return typeof entry === 'object' && entry?.type === 'url' && Boolean(entry.manifestUrl);
    }

    constructor(entry) {
        this.manifestUrl = entry.manifestUrl;
        this.pages = entry.pages || [];
    }

    async load() {
        console.log(`  Fetching remote set from ${this.manifestUrl}`);
        const data = await fetchJson(this.manifestUrl);
        const pages = await fetchRemotePages(this.pages);
        const fallbackBase = this.manifestUrl.replace(/\/web\/set\.json$|\/set\.json$/, '');
        return finalizeSet(data, pages, fallbackBase);
    }
}

class GitHubSetSource {
    static matches(entry) {
        if (typeof entry === 'string') return GITHUB_SHORTHAND.test(entry);
        return typeof entry === 'object' && entry?.type === 'github' && Boolean(entry.repo);
    }

    constructor(entry) {
        const isString = typeof entry === 'string';
        this.repo = isString ? entry : entry.repo;
        this.branches = isString || !entry.branch ? ['main', 'master'] : [entry.branch];
        this.manifestPath = isString ? 'dist/web/set.json' : (entry.path || 'dist/web/set.json');
        this.pagesDir = isString ? '' : (entry.pagesDir || '');
    }

    rawUrl(branch, filePath) {
        const cleanPath = filePath.replace(/^\/+/, '');
        return `https://raw.githubusercontent.com/${this.repo}/refs/heads/${branch}/${cleanPath}`;
    }

    async fetchManifest() {
        let lastError = null;
        for (const branch of this.branches) {
            try {
                const data = await fetchJson(this.rawUrl(branch, this.manifestPath));
                return { branch, data };
            } catch (error) {
                lastError = error;
            }
        }
        throw lastError;
    }

    async load() {
        console.log(`  Fetching GitHub set ${this.repo}`);
        const { branch, data } = await this.fetchManifest();
        const pageEntries = DEFAULT_PAGE_NAMES.map(name => ({
            name,
            url: this.rawUrl(branch, this.pagesDir ? `${this.pagesDir}/${name}.md` : `${name}.md`)
        }));
        const pages = await fetchRemotePages(pageEntries);
        const fallbackBase = `https://raw.githubusercontent.com/${this.repo}/refs/heads/${branch}`;
        return finalizeSet(data, pages, fallbackBase);
    }
}

const SET_SOURCES = [LocalSetSource, UrlSetSource, GitHubSetSource];

function createSetSource(entry) {
    const SourceClass = SET_SOURCES.find(Candidate => Candidate.matches(entry));
    return SourceClass ? new SourceClass(entry) : null;
}

function discoverLocalSets(setsDir) {
    if (!fs.existsSync(setsDir)) return [];
    const results = [];
    const folders = fs.readdirSync(setsDir).filter(file => {
        return fs.statSync(path.join(setsDir, file)).isDirectory();
    });
    for (const folder of folders) {
        const folderPath = path.join(setsDir, folder);
        const setJsonPath = path.join(folderPath, 'set.json');
        if (!fs.existsSync(setJsonPath)) continue;
        console.log(`  Loading set from ${folderPath}`);
        const data = JSON.parse(fs.readFileSync(setJsonPath, 'utf-8'));
        results.push(finalizeSet(data, loadLocalMarkdownPages(folderPath)));
    }
    return results;
}

export async function fetchSets(config = {}) {
    const results = discoverLocalSets('sets');
    const loadedCodes = new Set(results.map(set => set.setCode).filter(Boolean));
    const configuredSets = Array.isArray(config?.sets) ? config.sets : [];

    for (const entry of configuredSets) {
        const source = createSetSource(entry);
        if (!source) continue;
        try {
            const set = await source.load();
            if (!set || loadedCodes.has(set.setCode)) continue;
            loadedCodes.add(set.setCode);
            results.push(set);
        } catch (error) {
            console.warn(`  Warning: skipping set source (${JSON.stringify(entry)}): ${error.message}`);
        }
    }

    return results;
}
