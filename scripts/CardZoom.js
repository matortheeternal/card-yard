const ZOOM_DEFAULT = 360;
const ZOOM_MIN = 200;
const ZOOM_MAX = 700;
const ZOOM_STEP = 40;
const HINT_DELAY = 3000;

const CARD_SELECTOR = 'ca-card';

function createOverlay() {
    const overlay = document.createElement('div');
    overlay.className = 'card-zoom-overlay';
    overlay.setAttribute('aria-hidden', 'true');
    overlay.innerHTML = '<img class="card-zoom-image" alt="" />';
    document.body.append(overlay);
    return overlay;
}

function createHint() {
    const hint = document.createElement('div');
    hint.className = 'zoom-hint';
    hint.innerHTML = '<kbd>Shift</kbd> + hover to zoom &nbsp;·&nbsp; scroll to resize';
    document.body.append(hint);
    return hint;
}

export class CardZoom {
    constructor() {
        this.overlay = createOverlay();
        this.zoomImg = this.overlay.querySelector('.card-zoom-image');
        this.hint = createHint();

        this.zoomSize = ZOOM_DEFAULT;
        this.shiftDown = false;
        this.activeCard = null;
        this.hoveredCard = null;
        this.currentLoadUrl = null;
        this.lastMouseX = 0;
        this.lastMouseY = 0;

        this.bindEvents();
    }

    bindEvents() {
        document.addEventListener('keydown', e => {
            if (e.key !== 'Shift') return;
            this.shiftDown = true;
            this.showHint();

            if (this.hoveredCard) {
                this.activeCard = this.hoveredCard;
                this.showZoom(this.hoveredCard, { clientX: this.lastMouseX, clientY: this.lastMouseY });
            }
        });

        document.addEventListener('keyup', e => {
            if (e.key !== 'Shift') return;
            this.shiftDown = false;
            this.hideZoom();
        });

        document.addEventListener('mousemove', e => {
            if (!e.target) return;
            this.lastMouseX = e.clientX;
            this.lastMouseY = e.clientY;

            const card = e.target.closest(CARD_SELECTOR);
            this.hoveredCard = card;

            if (!this.shiftDown) return;
            if (!card) { this.hideZoom(); return; }
            this.activeCard = card;
            this.showZoom(card, e);
        });

        document.addEventListener('wheel', e => {
            if (!this.shiftDown || !this.overlay.classList.contains('visible')) return;
            e.preventDefault();
            this.zoomSize = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN,
                this.zoomSize + (e.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP)
            ));
            this.overlay.style.setProperty('--zoom-size', `${this.zoomSize}px`);
            if (this.activeCard) this.positionOverlay(e);
        }, { passive: false });

        window.addEventListener('blur', () => this.hideZoom());
    }

    showHint() {
        if (!this.hint) return;
        this.hint.classList.remove('hidden');
        setTimeout(() => this.hint.classList.add('hidden'), HINT_DELAY);
    }

    positionOverlay(e) {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const baseX = e.clientX - (this.zoomSize / 2);
        const baseY = e.clientY - (this.zoomSize / 2);

        const x = Math.round(Math.max(0, Math.min(baseX, vw - this.overlay.offsetWidth)));
        const y = Math.round(Math.max(0, Math.min(baseY, vh - this.overlay.offsetHeight)));

        this.overlay.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    }

    changeZoomImage(img, fullSrc) {
        const thumbSrc = img.getAttribute('src');
        this.zoomImg.src = thumbSrc;
        this.zoomImg.alt = img.alt;
        this.zoomImg.classList.add('loading');

        if (fullSrc && fullSrc !== thumbSrc) {
            this.currentLoadUrl = fullSrc;
            const loader = new Image();
            loader.onload = () => {
                if (this.currentLoadUrl === fullSrc) {
                    this.zoomImg.src = fullSrc;
                    this.zoomImg.classList.remove('loading');
                }
            };
            loader.src = fullSrc;
        } else {
            this.zoomImg.classList.remove('loading');
        }
    }

    showZoom(card, e) {
        const img = card.imageElement;
        if (!img) return;

        const fullSrc = card.image;
        const currentSrc = this.zoomImg.getAttribute('src');
        if (currentSrc !== fullSrc)
            this.changeZoomImage(img, fullSrc);

        this.overlay.style.setProperty('--zoom-size', `${this.zoomSize}px`);
        this.overlay.classList.add('visible');
        this.positionOverlay(e);
    }

    hideZoom() {
        this.overlay.classList.remove('visible');
        this.activeCard = null;
        this.currentLoadUrl = null;
    }
}
