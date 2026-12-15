import { CardTile } from '../components/CardTile.js';

export function createDraftTile(setData, card, { clickable = false, uid = null, onSelect, onConfirm } = {}) {
    const tile = CardTile.create({
        href: clickable ? '' : `sets/${setData.code}/cards/${card.slug}`,
        image: `${setData.imageExportPath}${card.image}`,
        name: card.name
    });

    if (clickable && uid) {
        tile.dataset.uid = uid;
        tile.addEventListener('click', () => onSelect?.(uid));
        tile.addEventListener('dblclick', () => {
            onSelect?.(uid);
            onConfirm?.();
        });
    } else {
        tile.addEventListener('click', event => {
            const link = event.target.closest('a');
            if (link) link.target = '_blank';
        });
    }

    return tile;
}

export function renderSavedDraftsList(el, saved, { getSetDisplayName, onResumeHost, onRejoinGuest, onDismiss }) {
    if (saved.length === 0) {
        el.resumePanel.hidden = true;
        el.resumeList.replaceChildren();
        return;
    }

    el.resumePanel.hidden = false;
    el.resumeList.replaceChildren(
        ...saved.map(record => {
            const li = document.createElement('li');
            li.className = 'draft-resume-item';

            const meta = document.createElement('div');
            meta.className = 'draft-resume-meta';

            const codeBadge = document.createElement('span');
            codeBadge.className = 'set-header-code';
            codeBadge.textContent = record.roomCode;

            const roleBadge = document.createElement('span');
            roleBadge.className = record.role === 'host'
                ? 'draft-pill draft-pill-accent'
                : 'draft-pill';
            roleBadge.textContent = record.role === 'host' ? 'Host' : 'Player';

            const details = document.createElement('span');
            const setLabel = getSetDisplayName(record.setCode) || record.setCode || 'Draft';
            const phaseInfo = record.role === 'host' && record.snapshot
                ? record.snapshot.phase === 'drafting'
                    ? `Pack ${record.snapshot.round} / ${record.snapshot.packCount}`
                    : 'Lobby'
                : `as ${record.playerName || 'Player'}`;
            details.textContent = `${setLabel} · ${phaseInfo}`;
            meta.append(codeBadge, roleBadge, details);

            const actions = document.createElement('div');
            actions.className = 'draft-resume-actions';

            const resumeBtn = document.createElement('button');
            resumeBtn.type = 'button';
            resumeBtn.className = 'draft-btn draft-btn-primary';
            resumeBtn.textContent = record.role === 'host' ? 'Resume Hosting' : 'Rejoin';
            resumeBtn.addEventListener('click', () => {
                if (record.role === 'host') onResumeHost(record);
                else onRejoinGuest(record);
            });

            const dismissBtn = document.createElement('button');
            dismissBtn.type = 'button';
            dismissBtn.className = 'draft-seat-remove';
            dismissBtn.textContent = '×';
            dismissBtn.title = 'Dismiss saved draft';
            dismissBtn.addEventListener('click', () => onDismiss(record));

            actions.append(resumeBtn, dismissBtn);
            li.append(meta, actions);
            return li;
        })
    );
}

export function renderLobbyView(el, state, { isHost, onRemoveBot }) {
    el.viewSetup.hidden = true;
    el.viewInvite.hidden = true;
    el.viewLobby.hidden = false;
    el.viewDraft.hidden = true;

    const humanCount = state.seats.filter(s => !s.isBot).length;
    el.lobbySettingsSummary.textContent =
        `Set: ${state.setCode} · ${state.seats.length} seat(s) (${humanCount} player${humanCount === 1 ? '' : 's'}, ${state.botCount} bot${state.botCount === 1 ? '' : 's'})`;

    el.startDraftBtn.hidden = !isHost;
    el.lobbyBotControls.hidden = !isHost;
    if (isHost) {
        el.lobbyAutofillSelect.value = state.autofillSeats === null
            ? 'custom'
            : String(state.autofillSeats);
    }

    el.lobbySeatList.replaceChildren(
        ...state.seats.map(seat => {
            const li = document.createElement('li');
            li.className = `draft-seat-item${seat.id === state.selfSeatId ? ' is-self' : ''}`;

            const nameSpan = document.createElement('span');
            nameSpan.textContent = seat.name;

            const tags = document.createElement('span');
            tags.className = 'draft-seat-tags';
            if (seat.isHost) {
                const tag = document.createElement('span');
                tag.className = 'draft-pill draft-pill-accent';
                tag.textContent = 'Host';
                tags.append(tag);
            }
            if (seat.isBot) {
                const tag = document.createElement('span');
                tag.className = 'draft-pill';
                tag.textContent = 'Bot';
                tags.append(tag);
                if (isHost) {
                    const removeBtn = document.createElement('button');
                    removeBtn.type = 'button';
                    removeBtn.className = 'draft-seat-remove';
                    removeBtn.textContent = '×';
                    removeBtn.title = `Remove ${seat.name}`;
                    removeBtn.addEventListener('click', () => onRemoveBot(seat.id));
                    tags.append(removeBtn);
                }
            }
            if (seat.id === state.selfSeatId) {
                const tag = document.createElement('span');
                tag.className = 'draft-pill';
                tag.textContent = 'You';
                tags.append(tag);
            }

            li.append(nameSpan, tags);
            return li;
        })
    );

    el.lobbyHint.textContent = isHost
        ? 'Share the invite link to let others join, adjust bot seats above, or click Start Draft.'
        : 'Waiting for the host to start the draft…';
}

export function renderActiveDraftView(el, state, { setData, selectedCardUid, onSelect, onConfirm }) {
    el.viewSetup.hidden = true;
    el.viewInvite.hidden = true;
    el.viewLobby.hidden = true;
    el.viewDraft.hidden = false;

    const isComplete = state.phase === 'complete';

    el.roundPill.textContent = isComplete
        ? 'Draft Complete'
        : `Pack ${state.round} / ${state.packCount}`;
    el.directionPill.textContent = isComplete
        ? `${state.picks.length} cards drafted`
        : state.direction === 'left'
            ? 'Passing Left ←'
            : 'Passing Right →';
    el.queuePill.textContent = isComplete
        ? 'Ready to export'
        : state.queuedPackCount === 0
            ? 'Waiting for pack'
            : `${state.queuedPackCount} pack${state.queuedPackCount === 1 ? '' : 's'} in queue`;

    el.seatStrip.replaceChildren(
        ...state.seats.map(seat => {
            const chip = document.createElement('span');
            chip.className = 'draft-seat-chip';
            if (seat.id === state.selfSeatId) chip.classList.add('is-self');
            if (!seat.connected) chip.classList.add('is-offline');

            const label = document.createElement('span');
            label.textContent = seat.name;
            chip.append(label);

            if (!isComplete && seat.queuedPacks > 0) {
                const badge = document.createElement('span');
                badge.className = 'draft-seat-queue';
                badge.textContent = String(seat.queuedPacks);
                badge.title = `${seat.queuedPacks} pack(s) waiting`;
                chip.append(badge);
            }
            return chip;
        })
    );

    let nextSelectedUid = selectedCardUid;

    if (isComplete) {
        el.packStage.hidden = true;
    } else {
        el.packStage.hidden = false;
        const pack = state.currentPack;

        if (!pack || pack.cards.length === 0) {
            nextSelectedUid = null;
            el.confirmPickBtn.disabled = true;
            el.packWaiting.hidden = false;
            el.packGrid.replaceChildren();
            el.packStageTitle.textContent = 'Current Pack';
        } else {
            el.packWaiting.hidden = true;
            el.packStageTitle.textContent = `Current Pack (${pack.cards.length} remaining)`;
            if (!pack.cards.some(c => c.uid === nextSelectedUid)) {
                nextSelectedUid = null;
            }
            el.confirmPickBtn.disabled = !nextSelectedUid;

            if (setData) {
                el.packGrid.replaceChildren(
                    ...pack.cards.map(({ uid, cardId }) => {
                        const card = setData.cards?.[cardId - 1];
                        if (!card) return document.createTextNode('');
                        const tile = createDraftTile(setData, card, { clickable: true, uid, onSelect, onConfirm });
                        if (uid === nextSelectedUid) tile.classList.add('is-selected');
                        return tile;
                    })
                );
            }
        }
    }

    el.poolCount.textContent = String(state.picks.length);
    const hasPicks = state.picks.length > 0;
    el.buildDeckBtn.disabled = !hasPicks;
    el.copyDeckBtn.disabled = !hasPicks;
    el.downloadCodBtn.disabled = !hasPicks;

    if (setData) {
        el.poolGrid.replaceChildren(
            ...state.picks.map(cardId => {
                const card = setData.cards?.[cardId - 1];
                return card ? createDraftTile(setData, card) : document.createTextNode('');
            })
        );
    }

    return nextSelectedUid;
}
