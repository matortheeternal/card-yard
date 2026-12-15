let activeDragPayload = null;

export function attachDragHandlers(node, zone, entry, isReadOnly) {
    if (isReadOnly) return;
    node.draggable = true;
    node.addEventListener('dragstart', e => {
        activeDragPayload = { fromZone: zone, setCode: entry.setCode, slug: entry.slug };
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', `${zone}|${entry.setCode}|${entry.slug}`);
    });
    node.addEventListener('dragend', () => {
        activeDragPayload = null;
    });
}

export function wireDropZone(zoneEl, targetZone, { isReadOnly, onDropCard }) {
    if (!zoneEl) return;
    zoneEl.addEventListener('dragover', e => {
        if (!activeDragPayload || isReadOnly() || activeDragPayload.fromZone === targetZone) return;
        e.preventDefault();
        zoneEl.classList.add('is-drag-over');
    });
    zoneEl.addEventListener('dragleave', () => {
        zoneEl.classList.remove('is-drag-over');
    });
    zoneEl.addEventListener('drop', e => {
        zoneEl.classList.remove('is-drag-over');
        if (!activeDragPayload || isReadOnly() || activeDragPayload.fromZone === targetZone) return;
        e.preventDefault();
        onDropCard({
            fromZone: activeDragPayload.fromZone,
            toZone: targetZone,
            setCode: activeDragPayload.setCode,
            slug: activeDragPayload.slug
        });
    });
}
