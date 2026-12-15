import { loadHostDraft } from './draftStorage.js';
import { clearUrlHash, getInviteUrl, parseInviteFromHash } from './draftUrl.js';
import {
    downloadDraftPoolCockatrice,
    exportDraftPoolText,
    openDraftPoolInDeckbuilder
} from './draftExport.js';

function copyWithFeedback(btn, text, fallbackMsg, showError) {
    navigator.clipboard.writeText(text).then(() => {
        const original = btn.textContent;
        btn.textContent = 'Copied!';
        setTimeout(() => { btn.textContent = original; }, 1500);
    }).catch(() => showError(fallbackMsg));
}

export function bindDraftEvents(el, handlers) {
    el.hostCreateBtn.addEventListener('click', handlers.startHosting);
    el.hostBotsOnlyBtn.addEventListener('click', handlers.startSoloBotDraft);
    el.joinRoomBtn.addEventListener('click', () => handlers.joinExistingRoom());
    el.joinCodeInput.addEventListener('keydown', e => {
        if (e.key === 'Enter') handlers.joinExistingRoom();
    });

    el.inviteJoinBtn.addEventListener('click', () => {
        const inv = parseInviteFromHash();
        handlers.joinExistingRoom({
            roomCode: inv.roomCode,
            setCode: inv.setCode,
            nameInput: el.inviteNameInput
        });
    });
    el.inviteResumeHostBtn.addEventListener('click', () => {
        const savedHost = loadHostDraft(parseInviteFromHash().roomCode);
        if (savedHost) handlers.resumeHosting(savedHost);
        else handlers.showError('No saved host session found for this room.');
    });
    el.inviteNameInput.addEventListener('keydown', e => {
        if (e.key === 'Enter') el.inviteJoinBtn.click();
    });
    el.inviteCancelBtn.addEventListener('click', () => {
        el.viewInvite.hidden = true;
        el.viewSetup.hidden = false;
        clearUrlHash();
        handlers.renderSavedDrafts();
    });

    el.startDraftBtn.addEventListener('click', () => {
        handlers.showError('');
        handlers.getSession()?.startDraft();
    });
    el.lobbyAutofillSelect.addEventListener('change', () => {
        if (el.lobbyAutofillSelect.value === 'custom') return;
        handlers.showError('');
        handlers.getSession()?.setAutofillSeats(Number(el.lobbyAutofillSelect.value));
    });
    el.lobbyAddBotBtn.addEventListener('click', () => {
        handlers.showError('');
        handlers.getSession()?.addBot();
    });
    el.confirmPickBtn.addEventListener('click', handlers.confirmPick);
    el.leaveRoomBtn.addEventListener('click', () => handlers.leaveCurrentSession());

    el.copyLinkBtn.addEventListener('click', () => {
        const session = handlers.getSession();
        if (!session) return;
        const state = handlers.getState();
        const inviteUrl = getInviteUrl(session.roomCode, state?.setCode || '');
        copyWithFeedback(el.copyLinkBtn, inviteUrl, `Copy failed — share this link: ${inviteUrl}`, handlers.showError);
    });

    el.buildDeckBtn.addEventListener('click', async () => {
        const state = handlers.getState();
        try {
            await openDraftPoolInDeckbuilder(state?.picks, handlers.getSetData(state?.setCode), state?.setCode);
        } catch (err) {
            console.error('Failed to open deckbuilder:', err);
            handlers.showError('Could not open deckbuilder with drafted pool.');
        }
    });

    el.copyDeckBtn.addEventListener('click', () => {
        const state = handlers.getState();
        const text = exportDraftPoolText(state?.picks, handlers.getSetData(state?.setCode));
        copyWithFeedback(el.copyDeckBtn, text, 'Could not copy decklist to clipboard.', handlers.showError);
    });

    el.downloadCodBtn.addEventListener('click', () => {
        const state = handlers.getState();
        downloadDraftPoolCockatrice(state?.picks, handlers.getSetData(state?.setCode), state?.setCode);
    });
}
