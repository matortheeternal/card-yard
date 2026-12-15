import { renderSymbolHtml } from '../cardHelpers.js';

export class DbAnalytics extends HTMLElement {
    render(stats, visible) {
        const panel = this.querySelector('#db-analytics');
        if (!panel) return;
        panel.hidden = !visible;
        if (!visible || !stats) return;

        const curveChart = this.querySelector('#db-curve-chart');
        const summary = this.querySelector('#db-analytics-summary');

        const maxBucket = Math.max(1, ...stats.curve.map(b => b.total));
        curveChart.replaceChildren(
            ...stats.curve.map(bucket => {
                const col = document.createElement('div');
                col.className = 'db-curve-col';
                const creaturePct = (bucket.creatures / maxBucket) * 100;
                const nonCreaturePct = (bucket.nonCreatures / maxBucket) * 100;

                col.innerHTML = `
                    <span class="db-curve-count">${bucket.total || ''}</span>
                    <div class="db-curve-bar-wrap" title="${bucket.creatures} creatures, ${bucket.nonCreatures} non-creatures">
                        <div class="db-curve-seg-noncreature" style="height:${nonCreaturePct}%"></div>
                        <div class="db-curve-seg-creature" style="height:${creaturePct}%"></div>
                    </div>
                    <span class="db-curve-label">${bucket.label}</span>
                `;
                return col;
            })
        );

        const pipsHtml = ['W', 'U', 'B', 'R', 'G']
            .filter(c => stats.pips[c] > 0)
            .map(c => `<span>${renderSymbolHtml(c)} ${Math.round(stats.pips[c] * 10) / 10}</span>`)
            .join('');

        summary.innerHTML = `
            <div class="db-analytics-row">
                <span class="db-stat-pill">${stats.spellCount} Spells</span>
                <span class="db-stat-pill">${stats.creatureCount} Creatures</span>
                <span class="db-stat-pill">${stats.nonCreatureSpellCount} Non-Creatures</span>
                <span class="db-stat-pill">${stats.landCount} Lands</span>
                <span class="db-stat-pill">Avg MV: ${stats.avgCmc.toFixed(2)}</span>
            </div>
            <div class="db-analytics-row">
                <span style="color:var(--color-text-muted);font-size:0.68rem;">Color Pips:</span>
                ${pipsHtml || '<span style="color:var(--color-text-muted);font-size:0.68rem;">None</span>'}
            </div>
            <div class="db-analytics-legend">
                <span><span class="db-legend-dot" style="background:var(--color-accent)"></span>Creatures</span>
                <span><span class="db-legend-dot" style="background:#6da8d6"></span>Non-Creatures</span>
            </div>
        `;
    }
}

if (!customElements.get('db-analytics')) customElements.define('db-analytics', DbAnalytics);
