import { PackGenerator } from './simulator/collation.js';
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
import { clearUrlHash, getInviteUrl, parseInviteFromHash } from './draft/draftUrl.js';
import { bindDraftEvents } from './draft/draftEvents.js';
import {
    renderActiveDraftView,
    renderLobbyView,
    renderSavedDraftsList
} from './draft/draftViews.js';
import {
    cacheDraftElements,
    getSetDisplayName,
    showInviteView,
    updateRoomHeader
} from './draft/draftDom.js';

const NAME_STORAGE_KEY = 'card-yard-draft-name';

let simulatorData = null;
let session = null;
let currentState = null;
let selectedCardUid = null;
let el = {};

const setStatus = message => { el.status.textContent = message; };
const getSetData = setCode => simulatorData?.find(s => s.code === setCode) || null;
const showError = message => { el.error.hidden = !message; el.error.textContent = message || ''; };

function getPlayerName(input = el.playerNameInput) {
    const name = input.value.trim() || `Player-${Math.floor(100 + Math.random() * 900)}`;
    el.playerNameInput.value = name;
    el.inviteNameInput.value = name;
    localStorage.setItem(NAME_STORAGE_KEY, name);
    return name;
}

function renderSavedDrafts() {
    renderSavedDraftsList(el, listSavedDrafts(), {
        getSetDisplayName: code => getSetDisplayName(el, code),
        onResumeHost: resumeHosting,
        onRejoinGuest: record => joinExistingRoom({
            roomCode: record.roomCode,
            setCode: record.setCode,
            clientId: record.clientId,
            playerName: record.playerName
        }),
        onDismiss: record => {
            if (record.role === 'host') clearHostDraft(record.roomCode);
            else clearGuestSeat(record.roomCode);
            renderSavedDrafts();
        }
    });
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

function handleStateUpdate(state) {
    currentState = state;
    showError('');
    if (state.phase === 'lobby') {
        renderLobbyView(el, state, {
            isHost: session?.role === 'host',
            onRemoveBot: botId => { showError(''); session?.removeBot(botId); }
        });
    } else {
        selectedCardUid = renderActiveDraftView(el, state, {
            setData: getSetData(state.setCode),
            selectedCardUid,
            onSelect: selectCard,
            onConfirm: confirmPick
        });
    }
}

function getSelectedDraftableSet() {
    const setCode = el.hostSetSelect.value;
    if (!setCode) { showError('Please select a set to draft.'); return null; }
    const setData = getSetData(setCode);
    if (!setData?.packSlots?.length) {
        showError('This set has no pack configuration, so it cannot be drafted.');
        return null;
    }
    return { setCode, setData };
}

async function leaveCurrentSession() {
    if (session) {
        await session.leave();
        session = null;
    }
    currentState = null;
    selectedCardUid = null;
    updateRoomHeader(el, null);
    el.viewSetup.hidden = false;
    el.viewInvite.hidden = true;
    el.viewLobby.hidden = true;
    el.viewDraft.hidden = true;
    setStatus('Serverless WebRTC booster draft powered by Trystero');
    clearUrlHash();
    renderSavedDrafts();
}

function startSoloBotDraft() {
    showError('');
    const selected = getSelectedDraftableSet();
    if (!selected) return;

    updateRoomHeader(el, null, { isLocal: true });
    session = createLocalSession({
        playerName: getPlayerName(),
        setCode: selected.setCode,
        autofillSeats: 8,
        packGenerator: new PackGenerator(selected.setData.packSlots),
        cards: selected.setData.cards,
        onState: handleStateUpdate,
        onStatus: setStatus,
        onError: showError
    });
}

function startHosting() {
    showError('');
    const selected = getSelectedDraftableSet();
    if (!selected) return;

    const roomCode = generateRoomCode();
    updateRoomHeader(el, roomCode);
    history.replaceState(null, '', getInviteUrl(roomCode, selected.setCode));

    session = createHostSession({
        roomCode,
        playerName: getPlayerName(),
        setCode: selected.setCode,
        autofillSeats: 8,
        packGenerator: new PackGenerator(selected.setData.packSlots),
        cards: selected.setData.cards,
        onState: handleStateUpdate,
        onStatus: setStatus,
        onError: showError
    });
}

function resumeHosting(record) {
    showError('');
    const setCode = record?.setCode || record?.snapshot?.setCode;
    const setData = getSetData(setCode);
    if (!record?.snapshot || !setData?.packSlots?.length) {
        showError(`Set "${setCode || 'unknown'}" is unavailable, so this draft cannot be resumed.`);
        return;
    }

    const playerName = record.playerName || getPlayerName();
    el.playerNameInput.value = playerName;
    el.inviteNameInput.value = playerName;
    updateRoomHeader(el, record.roomCode);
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

function joinExistingRoom({ roomCode: explicitCode, setCode: explicitSet, nameInput, clientId: explicitClientId, playerName: explicitName } = {}) {
    showError('');
    const roomCode = (explicitCode || el.joinCodeInput.value).trim().toUpperCase();
    if (!roomCode) { showError('Please enter a room code.'); return; }

    const savedGuest = !explicitClientId ? loadGuestSeat(roomCode) : null;
    const clientId = explicitClientId || (savedGuest?.disconnected ? savedGuest.clientId : null);
    const playerName = explicitName || getPlayerName(nameInput || el.playerNameInput);
    if (explicitName) {
        el.playerNameInput.value = explicitName;
        el.inviteNameInput.value = explicitName;
    }

    updateRoomHeader(el, roomCode);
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

document.addEventListener('DOMContentLoaded', async () => {
    el = cacheDraftElements();
    const savedName = localStorage.getItem(NAME_STORAGE_KEY);
    if (savedName) {
        el.playerNameInput.value = savedName;
        el.inviteNameInput.value = savedName;
    }

    const invite = parseInviteFromHash();
    const activeTab = loadActiveTabSession();

    try {
        const response = await fetch('simulator-data.json');
        if (!response.ok) throw new Error(`HTTP ${response.status} fetching simulator-data.json`);
        simulatorData = await response.json();
        const firstDraftable = simulatorData.find(s => s.packSlots?.length);
        if (firstDraftable && !el.hostSetSelect.value) el.hostSetSelect.value = firstDraftable.code;
    } catch (error) {
        console.error('Failed to load simulator data:', error);
        showError('Failed to load set data (simulator-data.json).');
    }

    if (invite.roomCode && activeTab?.roomCode === invite.roomCode) {
        const savedHost = activeTab.role === 'host' ? loadHostDraft(invite.roomCode) : null;
        if (savedHost && savedHost.hostClientId === activeTab.clientId) {
            resumeHosting(savedHost);
        } else if (activeTab.role === 'guest') {
            joinExistingRoom({
                roomCode: invite.roomCode,
                setCode: invite.setCode || activeTab.setCode,
                clientId: activeTab.clientId,
                playerName: activeTab.playerName
            });
        } else {
            showInviteView(el, invite.roomCode, invite.setCode, loadHostDraft(invite.roomCode));
        }
    } else if (invite.roomCode) {
        el.joinCodeInput.value = invite.roomCode;
        showInviteView(el, invite.roomCode, invite.setCode, loadHostDraft(invite.roomCode));
    } else {
        renderSavedDrafts();
    }

    bindDraftEvents(el, {
        startHosting,
        startSoloBotDraft,
        joinExistingRoom,
        resumeHosting,
        leaveCurrentSession,
        confirmPick,
        renderSavedDrafts,
        showError,
        getSetData,
        getSession: () => session,
        getState: () => currentState
    });
});
