import { CardZoom } from '../CardZoom.js';
import { DEFAULT_THUMBNAIL_WIDTH, getDisplayImageUrl } from './thumbnails.js';

/*
 * <ca-card href="..." image="..." name="..."></ca-card>
 *
 * A light-DOM card tile. It renders a link wrapping the card image, shows a
 * skeleton placeholder until the image has loaded and decoded, then reveals
 * it with a fade/zoom-in. Falls back to the card name if the image fails.
 *
 * Attributes:
 *   href   - link target for the tile
 *   image  - full-size image URL (also used by shift-hover zoom)
 *   name   - card name, used for alt text and the error fallback
 *
 * The tile may be server-rendered with its link and image already inside
 * (so it works without JavaScript); the element then adopts that markup
 * instead of rendering its own. See templates/cardTile.eta.
 *
 * Thumbnails are read from <meta name="card-thumbnail-width"> (see the
 * cardTileHead template partial). Any other attributes (e.g. data-* used for
 * sorting) are left untouched.
 *
 * The `state` attribute reflects loading progress for styling:
 *   loading | revealing | loaded | error
 */

const TAG_NAME = 'ca-card';
const SHOWN_STATES = ['revealing', 'loaded'];

let thumbnailWidth;
let zoom = null;

function getThumbnailWidth() {
    if (thumbnailWidth === undefined) {
        const meta = document.querySelector('meta[name="card-thumbnail-width"]');
        thumbnailWidth = meta
            ? parseInt(meta.content, 10) || DEFAULT_THUMBNAIL_WIDTH
            : null;
    }
    return thumbnailWidth;
}

export class CardTile extends HTMLElement {
    static observedAttributes = ['href', 'image', 'name'];

    static create({ href, image, name, data = {} }) {
        const tile = document.createElement(TAG_NAME);
        tile.setAttribute('href', href);
        tile.setAttribute('image', image);
        tile.setAttribute('name', name);
        Object.assign(tile.dataset, data);
        return tile;
    }

    get href() { return this.getAttribute('href') || ''; }
    get image() { return this.getAttribute('image') || ''; }
    get cardName() { return this.getAttribute('name') || ''; }

    get displayImage() {
        return getDisplayImageUrl(this.image, getThumbnailWidth());
    }

    get imageElement() {
        return this.querySelector('img');
    }

    connectedCallback() {
        zoom ??= new CardZoom();
        // Elements moved within the DOM keep their state. New elements adopt
        // any markup they already contain (server-rendered, or copied via
        // outerHTML), and otherwise render from their attributes.
        if (this.rendered) return;
        const img = this.imageElement;
        if (img) this.adopt(img);
        else this.render();
    }

    attributeChangedCallback(_name, oldValue, newValue) {
        if (this.rendered && oldValue !== newValue) this.render();
    }

    render() {
        this.rendered = true;

        const link = document.createElement('a');
        link.className = 'card-tile-link';
        link.href = this.href;

        const img = document.createElement('img');
        img.className = 'card-tile-image';
        img.alt = this.cardName;
        img.loading = 'lazy';

        link.append(img);
        this.replaceChildren(link);

        this.watchImage(img);
        img.src = this.displayImage;

        // Already in the memory cache: show it immediately without the
        // skeleton or reveal animation.
        if (img.complete && img.naturalWidth > 0)
            this.setAttribute('state', 'loaded');
    }

    adopt(img) {
        this.rendered = true;

        if (!img.complete) {
            this.watchImage(img);
        } else if (img.naturalWidth === 0) {
            this.setAttribute('state', 'error');
        } else {
            // Don't replay the reveal for a copy of a tile already on screen.
            const wasShown = SHOWN_STATES.includes(this.getAttribute('state'));
            this.setAttribute('state', wasShown ? 'loaded' : 'revealing');
        }
    }

    watchImage(img) {
        this.setAttribute('state', 'loading');

        img.addEventListener('load', () => {
            img.decode().catch(() => {}).then(() => {
                if (this.imageElement !== img) return;
                if (this.getAttribute('state') === 'loading')
                    this.setAttribute('state', 'revealing');
            });
        }, { once: true });

        img.addEventListener('error', () => {
            if (this.imageElement === img)
                this.setAttribute('state', 'error');
        }, { once: true });
    }
}

if (!customElements.get(TAG_NAME))
    customElements.define(TAG_NAME, CardTile);
