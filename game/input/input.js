// Input bindings: mouse clicks on cards and buttons, plus the keyboard
// map (1-5 play a card, Space/Enter confirms, R restarts a finished
// duel, H help, M mute, T turn timer). Handlers live in main.js; this file only
// translates gestures into callback names.

export function bindDuelControls(handlers) {
  const on = (selector, eventName, callback) => {
    const element = document.querySelector(selector);
    if (element) element.addEventListener(eventName, callback);
  };
  on('#start-btn', 'click', handlers.onStart);
  on('#end-turn-btn', 'click', handlers.onEndTurn);
  on('#restart-btn', 'click', handlers.onRestart);
  on('#again-btn', 'click', handlers.onRestart);
  on('#help-btn', 'click', handlers.onToggleHelp);
  on('#help-close-btn', 'click', handlers.onToggleHelp);
  on('#mute-btn', 'click', handlers.onToggleMute);
  on('#power-btn', 'click', handlers.onHeroPower);
  on('#undo-btn', 'click', handlers.onUndo);
  on('#fx-btn', 'click', handlers.onToggleFx);
  on('#sound-btn', 'click', handlers.onToggleSound);
  on('#pause-resume-btn', 'click', handlers.onPauseResume);
  on('#pause-timer-btn', 'click', handlers.onToggleTimer);
  on('#pause-speed-btn', 'click', handlers.onToggleSpeed);
  on('#mulligan-redraw-btn', 'click', handlers.onMulliganRedraw);
  on('#mulligan-keep-btn', 'click', handlers.onMulliganKeep);
  on('#discard-btn', 'click', handlers.onToggleDiscard);
  on('#sort-btn', 'click', handlers.onToggleSort);
  on('#pause-restart-btn', 'click', handlers.onPauseRestart);
  on('#pause-title-btn', 'click', handlers.onPauseTitle);
  on('#duel-continue-btn', 'click', handlers.onResumeDuelSave);
  on('#pause-save-title-btn', 'click', handlers.onPauseSaveTitle);
  on('#pause-copy-btn', 'click', handlers.onCopySeedLink);
  on('#lang-btn', 'click', handlers.onToggleLang);

  window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    // Never steal keys from form fields / editable areas (round 50).
    const target = event.target;
    const tag = target && target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (target && target.isContentEditable)) return;
    const key = event.key;
    if (key === 'Backspace') {
      // Round 80: Backspace mirrors the U/Ctrl+Z undo keys.
      event.preventDefault();
      if (handlers.onUndo) handlers.onUndo();
    } else if ((event.ctrlKey || event.metaKey) && (key === 'z' || key === 'Z')) {
      // Round 78: Ctrl/Cmd+Z mirrors the U undo key.
      event.preventDefault();
      if (handlers.onUndo) handlers.onUndo();
    } else if (key >= '1' && key <= '9') {
      handlers.onCardKey(Number(key) - 1);
    } else if (key === ' ' || key === 'Enter') {
      event.preventDefault();
      handlers.onConfirm();
    } else if (key === 'r' || key === 'R') {
      handlers.onRestartKey();
    } else if (key === 'h' || key === 'H' || key === '?') {
      handlers.onToggleHelp();
    } else if (key === 'q' || key === 'Q') {
      handlers.onHeroPower();
    } else if (key === 'm' || key === 'M') {
      handlers.onToggleMute();
    } else if (key === 'u' || key === 'U') {
      if (handlers.onUndo) handlers.onUndo();
    } else if (key === 'Escape' || key === 'p' || key === 'P') {
      if (handlers.onTogglePause) handlers.onTogglePause();
    } else if (key === 'c' || key === 'C') {
      if (handlers.onToggleFx) handlers.onToggleFx();
    } else if (key === 's' || key === 'S') {
      if (handlers.onToggleSound) handlers.onToggleSound();
    } else if (key === 't' || key === 'T') {
      if (handlers.onToggleTimer) handlers.onToggleTimer();
    } else if (key === 'd' || key === 'D') {
      if (handlers.onToggleDiscard) handlers.onToggleDiscard();
    } else if (key === 'g' || key === 'G') {
      if (handlers.onToggleSpeed) handlers.onToggleSpeed();
    } else if (key === 'o' || key === 'O') {
      if (handlers.onToggleSort) handlers.onToggleSort();
    } else if (key === 'f' || key === 'F') {
      // Round 67: F cycles the codex element filter (help open only).
      if (handlers.onCycleCodexFilter) handlers.onCycleCodexFilter();
    } else if (key === 'l' || key === 'L') {
      // Round 70: L toggles the UI-chrome language (EN/DE).
      if (handlers.onToggleLang) handlers.onToggleLang();
    } else if (key === 'b' || key === 'B') {
      // Round 76: B toggles the roomier large-text mode.
      if (handlers.onToggleText) handlers.onToggleText();
    } else if (key === 'k' || key === 'K') {
      // Round 65: K toggles high-contrast mode (class in render.js).
      if (handlers.onToggleContrast) handlers.onToggleContrast();
    } else if (key === 'a' || key === 'A') {
      // Round 79: A announces the full table status (aria-live).
      if (handlers.onAnnounceStatus) handlers.onAnnounceStatus();
    } else if (key === 'v' || key === 'V') {
      // Round 74: V re-announces the rival intent (aria-live region).
      if (handlers.onAnnounceIntent) handlers.onAnnounceIntent();
    } else if (key === 'y' || key === 'Y') {
      // Round 64: Y copies the challenge-seed link for this duel.
      if (handlers.onCopySeedLink) handlers.onCopySeedLink();
    } else if (key === 'e' || key === 'E') {
      // Round 63: E ends the turn like Space/the End-turn button
      // (main guards it to the player's idle turn).
      if (handlers.onEndTurn) handlers.onEndTurn();
    } else if (key === 'ArrowLeft' || key === 'ArrowRight' || key === 'ArrowUp' || key === 'ArrowDown') {
      // Keyboard-only hand reading (round 54, vertical aliases R58):
      // cycle the deployment bar through the displayed hand.
      if (handlers.onCycleHover) {
        event.preventDefault();
        handlers.onCycleHover(key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 1);
      }
    }
  });
}

export function bindHandClicks(handElement, onPickUid, onDetailUid, onWheelDir) {
  handElement.addEventListener('click', (event) => {
    const cardElement = event.target.closest('[data-card-uid]');
    if (cardElement) onPickUid(cardElement.getAttribute('data-card-uid'));
  });
  // Mouse-wheel hover cycle (round 77): scrolling over the hand
  // walks the deployment-bar read like the arrow keys do.
  handElement.addEventListener('wheel', (event) => {
    if (!onWheelDir) return;
    event.preventDefault();
    onWheelDir(event.deltaY > 0 ? 1 : -1);
  }, { passive: false });
  // Middle-click detail (round 75): the mouse sibling of the
  // right-click/long-press detail views (main.js opens the same).
  handElement.addEventListener('auxclick', (event) => {
    if (event.button !== 1 || !onDetailUid) return;
    const cardElement = event.target.closest('[data-card-uid]');
    if (cardElement) onDetailUid(cardElement.getAttribute('data-card-uid'));
  });
}
