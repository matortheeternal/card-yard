const DRAFT_ELEMENT_IDS = {
    status: 'draft-status',
    error: 'draft-error',
    roomHeaderControls: 'room-header-controls',
    roomCodeDisplay: 'room-code-display',
    copyLinkBtn: 'copy-link-btn',
    leaveRoomBtn: 'leave-room-btn',
    viewSetup: 'view-setup',
    resumePanel: 'draft-resume-panel',
    resumeList: 'draft-resume-list',
    viewInvite: 'view-invite',
    viewLobby: 'view-lobby',
    viewDraft: 'view-draft',
    inviteRoomCode: 'invite-room-code',
    inviteMessage: 'invite-message',
    inviteNameInput: 'invite-name-input',
    inviteJoinBtn: 'invite-join-btn',
    inviteResumeHostBtn: 'invite-resume-host-btn',
    inviteCancelBtn: 'invite-cancel-btn',
    playerNameInput: 'player-name-input',
    hostSetSelect: 'host-set-select',
    hostCreateBtn: 'host-create-btn',
    hostBotsOnlyBtn: 'host-bots-only-btn',
    joinCodeInput: 'join-code-input',
    joinRoomBtn: 'join-room-btn',
    lobbySettingsSummary: 'lobby-settings-summary',
    lobbyBotControls: 'lobby-bot-controls',
    lobbyAutofillSelect: 'lobby-autofill-select',
    lobbyAddBotBtn: 'lobby-add-bot-btn',
    lobbySeatList: 'lobby-seat-list',
    lobbyHint: 'lobby-hint',
    startDraftBtn: 'start-draft-btn',
    roundPill: 'draft-round-pill',
    directionPill: 'draft-direction-pill',
    queuePill: 'draft-queue-pill',
    seatStrip: 'draft-seat-strip',
    packStage: 'pack-stage',
    packStageTitle: 'pack-stage-title',
    packWaiting: 'pack-waiting',
    packGrid: 'draft-pack-grid',
    confirmPickBtn: 'confirm-pick-btn',
    poolCount: 'pool-count',
    poolGrid: 'draft-pool-grid',
    buildDeckBtn: 'build-deck-btn',
    copyDeckBtn: 'copy-deck-btn',
    downloadCodBtn: 'download-cod-btn'
};

export function cacheDraftElements() {
    const el = {};
    for (const [key, id] of Object.entries(DRAFT_ELEMENT_IDS)) {
        el[key] = document.getElementById(id);
    }
    return el;
}

export function getSetDisplayName(el, setCode) {
    if (!setCode) return '';
    const option = Array.from(el.hostSetSelect.options).find(o => o.value === setCode);
    return option ? option.textContent.trim() : setCode;
}

export function updateRoomHeader(el, roomCode, { isLocal = false } = {}) {
    if (!roomCode && !isLocal) {
        el.roomHeaderControls.hidden = true;
        return;
    }
    el.roomCodeDisplay.hidden = isLocal;
    el.copyLinkBtn.hidden = isLocal;
    if (roomCode) el.roomCodeDisplay.textContent = `Room: ${roomCode}`;
    el.roomHeaderControls.hidden = false;
}

export function showInviteView(el, roomCode, setCode, savedHost) {
    el.viewSetup.hidden = true;
    el.viewInvite.hidden = false;
    el.viewLobby.hidden = true;
    el.viewDraft.hidden = true;

    el.inviteResumeHostBtn.hidden = !savedHost;
    el.inviteRoomCode.textContent = `Room: ${roomCode}`;
    const setLabel = getSetDisplayName(el, setCode || savedHost?.setCode || '');
    el.inviteMessage.textContent = setLabel
        ? `You've been invited to join a draft of ${setLabel}. Enter your display name, then click Join Draft to participate.`
        : `You've been invited to join a draft. Enter your display name, then click Join Draft to participate.`;
}
