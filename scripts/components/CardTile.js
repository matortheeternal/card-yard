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
 * Server-rendered tiles carry a <noscript> link and image so they work
 * without JavaScript; the element replaces it when it renders. See
 * templates/cardTile.eta.
 *
 * Thumbnails are read from <meta name="card-thumbnail-width"> (see the
 * cardTileHead template partial). Any other attributes (e.g. data-* used for
 * sorting) are left untouched.
 *
 * The `state` attribute reflects loading progress for styling:
 *   loading | revealing | loaded | error
 */

const TAG_NAME = 'ca-card';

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

    static create({ href = '', image, name, data = {} }) {
        const tile = document.createElement(TAG_NAME);
        if (href) tile.setAttribute('href', href);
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
        // Elements moved within the DOM keep their content; new ones (including
        // ones recreated from outerHTML) render fresh from their attributes.
        if (!this.rendered) this.render();
    }

    attributeChangedCallback(_name, oldValue, newValue) {
        if (this.rendered && oldValue !== newValue) this.render();
    }

    render() {
        this.rendered = true;

        const img = document.createElement('img');
        img.className = 'card-tile-image';
        img.alt = this.cardName;
        img.loading = 'lazy';

        if (this.href) {
            const link = document.createElement('a');
            link.className = 'card-tile-link';
            link.href = this.href;
            link.append(img);
            this.replaceChildren(link);
        } else {
            this.replaceChildren(img);
        }

        this.watchImage(img);
        img.src = this.displayImage;

        // Already in the memory cache (e.g. after re-sorting): show it
        // immediately without replaying the skeleton or reveal animation.
        if (img.complete && img.naturalWidth > 0)
            this.setAttribute('state', 'loaded');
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
