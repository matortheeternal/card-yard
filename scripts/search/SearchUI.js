import { escapeHtml } from '../helpers.js';
import { CardTile } from '../components/CardTile.js';

export class SearchUI {
    constructor(callbacks) {
        this.pageSize = 60;
        this.callbacks = callbacks;

        this.grid = document.getElementById('card-grid');
        this.report = document.getElementById('search-report');

        this.pagination = {
            top: document.getElementById('pagination-top'),
            bottom: document.getElementById('pagination-bottom'),
            prevTop: document.getElementById('prev-page-top'),
            nextTop: document.getElementById('next-page-top'),
            prevBottom: document.getElementById('prev-page-bottom'),
            nextBottom: document.getElementById('next-page-bottom')
        };

        this.controls = {
            input: document.getElementById('on-page-search-input'),
            submit: document.getElementById('on-page-search-submit'),
            type: document.getElementById('search-type-select'),
            scope: document.getElementById('scope-select'),
            sort: document.getElementById('sort-order-select'),
            direction: document.getElementById('sort-direction-select'),
            message: document.getElementById('results-message'),
        };

        this.bindEvents();
    }

    bindEvents() {
        if (this.controls.input) {
            this.controls.input.onkeydown = (e) => {
                if (e.key === 'Enter') this.callbacks.onSearch();
            };
        }
        if (this.controls.submit) {
            this.controls.submit.onclick = () => this.callbacks.onSearch();
        }

        const triggerSearch = () => this.callbacks.onSearch();
        ['type', 'scope', 'sort', 'direction'].forEach(key => {
            if (this.controls[key])
                this.controls[key].onchange = triggerSearch;
        });

        const handlePrev = () => this.callbacks.onPageChange(-1);
        const handleNext = () => this.callbacks.onPageChange(1);

        if (this.pagination.prevTop) this.pagination.prevTop.onclick = handlePrev;
        if (this.pagination.nextTop) this.pagination.nextTop.onclick = handleNext;
        if (this.pagination.prevBottom) this.pagination.prevBottom.onclick = handlePrev;
        if (this.pagination.nextBottom) this.pagination.nextBottom.onclick = handleNext;
    }

    getControlValues() {
        return {
            query: this.controls.input?.value.trim() || '',
            type: this.controls.type?.value || 'draftable',
            scope: this.controls.scope?.value || 'all',
            sort: this.controls.sort?.value || 'name',
            direction: this.controls.direction?.value || 'auto'
        };
    }

    setControlValues(values) {
        if (this.controls.input) this.controls.input.value = values.query || '';
        if (this.controls.type) this.controls.type.value = values.type || 'draftable';
        if (this.controls.scope) this.controls.scope.value = values.scope || 'all';
        if (this.controls.sort) this.controls.sort.value = values.sort || 'name';
        if (this.controls.direction) this.controls.direction.value = values.direction || 'auto';
    }

    render(results, currentPage, query) {
        const total = results.length;
        const totalPages = Math.ceil(total / this.pageSize);

        this.updateMeta(total, currentPage, query);

        if (total === 0) {
            this.renderNoResults();
            return;
        }

        const start = (currentPage - 1) * this.pageSize;
        const pageResults = results.slice(start, start + this.pageSize);

        this.renderGrid(pageResults);
        this.updatePagination(currentPage, totalPages);
    }

    updateMeta(total, currentPage, query) {
        if (total === 0) {
            this.report.innerHTML = '';
            return;
        }

        const start = (currentPage - 1) * this.pageSize + 1;
        const end = Math.min(currentPage * this.pageSize, total);
        const countRange = total > this.pageSize ? `${start} – ${end} of ` : '';
        const cardsText = `${total} card${total === 1 ? '' : 's'}`;

        let html = `<strong>${countRange}${cardsText}</strong>`;
        if (query) {
            const escapedQuery = escapeHtml(query);
            html += ` <span class="query-display">found matching “${escapedQuery}”</span>`;
        }
        this.report.classList.remove('error');
        this.report.innerHTML = html;
    }

    renderNoResults() {
        this.grid.innerHTML = '';
        this.controls.message.style.display = 'block';
        this.togglePagination(false);
    }

    renderGrid(pageResults) {
        this.controls.message.style.display = 'none';
        this.grid.replaceChildren(...pageResults.map(card => this.createCard(card)));
    }

    getCardImagePath(card) {
        const front = card.imageExports.front;
        if (typeof front === 'string')
            return `${card.imageExportPath}${front}`;
        return `${card.imageExportPath}${front.filePath}?h=${front.hash}`;
    }

    createCard(card) {
        const setCode = card.setCode || 'unknown';
        return CardTile.create({
            href: `sets/${setCode}/cards/${card.slug}`,
            image: this.getCardImagePath(card),
            name: card.front.name
        });
    }

    updatePagination(currentPage, totalPages) {
        const hasPagination = totalPages > 1;
        this.togglePagination(hasPagination);

        if (hasPagination) {
            const isFirst = currentPage === 1;
            const isLast = currentPage === totalPages;

            [this.pagination.prevTop, this.pagination.prevBottom]
                .forEach(btn => btn && (btn.disabled = isFirst));
            [this.pagination.nextTop, this.pagination.nextBottom]
                .forEach(btn => btn && (btn.disabled = isLast));
        }
    }

    togglePagination(visible) {
        const display = visible ? 'flex' : 'none';
        if (this.pagination.top) this.pagination.top.style.display = display;
        if (this.pagination.bottom) this.pagination.bottom.style.display = display;
    }

    handleError(message) {
        this.grid.innerHTML = '';
        this.renderNoResults();
        this.report.classList.add('error');
        this.report.textContent = `Search error: ${message}`;
        this.togglePagination(false);
    }
}
