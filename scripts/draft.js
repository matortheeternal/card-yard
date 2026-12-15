import { CardTile } from './components/CardTile.js';
import { PackGenerator } from './simulator/collation.js';
import { buildDeckShareUrl } from './deckbuilder/deckCodec.js';
import {
    createGuestSession,
    createHostSession,
    createLocalSession,
    generateRoomCode
} from './draft/DraftSession.js';
import {
    clearGuestSeat,
    clearHostDraft,
    listSavedDrafts,
    loadActiveTabSession,
    loadGuestSeat,
    loadHostDraft
} from './draft/draftStorage.js';

const NAME_STORAGE_KEY = 'card-yard-draft-name';

let simulatorData = null;
let session = null;
let currentState = null;
let selectedCardUid = null;

const el = {};

function cacheElements() {
    el.status = document.getElementById('draft-status');
    el.error = document.getElementById('draft-error');
    el.roomHeaderControls = document.getElementById('room-header-controls');
    el.roomCodeDisplay = document.getElementById('room-code-display');
    el.copyLinkBtn = document.getElementById('copy-link-btn');
    el.leaveRoomBtn = document.getElementById('leave-room-btn');

    el.viewSetup = document.getElementById('view-setup');
    el.resumePanel = document.getElementById('draft-resume-panel');
    el.resumeList = document.getElementById('draft-resume-list');
    el.viewInvite = document.getElementById('view-invite');
    el.viewLobby = document.getElementById('view-lobby');
    el.viewDraft = document.getElementById('view-draft');

    el.inviteRoomCode = document.getElementById('invite-room-code');
    el.inviteMessage = document.getElementById('invite-message');
    el.inviteNameInput = document.getElementById('invite-name-input');
    el.inviteJoinBtn = document.getElementById('invite-join-btn');
    el.inviteResumeHostBtn = document.getElementById('invite-resume-host-btn');
    el.inviteCancelBtn = document.getElementById('invite-cancel-btn');

    el.playerNameInput = document.getElementById('player-name-input');
    el.hostSetSelect = document.getElementById('host-set-select');
    el.hostCreateBtn = document.getElementById('host-create-btn');
    el.hostBotsOnlyBtn = document.getElementById('host-bots-only-btn');

    el.joinCodeInput = document.getElementById('join-code-input');
    el.joinRoomBtn = document.getElementById('join-room-btn');

    el.lobbySettingsSummary = document.getElementById('lobby-settings-summary');
    el.lobbyBotControls = document.getElementById('lobby-bot-controls');
    el.lobbyAutofillSelect = document.getElementById('lobby-autofill-select');
    el.lobbyAddBotBtn = document.getElementById('lobby-add-bot-btn');
    el.lobbySeatList = document.getElementById('lobby-seat-list');
    el.lobbyHint = document.getElementById('lobby-hint');
    el.startDraftBtn = document.getElementById('start-draft-btn');

    el.roundPill = document.getElementById('draft-round-pill');
    el.directionPill = document.getElementById('draft-direction-pill');
    el.queuePill = document.getElementById('draft-queue-pill');
    el.seatStrip = document.getElementById('draft-seat-strip');

    el.packStage = document.getElementById('pack-stage');
    el.packStageTitle = document.getElementById('pack-stage-title');
    el.packWaiting = document.getElementById('pack-waiting');
    el.packGrid = document.getElementById('draft-pack-grid');
    el.confirmPickBtn = document.getElementById('confirm-pick-btn');

    el.poolCount = document.getElementById('pool-count');
    el.poolGrid = document.getElementById('draft-pool-grid');
    el.buildDeckBtn = document.getElementById('build-deck-btn');
    el.copyDeckBtn = document.getElementById('copy-deck-btn');
    el.downloadCodBtn = document.getElementById('download-cod-btn');
}

function setStatus(message) {
    el.status.textContent = message;
}

function showError(message) {
    if (!message) {
        el.error.hidden = true;
        el.error.textContent = '';
        return;
    }
    el.error.textContent = message;
    el.error.hidden = false;
}

function getPlayerName(input = el.playerNameInput) {
    const raw = input.value.trim();
    const name = raw || `Player-${Math.floor(100 + Math.random() * 900)}`;
    el.playerNameInput.value = name;
    el.inviteNameInput.value = name;
    localStorage.setItem(NAME_STORAGE_KEY, name);
    return name;
}

function getSetData(setCode) {
    return simulatorData?.find(s => s.code === setCode) || null;
}

function getSetDisplayName(setCode) {
    if (!setCode) return '';
    const option = Array.from(el.hostSetSelect.options).find(o => o.value === setCode);
    return option ? option.textContent.trim() : setCode;
}

function getCardById(setData, cardId) {
    return setData?.cards?.[cardId - 1] || null;
}

function getInviteUrl(roomCode, setCode = '') {
    const url = new URL(window.location.href);
    const params = new URLSearchParams();
    params.set('room', roomCode);
    if (setCode) params.set('set', setCode);
    url.hash = params.toString();
    return url.toString();
}

function parseInviteFromHash() {
    const raw = window.location.hash.replace(/^#/, '');
    if (!raw) return { roomCode: '', setCode: '' };
    const params = new URLSearchParams(raw);
    return {
        roomCode: (params.get('room') || '').trim().toUpperCase(),
        setCode: (params.get('set') || '').trim().toUpperCase()
    };
}

function showInviteView(roomCode, setCode) {
    el.viewSetup.hidden = true;
    el.viewInvite.hidden = false;
    el.viewLobby.hidden = true;
    el.viewDraft.hidden = true;

    const savedHost = loadHostDraft(roomCode);
    el.inviteResumeHostBtn.hidden = !savedHost;

    el.inviteRoomCode.textContent = `Room: ${roomCode}`;
    const setLabel = getSetDisplayName(setCode || savedHost?.setCode || '');
    el.inviteMessage.textContent = setLabel
        ? `You've been invited to join a draft of ${setLabel}. Enter your display name, then click Join Draft to participate.`
        : `You've been invited to join a draft. Enter your display name, then click Join Draft to participate.`;
}

function renderSavedDrafts() {
    const saved = listSavedDrafts();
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
                if (record.role === 'host') {
                    resumeHosting(record);
                } else {
                    joinExistingRoom({
                        roomCode: record.roomCode,
                        setCode: record.setCode,
                        clientId: record.clientId,
                        playerName: record.playerName
                    });
                }
            });

            const dismissBtn = document.createElement('button');
            dismissBtn.type = 'button';
            dismissBtn.className = 'draft-seat-remove';
            dismissBtn.textContent = '×';
            dismissBtn.title = 'Dismiss saved draft';
            dismissBtn.addEventListener('click', () => {
                if (record.role === 'host') {
                    clearHostDraft(record.roomCode);
                } else {
                    clearGuestSeat(record.roomCode);
                }
                renderSavedDrafts();
            });

            actions.append(resumeBtn, dismissBtn);
            li.append(meta, actions);
            return li;
        })
    );
}

function updateRoomHeader(roomCode, { isLocal = false } = {}) {
    if (!roomCode && !isLocal) {
        el.roomHeaderControls.hidden = true;
        return;
    }
    el.roomCodeDisplay.hidden = isLocal;
    el.copyLinkBtn.hidden = isLocal;
    if (roomCode) {
        el.roomCodeDisplay.textContent = `Room: ${roomCode}`;
    }
    el.roomHeaderControls.hidden = false;
}

function createDraftTile(setData, card, { clickable = false, uid = null } = {}) {
    const tile = CardTile.create({
        href: `sets/${setData.code}/cards/${card.slug}`,
        image: `${setData.imageExportPath}${card.image}`,
        name: card.name
    });

    if (clickable && uid) {
        tile.dataset.uid = uid;
        tile.addEventListener('click', event => {
            event.preventDefault();
            selectCard(uid);
        });
        tile.addEventListener('dblclick', event => {
            event.preventDefault();
            selectCard(uid);
            confirmPick();
        });
    } else {
        tile.addEventListener('click', event => {
            const link = event.target.closest('a');
            if (link) link.target = '_blank';
        });
    }

    return tile;
}

function selectCard(uid) {
    selectedCardUid = uid;
    for (const tile of el.packGrid.querySelectorAll('ca-card')) {
        tile.classList.toggle('is-selected', tile.dataset.uid === uid);
    }
    el.confirmPickBtn.disabled = !selectedCardUid;
}

function confirmPick() {
    if (!session || !selectedCardUid) return;
    const uid = selectedCardUid;
    selectedCardUid = null;
    el.confirmPickBtn.disabled = true;
    session.submitPick(uid);
}

function renderLobby(state) {
    el.viewSetup.hidden = true;
    el.viewInvite.hidden = true;
    el.viewLobby.hidden = false;
    el.viewDraft.hidden = true;

    const isHost = session?.role === 'host';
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
                    removeBtn.addEventListener('click', () => {
                        showError('');
                        session?.removeBot(seat.id);
                    });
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

function renderDraft(state) {
    el.viewSetup.hidden = true;
    el.viewInvite.hidden = true;
    el.viewLobby.hidden = true;
    el.viewDraft.hidden = false;

    const setData = getSetData(state.setCode);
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

    if (isComplete) {
        el.packStage.hidden = true;
    } else {
        el.packStage.hidden = false;
        const pack = state.currentPack;

        if (!pack || pack.cards.length === 0) {
            selectedCardUid = null;
            el.confirmPickBtn.disabled = true;
            el.packWaiting.hidden = false;
            el.packGrid.replaceChildren();
            el.packStageTitle.textContent = 'Current Pack';
        } else {
            el.packWaiting.hidden = true;
            el.packStageTitle.textContent = `Current Pack (${pack.cards.length} remaining)`;

            // Keep selection only if still present in current pack
            if (!pack.cards.some(c => c.uid === selectedCardUid)) {
                selectedCardUid = null;
            }
            el.confirmPickBtn.disabled = !selectedCardUid;

            if (setData) {
                el.packGrid.replaceChildren(
                    ...pack.cards.map(({ uid, cardId }) => {
                        const card = getCardById(setData, cardId);
                        if (!card) return document.createTextNode('');
                        const tile = createDraftTile(setData, card, { clickable: true, uid });
                        if (uid === selectedCardUid) tile.classList.add('is-selected');
                        return tile;
                    })
                );
            }
        }
    }

    // Render drafted pool
    el.poolCount.textContent = String(state.picks.length);
    const hasPicks = state.picks.length > 0;
    el.buildDeckBtn.disabled = !hasPicks;
    el.copyDeckBtn.disabled = !hasPicks;
    el.downloadCodBtn.disabled = !hasPicks;

    if (setData) {
        el.poolGrid.replaceChildren(
            ...state.picks.map(cardId => {
                const card = getCardById(setData, cardId);
                return card ? createDraftTile(setData, card) : document.createTextNode('');
            })
        );
    }
}

function handleStateUpdate(state) {
    currentState = state;
    showError('');
    if (state.phase === 'lobby') {
        renderLobby(state);
    } else {
        renderDraft(state);
    }
}

function buildCardCounts() {
    if (!currentState) return [];
    const setData = getSetData(currentState.setCode);
    if (!setData) return [];

    const counts = new Map();
    for (const cardId of currentState.picks) {
        const card = getCardById(setData, cardId);
        if (!card?.name) continue;
        counts.set(card.name, (counts.get(card.name) || 0) + 1);
    }
    return Array.from(counts.entries());
}

function escapeXml(text) {
    return text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function exportDeckText() {
    return buildCardCounts()
        .map(([name, count]) => `${count} ${name}`)
        .join('\n');
}

function exportCockatriceXml() {
    const cardsXml = buildCardCounts()
        .map(([name, count]) => `        <card number="${count}" name="${escapeXml(name)}"/>`)
        .join('\n');
    const setCode = currentState?.setCode || 'Draft';
    return [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<cockatrice_deck version="1">',
        `    <deckname>${escapeXml(setCode)} Draft Pool</deckname>`,
        '    <comments>Exported from Card Yard P2P Draft</comments>',
        '    <zone name="main">',
        cardsXml,
        '    </zone>',
        '</cockatrice_deck>',
        ''
    ].join('\n');
}

async function leaveCurrentSession() {
    if (session) {
        await session.leave();
        session = null;
    }
    currentState = null;
    selectedCardUid = null;
    updateRoomHeader(null);
    el.viewSetup.hidden = false;
    el.viewInvite.hidden = true;
    el.viewLobby.hidden = true;
    el.viewDraft.hidden = true;
    setStatus('Serverless WebRTC booster draft powered by Trystero');
    if (window.location.hash) {
        history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    renderSavedDrafts();
}

function startSoloBotDraft() {
    showError('');
    const setCode = el.hostSetSelect.value;
    if (!setCode) {
        showError('Please select a set to draft.');
        return;
    }

    const setData = getSetData(setCode);
    if (!setData?.packSlots?.length) {
        showError('This set has no pack configuration, so it cannot be drafted.');
        return;
    }

    const playerName = getPlayerName();
    updateRoomHeader(null, { isLocal: true });

    session = createLocalSession({
        playerName,
        setCode,
        autofillSeats: 8,
        packGenerator: new PackGenerator(setData.packSlots),
        cards: setData.cards,
        onState: handleStateUpdate,
        onStatus: setStatus,
        onError: showError
    });
}

function startHosting() {
    showError('');
    const setCode = el.hostSetSelect.value;
    if (!setCode) {
        showError('Please select a set to draft.');
        return;
    }

    const setData = getSetData(setCode);
    if (!setData?.packSlots?.length) {
        showError('This set has no pack configuration, so it cannot be drafted.');
        return;
    }

    const roomCode = generateRoomCode();
    const playerName = getPlayerName();

    updateRoomHeader(roomCode);
    history.replaceState(null, '', getInviteUrl(roomCode, setCode));

    session = createHostSession({
        roomCode,
        playerName,
        setCode,
        autofillSeats: 8,
        packGenerator: new PackGenerator(setData.packSlots),
        cards: setData.cards,
        onState: handleStateUpdate,
        onStatus: setStatus,
        onError: showError
    });
}

function resumeHosting(record) {
    showError('');
    if (!record?.snapshot) {
        showError('Saved host draft could not be loaded.');
        return;
    }

    const setCode = record.setCode || record.snapshot.setCode;
    const setData = getSetData(setCode);
    if (!setData?.packSlots?.length) {
        showError(`Set "${setCode}" is unavailable, so this draft cannot be resumed.`);
        return;
    }

    const playerName = record.playerName || getPlayerName();
    el.playerNameInput.value = playerName;
    el.inviteNameInput.value = playerName;

    updateRoomHeader(record.roomCode);
    history.replaceState(null, '', getInviteUrl(record.roomCode, setCode));

    session = createHostSession({
        roomCode: record.roomCode,
        playerName,
        setCode,
        packGenerator: new PackGenerator(setData.packSlots),
        cards: setData.cards,
        snapshot: record.snapshot,
        clientId: record.hostClientId,
        onState: handleStateUpdate,
        onStatus: setStatus,
        onError: showError
    });
}

function joinExistingRoom({
    roomCode: explicitCode,
    setCode: explicitSet,
    nameInput,
    clientId: explicitClientId,
    playerName: explicitName
} = {}) {
    showError('');
    const roomCode = (explicitCode || el.joinCodeInput.value).trim().toUpperCase();
    if (!roomCode) {
        showError('Please enter a room code.');
        return;
    }

    // Reclaim a previously disconnected guest seat for this room if available
    const savedGuest = !explicitClientId ? loadGuestSeat(roomCode) : null;
    const clientId = explicitClientId || (savedGuest?.disconnected ? savedGuest.clientId : null);

    const playerName = explicitName || getPlayerName(nameInput || el.playerNameInput);
    if (explicitName) {
        el.playerNameInput.value = explicitName;
        el.inviteNameInput.value = explicitName;
    }

    updateRoomHeader(roomCode);
    history.replaceState(null, '', getInviteUrl(roomCode, explicitSet || savedGuest?.setCode || ''));

    session = createGuestSession({
        roomCode,
        playerName,
        clientId,
        onState: handleStateUpdate,
        onStatus: setStatus,
        onError: showError
    });
}

async function loadSimulatorData() {
    const response = await fetch('simulator-data.json');
    if (!response.ok) {
        throw new Error(`HTTP ${response.status} fetching simulator-data.json`);
    }
    simulatorData = await response.json();
}

document.addEventListener('DOMContentLoaded', async () => {
    cacheElements();

    const savedName = localStorage.getItem(NAME_STORAGE_KEY);
    if (savedName) {
        el.playerNameInput.value = savedName;
        el.inviteNameInput.value = savedName;
    }

    const invite = parseInviteFromHash();
    const activeTab = loadActiveTabSession();

    try {
        await loadSimulatorData();
        // Auto-select the first draftable set for convenience
        const firstDraftable = simulatorData.find(s => s.packSlots?.length);
        if (firstDraftable && !el.hostSetSelect.value) {
            el.hostSetSelect.value = firstDraftable.code;
        }
    } catch (error) {
        console.error('Failed to load simulator data:', error);
        showError('Failed to load set data (simulator-data.json).');
    }

    // Auto-resume if this tab was refreshed while actively hosting or participating in this room
    if (invite.roomCode && activeTab?.roomCode === invite.roomCode) {
        if (activeTab.role === 'host') {
            const savedHost = loadHostDraft(invite.roomCode);
            if (savedHost && savedHost.hostClientId === activeTab.clientId) {
                resumeHosting(savedHost);
            } else {
                showInviteView(invite.roomCode, invite.setCode);
            }
        } else if (activeTab.role === 'guest') {
            joinExistingRoom({
                roomCode: invite.roomCode,
                setCode: invite.setCode || activeTab.setCode,
                clientId: activeTab.clientId,
                playerName: activeTab.playerName
            });
        }
    } else if (invite.roomCode) {
        el.joinCodeInput.value = invite.roomCode;
        showInviteView(invite.roomCode, invite.setCode);
    } else {
        renderSavedDrafts();
    }

    el.hostCreateBtn.addEventListener('click', startHosting);
    el.hostBotsOnlyBtn.addEventListener('click', startSoloBotDraft);
    el.joinRoomBtn.addEventListener('click', () => joinExistingRoom());
    el.joinCodeInput.addEventListener('keydown', event => {
        if (event.key === 'Enter') joinExistingRoom();
    });

    el.inviteJoinBtn.addEventListener('click', () => {
        const currentInvite = parseInviteFromHash();
        joinExistingRoom({
            roomCode: currentInvite.roomCode,
            setCode: currentInvite.setCode,
            nameInput: el.inviteNameInput
        });
    });
    el.inviteResumeHostBtn.addEventListener('click', () => {
        const currentInvite = parseInviteFromHash();
        const savedHost = loadHostDraft(currentInvite.roomCode);
        if (savedHost) {
            resumeHosting(savedHost);
        } else {
            showError('No saved host session found for this room.');
        }
    });
    el.inviteNameInput.addEventListener('keydown', event => {
        if (event.key === 'Enter') el.inviteJoinBtn.click();
    });
    el.inviteCancelBtn.addEventListener('click', () => {
        el.viewInvite.hidden = true;
        el.viewSetup.hidden = false;
        if (window.location.hash) {
            history.replaceState(null, '', window.location.pathname + window.location.search);
        }
        renderSavedDrafts();
    });

    el.startDraftBtn.addEventListener('click', () => {
        showError('');
        session?.startDraft();
    });

    el.lobbyAutofillSelect.addEventListener('change', () => {
        if (el.lobbyAutofillSelect.value === 'custom') return;
        showError('');
        session?.setAutofillSeats(Number(el.lobbyAutofillSelect.value));
    });

    el.lobbyAddBotBtn.addEventListener('click', () => {
        showError('');
        session?.addBot();
    });

    el.confirmPickBtn.addEventListener('click', confirmPick);

    el.copyLinkBtn.addEventListener('click', async () => {
        if (!session) return;
        const inviteUrl = getInviteUrl(session.roomCode, currentState?.setCode || '');
        try {
            await navigator.clipboard.writeText(inviteUrl);
            const original = el.copyLinkBtn.textContent;
            el.copyLinkBtn.textContent = 'Copied!';
            setTimeout(() => { el.copyLinkBtn.textContent = original; }, 1500);
        } catch {
            showError(`Copy failed — share this link: ${inviteUrl}`);
        }
    });

    el.leaveRoomBtn.addEventListener('click', () => {
        leaveCurrentSession();
    });

    el.buildDeckBtn.addEventListener('click', async () => {
        if (!currentState?.picks?.length) return;
        const setData = getSetData(currentState.setCode);
        if (!setData) return;

        const counts = new Map();
        for (const cardId of currentState.picks) {
            const card = getCardById(setData, cardId);
            if (!card?.slug) continue;
            counts.set(card.slug, (counts.get(card.slug) || 0) + 1);
        }

        const deck = {
            name: `${currentState.setCode || 'Draft'} Draft`,
            format: 'limited',
            mode: 'limited',
            setCode: currentState.setCode || '',
            zones: {
                commander: [],
                main: [],
                side: Array.from(counts.entries()).map(([slug, qty]) => ({
                    setCode: currentState.setCode || '',
                    slug,
                    qty,
                })),
                considering: [],
            },
        };

        try {
            const targetBase = new URL('deckbuilder', document.baseURI).toString();
            const url = await buildDeckShareUrl(deck, targetBase, { edit: 'new' });
            window.open(url, '_blank', 'noopener');
        } catch (err) {
            console.error('Failed to open deckbuilder:', err);
            showError('Could not open deckbuilder with drafted pool.');
        }
    });

    el.copyDeckBtn.addEventListener('click', async () => {
        const text = exportDeckText();
        try {
            await navigator.clipboard.writeText(text);
            const original = el.copyDeckBtn.textContent;
            el.copyDeckBtn.textContent = 'Copied!';
            setTimeout(() => { el.copyDeckBtn.textContent = original; }, 1500);
        } catch {
            showError('Could not copy decklist to clipboard.');
        }
    });

    el.downloadCodBtn.addEventListener('click', () => {
        const xml = exportCockatriceXml();
        const blob = new Blob([xml], { type: 'application/xml' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `${currentState?.setCode || 'draft'}-pool.cod`;
        link.click();
        URL.revokeObjectURL(url);
    });
});
