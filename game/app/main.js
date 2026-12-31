// Emberfall Duel bootstrap and turn orchestration: owns the duel state,
// runs the player's plays and Vesper's animated turns, narrates engine
// events into the log with sound and floating numbers, and sets up the
// deterministic screenshot states (?shot=play|title|win|loss&seed=N)
// the maker uses to capture the game's own screenshots.

import {
  addLog,
  applyDraftChoice,
  applyRelic,
  beginTurn,
  canPlayCard,
  createDuel,
  draftChoices,
  drawCards,
  effectiveCost,
  endTurn,
  pickBossRelicChoices,
  pickMutatorChoices,
  pickRelicChoices,
  makeRng,
  playCard,
  previewCardImpact,
  rngStateOf,
  rollLocation,
  seedForFall,
  useHeroPower,
} from '../engine/engine.js';
import { LOOP_BOSSES, RIVAL_PERSONAS, isEliteStage, loopBossForStage, pickNextRivalCard, pickTip, previewIntent, resonanceShield, rivalTaunt, sparkForPersona, stageRivalBonus } from '../rival/rival.js';
import { applyContrastMode, applyLanguage, applyTextMode, cacheElements, discoveredKinds, formatTurnTimer, intentAnnouncementText, kindArtSvg, statusAnnouncementText, renderAll, renderEndOverlay, sortedHand, spiritArtSvg } from '../render/render.js';
import { HELP_STRINGS, LANG_STRINGS, relicTextFor } from './i18n.js';
import { bindDuelControls, bindHandClicks } from '../input/input.js';
import {
  burstAt,
  floatOver,
  playSound,
  reducedMotionPreferred,
  setAnimSpeed,
  setFxQuality,
  setMuted,
  setSoundMode,
  shakeElement,
  sleep,
  spawnEmbers,
  startAmbience,
} from '../fx/fx.js';
import { CARD_LIBRARY, ELEMENTS, ELEMENT_SPIRITS, LOCATIONS, RELIC_LIBRARY, deckKindCounts, elementDef, fuseCardsInDeck, fusionOptionsForDeck, makeCard, recruitableKinds, shuffleWithRng, upgradeOptionsForDeck } from '../card/cards.js';
import { RUN_SAVE_KEY, deserializeRunSave, runSaveLabel, runSaveToCarry, serializeRunSave } from '../career/run-save.js';
import { DUEL_SAVE_KEY, deserializeDuelSave, duelSaveLabel, duelSaveToState, serializeDuelSave } from '../career/duel-save.js';
import { bossChapterForStage, chapterForStage, delayedGiftLine, dredgeLine, duelResumeLine, undertowLine, eliteStageLine, emberheartLitLine, exhaustBloomLine, exhaustReturnLine, attuneLine, ashenWardLine, feastBloomLine, prismBloomLine, sunWardLine, thornWallLine, wardMendLine, pyreWardLine, shieldBloomLine, levelTitle, loopBossMarksLine, loopRecapLine, nextBossInfo, retainLine, reweaveLine, seededLine, storyVictoryForStage } from '../story/story.js';
import { achievementsForCareer, careerLevel, levelShieldBonus, normalizeCareer } from '../career/career.js';

const params = new URLSearchParams(window.location.search);
const shotMode = params.get('shot');
const shotSeed = Number(params.get('seed') || 7);
// Challenge seed (round 64): ?seed=N without ?shot= seeds normal
// duels — the first starts at exactly N, later falls derive via
// seedForFall (ui.duelStarts counts starts this page session). 0 = off.
const challengeSeed = !shotMode && Number(params.get('seed') || 0) > 0
  ? Math.floor(Number(params.get('seed'))) >>> 0
  : 0;
// ?sparks=N (0..99) previews the Spark-resonance bonus without owning
// the Sparks, like ?coach=1/?turntime=N; null means use the career.
const sparkOverrideRaw = Number(params.get('sparks') || -1);
const sparkOverride = Number.isInteger(sparkOverrideRaw) && sparkOverrideRaw >= 0 && sparkOverrideRaw <= 99
  ? sparkOverrideRaw
  : null;

const els = cacheElements();
const endEmbers = document.getElementById('end-embers');

let state = createDuel(shotSeed);
let finishing = false;
let duelGeneration = 0;
let rewardResolve = null;
// Optional per-turn clock (off / 30 / 60 / 90s, persisted). The deadline
// is wall-clock based; pause, card detail and help freeze it by banking
// the remaining milliseconds instead of letting it run in overlays.
let turnTimerEndsAt = null;
let turnTimerFrozenMs = null;
const TIMER_CYCLE = [0, 30, 60, 90];
const SPEED_CYCLE = [1, 2, 4];
const SORT_CYCLE = ['draw', 'cost', 'element'];
const MULLIGAN_LIMIT = 2;
const ui = {
  started: false,
  busy: false,
  difficulty: 'adept',
  ascension: 0,
  mode: 'single',
  personaIdx: 0,
  currentPersonaIdx: 0,
  ladderStage: 0,
  ladderContinue: false,
  rewardChoices: null,
  relicChoices: null,
  bossRelicPending: false,
  mutatorPending: false,
  hoverCardUid: null,
  shopChoices: null,
  pruneChoices: null,
  fuseChoices: null,
  upgradeChoices: null,
  undoSnapshot: null,
  paused: false,
  fxQuality: 'full',
  soundMode: 'full',
  animSpeed: 1,
  turnTimer: 0,
  turnTimeLeft: null,
  mulligan: null,
  discardArmed: false,
  discardCostUid: null,
  discardUsed: false,
  handSort: 'draw',
  codexFilter: 'all',
  undoMeta: null,
  tip: null,
  tipsActive: false,
  detail: null,
  suppressClick: false,
  pendingCarry: null,
  dailyActive: false,
  runSnapshot: null,
  runSave: null,
  duelSave: null,
  intent: null,
  duelStarts: 0,
  contrast: false,
  textLarge: false,
  lang: 'en',
  playerPlayedDisplay: [],
  rivalPlayedDisplay: [],
};

// High-contrast preference (round 65): persisted like the other
// table prefs; applied once at boot and toggled by K.
try {
  ui.contrast = window.localStorage.getItem('emberfall-hc') === '1';
} catch {
  ui.contrast = false;
}
applyContrastMode(ui.contrast);

// Large-text preference (round 76): persisted like the contrast
// pref; applied once at boot and toggled by B.
try {
  ui.textLarge = window.localStorage.getItem('emberfall-text') === '1';
} catch {
  ui.textLarge = false;
}
applyTextMode(ui.textLarge);

// Language chrome (round 70): persisted like the contrast pref;
// applies the i18n dictionary to the keyed static texts (title,
// pause labels, help headings). Game-data strings stay English.
try {
  ui.lang = window.localStorage.getItem('emberfall-lang') === 'de' ? 'de' : 'en';
} catch {
  ui.lang = 'en';
}
function paintLangButton() {
  if (!els.langBtn) return;
  els.langBtn.textContent = ui.lang === 'de' ? 'EN' : 'DE';
  els.langBtn.setAttribute('aria-label', ui.lang === 'de' ? 'Switch language to English' : 'Switch language to Deutsch');
}
applyLanguage(ui.lang, LANG_STRINGS, HELP_STRINGS);
paintLangButton();

function toggleLanguage() {
  ui.lang = ui.lang === 'de' ? 'en' : 'de';
  try {
    window.localStorage.setItem('emberfall-lang', ui.lang);
  } catch {
    // storage unavailable: the language lasts for this page only
  }
  applyLanguage(ui.lang, LANG_STRINGS, HELP_STRINGS);
  buildRelicCodex();
  paintLangButton();
  playSound('hover');
  refresh();
}

// Re-announce the rival intent (round 74, V key): clear first so an
// unchanged intent still re-reads aloud; the live region also mirrors
// every intent change in renderAll.
// Table-status announcement (round 79, A key): same live region
// as the intent mirror, full HP/shield/energy read.
function announceStatus() {
  if (!els.intentLive || !state) return;
  const text = statusAnnouncementText(state);
  els.intentLive.textContent = '';
  setTimeout(() => { els.intentLive.textContent = text; }, 30);
}

function announceIntent() {
  if (!els.intentLive || !state) return;
  const text = intentAnnouncementText(state);
  els.intentLive.textContent = '';
  setTimeout(() => { els.intentLive.textContent = text; }, 30);
}

function toggleTextMode() {
  ui.textLarge = !ui.textLarge;
  applyTextMode(ui.textLarge);
  try {
    window.localStorage.setItem('emberfall-text', ui.textLarge ? '1' : '0');
  } catch {
    // storage unavailable: the toggle lasts for this page only
  }
  playSound('hover');
  if (ui.started && !state.over) addLog(state, 'Large text ' + (ui.textLarge ? 'on' : 'off') + ' (B).', 'plain');
  refresh();
}

function toggleContrast() {
  ui.contrast = !ui.contrast;
  applyContrastMode(ui.contrast);
  try {
    window.localStorage.setItem('emberfall-hc', ui.contrast ? '1' : '0');
  } catch {
    // storage unavailable: the toggle lasts for this page only
  }
  playSound('hover');
  if (ui.started && !state.over) addLog(state, 'High contrast ' + (ui.contrast ? 'on' : 'off') + ' (K).', 'plain');
  refresh();
}

function rivalName() {
  return state.rivalName || 'Vesper';
}

// Restarting a duel must revisit the same fall: in the Ladder that is
// the absolute stage (boss stages included), not the cycled persona.
function restartPersonaIdx() {
  return ui.mode === 'ladder' ? ui.ladderStage : ui.currentPersonaIdx;
}

function claimedSparkCount() {
  return sparkOverride !== null ? sparkOverride : (loadCareer().sparks || []).length;
}

// Ladder/Gauntlet run save (round 31): ui.runSnapshot is the between-falls
// projection (next fall to play, fall-start HP, deck + relics as picked).
// Autosaves fire at the between-falls transitions — victory projection in
// finishDuel, the shop/prune outcome in advanceLadder, and player draft /
// relic picks in pickReward / pickRelic (which append to the snapshot, so
// a reload restarts the current fall with the pick kept, never a free win
// of the fall in progress). The Gauntlet is endless, so there is no
// regular-end clearing; death in the Ladder and starting a fresh Ladder
// from the title are the clearing paths. Career storage is independent.
function loadStoredRunSave() {
  try {
    const raw = window.localStorage.getItem(RUN_SAVE_KEY);
    if (raw === null) return null;
    const parsed = deserializeRunSave(raw);
    if (!parsed) {
      try { window.localStorage.removeItem(RUN_SAVE_KEY); } catch { /* fail soft */ }
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function paintContinueButton(save) {
  const btn = els.continueBtn;
  if (!btn) return;
  ui.runSave = save;
  btn.hidden = !save;
  if (save) btn.textContent = runSaveLabel(save, RIVAL_PERSONAS.length);
}

function refreshContinueButton() {
  paintContinueButton(loadStoredRunSave());
}

function clearRunSave() {
  ui.runSnapshot = null;
  paintContinueButton(null);
  try { window.localStorage.removeItem(RUN_SAVE_KEY); } catch { /* fail soft */ }
}

function autosaveRun() {
  if (ui.mode !== 'ladder' || !ui.runSnapshot) return;
  const valid = deserializeRunSave(serializeRunSave(ui.runSnapshot, freshSeed()));
  if (!valid) return;
  try {
    window.localStorage.setItem(RUN_SAVE_KEY, JSON.stringify(valid));
  } catch {
    return;
  }
  paintContinueButton(valid);
}

function continueSavedRun() {
  const save = loadStoredRunSave();
  if (!save) {
    paintContinueButton(null);
    return;
  }
  ui.mode = 'ladder';
  ui.difficulty = save.difficulty;
  ui.ascension = save.ascension;
  document.querySelectorAll('.mode-btn').forEach((btn) => btn.classList.toggle('selected', btn.getAttribute('data-mode') === 'ladder'));
  document.querySelectorAll('.diff-difficulty-btn').forEach((btn) => btn.classList.toggle('selected', btn.getAttribute('data-diff') === save.difficulty));
  document.querySelectorAll('.asc-btn').forEach((btn) => btn.classList.toggle('selected', btn.getAttribute('data-asc') === String(save.ascension)));
  const row = document.querySelector('.persona-row');
  if (row) row.style.opacity = '0.45';
  ui.ladderStage = save.ladderStage;
  const carry = runSaveToCarry(save);
  if (!carry) return;
  startDuel(save.seed || freshSeed(), { personaIdx: save.ladderStage, carry });
}

// Mid-duel save (round 52): a separate key, written only at the
// start of the player's turn (startDuel, after the mulligan, and in
// runRivalTurn right after the player's beginTurn). Resume restores
// that exact turn-start snapshot — same hand, piles, rng stream and
// pending gifts — at the title screen or via Pause → Save duel &
// title. A corrupt save is discarded without touching the career;
// finishing a duel clears it.
function loadStoredDuelSave() {
  try {
    const raw = window.localStorage.getItem(DUEL_SAVE_KEY);
    if (raw === null) return null;
    const parsed = deserializeDuelSave(raw);
    if (!parsed) {
      try { window.localStorage.removeItem(DUEL_SAVE_KEY); } catch { /* fail soft */ }
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function paintDuelContinueButton(save) {
  const btn = els.duelContinueBtn;
  if (!btn) return;
  ui.duelSave = save;
  btn.hidden = !save;
  if (save) btn.textContent = duelSaveLabel(save);
}

function refreshDuelContinueButton() {
  paintDuelContinueButton(loadStoredDuelSave());
}

function clearDuelSave() {
  ui.duelSave = null;
  paintDuelContinueButton(null);
  try { window.localStorage.removeItem(DUEL_SAVE_KEY); } catch { /* fail soft */ }
}

function autosaveDuel() {
  if (!ui.started || state.over || state.turn !== 'player') return;
  const valid = serializeDuelSave(state, {
    mode: ui.mode,
    ladderStage: ui.ladderStage,
    personaIdx: ui.personaIdx,
    currentPersonaIdx: ui.currentPersonaIdx,
    difficulty: ui.difficulty,
    ascension: ui.ascension,
    dailyActive: ui.dailyActive,
    discardUsed: ui.discardUsed,
  });
  if (!valid) return;
  try {
    window.localStorage.setItem(DUEL_SAVE_KEY, JSON.stringify(valid));
  } catch {
    return;
  }
  paintDuelContinueButton(valid);
}

function resumeSavedDuel() {
  const save = loadStoredDuelSave();
  if (!save) {
    paintDuelContinueButton(null);
    return;
  }
  const restored = duelSaveToState(save);
  if (!restored) {
    clearDuelSave();
    return;
  }
  duelGeneration += 1;
  finishing = false;
  clearTurnTimer();
  state = restored;
  ui.mode = save.meta.mode;
  ui.ladderStage = save.meta.ladderStage;
  ui.personaIdx = save.meta.personaIdx;
  ui.currentPersonaIdx = save.meta.currentPersonaIdx;
  ui.difficulty = save.meta.difficulty;
  ui.ascension = save.meta.ascension;
  ui.dailyActive = save.meta.dailyActive;
  ui.discardUsed = save.meta.discardUsed;
  ui.tipsActive = false;
  document.querySelectorAll('.mode-btn').forEach((btn) => btn.classList.toggle('selected', btn.getAttribute('data-mode') === ui.mode));
  document.querySelectorAll('.diff-difficulty-btn').forEach((btn) => btn.classList.toggle('selected', btn.getAttribute('data-diff') === ui.difficulty));
  document.querySelectorAll('.asc-btn').forEach((btn) => btn.classList.toggle('selected', btn.getAttribute('data-asc') === String(ui.ascension)));
  const row = document.querySelector('.persona-row');
  if (row) row.style.opacity = ui.mode === 'ladder' ? '0.45' : '';
  ui.started = true;
  ui.busy = false;
  ui.paused = false;
  ui.mulligan = null;
  ui.discardArmed = false;
  ui.discardCostUid = null;
  ui.detail = null;
  ui.rewardChoices = null;
  ui.relicChoices = null;
  ui.shopChoices = null;
  ui.pruneChoices = null;
  ui.fuseChoices = null;
  ui.upgradeChoices = null;
  ui.undoSnapshot = null;
  ui.undoMeta = null;
  ui.pendingCarry = null;
  ui.playerPlayedDisplay = [...state.player.ctx.played];
  ui.rivalPlayedDisplay = [...state.rival.ctx.played];
  els.titleScreen.hidden = true;
  els.endScreen.hidden = true;
  addLog(state, duelResumeLine(save), 'info');
  playSound('resume');
  refresh();
  startTurnTimer();
}

function refresh() {
  ui.intent = ui.started && !state.over ? previewIntent(state) : null;
  ui.tip = ui.tipsActive && ui.started && !state.over && state.turn === 'player' && !ui.busy && !ui.paused
    && !ui.rewardChoices && !ui.relicChoices && !ui.shopChoices && !ui.pruneChoices && !ui.fuseChoices && !ui.upgradeChoices
    ? pickTip(state)
    : null;
  renderAll(els, state, ui);
}

function syncTurnTimerEl() {
  if (!els.turnTimer) return;
  const show = (ui.turnTimer || 0) > 0 && typeof ui.turnTimeLeft === 'number'
    && ui.started && !state.over && state.turn === 'player' && !ui.busy;
  els.turnTimer.hidden = !show;
  if (show) {
    els.turnTimer.textContent = '⏱ ' + formatTurnTimer(ui.turnTimeLeft);
    els.turnTimer.classList.toggle('urgent', ui.turnTimeLeft <= 10);
  }
}

function clearTurnTimer() {
  turnTimerEndsAt = null;
  turnTimerFrozenMs = null;
  ui.turnTimeLeft = null;
  syncTurnTimerEl();
}

function startTurnTimer() {
  turnTimerEndsAt = null;
  turnTimerFrozenMs = null;
  if (!ui.turnTimer || !ui.started || state.over || state.turn !== 'player' || ui.busy) {
    ui.turnTimeLeft = ui.turnTimer || null;
    syncTurnTimerEl();
    return;
  }
  ui.turnTimeLeft = ui.turnTimer;
  turnTimerEndsAt = Date.now() + ui.turnTimer * 1000;
  syncTurnTimerEl();
}

function freezeTurnTimer() {
  if (turnTimerEndsAt === null) return;
  turnTimerFrozenMs = Math.max(0, turnTimerEndsAt - Date.now());
  turnTimerEndsAt = null;
  ui.turnTimeLeft = turnTimerFrozenMs / 1000;
  syncTurnTimerEl();
}

function resumeTurnTimer() {
  if (turnTimerFrozenMs === null || turnTimerEndsAt !== null) return;
  if (ui.paused || ui.detail || ui.busy || !ui.started || state.over || state.turn !== 'player') return;
  if (els.helpPanel && !els.helpPanel.hidden) return;
  turnTimerEndsAt = Date.now() + turnTimerFrozenMs;
  turnTimerFrozenMs = null;
  syncTurnTimerEl();
}

function updatePauseTimerLabel() {
  if (!els.pauseTimerBtn) return;
  els.pauseTimerBtn.textContent = 'Turn timer: ' + (ui.turnTimer ? formatTurnTimer(ui.turnTimer) : 'Off') + ' (T)';
}

function tickTurnTimer() {
  if (turnTimerEndsAt === null) return;
  if (ui.paused || ui.detail || !els.helpPanel.hidden) {
    freezeTurnTimer();
    return;
  }
  if (!ui.started || state.over || state.turn !== 'player' || ui.busy
    || ui.rewardChoices || ui.relicChoices || ui.shopChoices || ui.pruneChoices || ui.fuseChoices || ui.upgradeChoices) {
    clearTurnTimer();
    return;
  }
  const remainingMs = turnTimerEndsAt - Date.now();
  if (remainingMs > 0) {
    ui.turnTimeLeft = remainingMs / 1000;
    syncTurnTimerEl();
    return;
  }
  ui.mulligan = null;
  ui.discardArmed = false;
  clearTurnTimer();
  addLog(state, 'Time expired — your turn ends.', 'bad');
  playSound('burn');
  refresh();
  void endPlayerTurn();
}

function isPlayerSide(side) {
  return side === state.player;
}

function toneFor(side) {
  return isPlayerSide(side) ? 'player' : 'rival';
}

function describePlayedCard(side, playedRecord) {
  let line = (isPlayerSide(side) ? 'You play ' : rivalName() + ' plays ') + playedRecord.name;
  if (playedRecord.kindledBonus) line += ' — KINDLED +3!';
  else if (playedRecord.veiledBonus) line += ' — veiled +2!';
  else if (playedRecord.chainCount > 0) line += ' — chain bonus!';
  addLog(state, line, toneFor(side));
}

function describeEvents(actorSide, foeSide, events) {
  for (const event of events) {
    switch (event.type) {
      case 'played':
        describePlayedCard(actorSide, event.card);
        playSound('play', event.card.element);
        break;
      case 'damage':
        if (event.hpDamage > 0) {
          floatOver(isPlayerSide(foeSide) ? els.playerPortrait : els.rivalPortrait, '-' + event.hpDamage, 'bad');
          burstAt(isPlayerSide(foeSide) ? els.playerPortrait : els.rivalPortrait, { count: event.hpDamage >= 9 ? 18 : 10, element: event.sourceKind === 'heroPower' ? 'flame' : CARD_LIBRARY[event.sourceKind]?.element });
          shakeElement(isPlayerSide(foeSide) ? els.playerPortrait : els.rivalPortrait);
          playSound(event.sourceKind === 'sunfallSigil' ? 'sunfall' : 'hit');
          addLog(state, (isPlayerSide(foeSide) ? 'You take ' : rivalName() + ' takes ') + event.hpDamage + ' damage.', 'bad');
        } else if (event.blocked > 0) {
          floatOver(isPlayerSide(foeSide) ? els.playerPortrait : els.rivalPortrait, event.blocked + ' blocked', 'shield');
          playSound('shield');
        }
        break;
      case 'discard-cost':
        addLog(state, (isPlayerSide(actorSide) ? 'You discard ' : rivalName() + ' discards ') + event.cardName + ' (cost ' + event.amount + ').', 'info');
        break;
      case 'delayed-set':
        addLog(state, (CARD_LIBRARY[event.sourceKind] ? CARD_LIBRARY[event.sourceKind].name : 'Delayed gift') + ' lands at ' + (isPlayerSide(actorSide) ? 'your' : rivalName() + "'s") + ' next turn for ' + event.amount + '.', 'info');
        break;
      case 'reflected':
        addLog(state, 'Counterwave bites back for ' + event.amount + '!', 'info');
        break;
      case 'burn-applied':
        addLog(state, (isPlayerSide(foeSide) ? 'You are' : rivalName() + ' is') + ' Burning ' + event.burnTotal + '.', 'bad');
        playSound('burn');
        break;
      case 'self-burned':
        floatOver(isPlayerSide(actorSide) ? els.playerPortrait : els.rivalPortrait, 'BURNING +' + event.amount, 'bad');
        addLog(state, (isPlayerSide(actorSide) ? 'You burn' : rivalName() + ' burns') + ' yourself — Burning ' + event.burnTotal + '.', 'bad');
        playSound('burn');
        break;
      case 'weak-applied':
        addLog(state, (isPlayerSide(foeSide) ? 'Your' : rivalName() + "'s") + ' next hit is weakened (' + event.amount + ' stack' + (event.amount === 1 ? '' : 's') + ').', 'info');
        break;
      case 'weakened':
        floatOver(isPlayerSide(actorSide) ? els.playerPortrait : els.rivalPortrait, '-' + event.amount + ' WEAK', 'shield');
        addLog(state, (isPlayerSide(actorSide) ? 'Your' : rivalName() + "'s") + ' hit is weakened by ' + event.amount + '!', 'info');
        break;
      case 'shield':
        addLog(state, (isPlayerSide(actorSide) ? 'You gain ' : rivalName() + ' gains ') + event.amount + ' shield.', 'info');
        playSound('shield');
        break;
      case 'heal':
        if (event.amount > 0) {
          floatOver(isPlayerSide(actorSide) ? els.playerPortrait : els.rivalPortrait, '+' + event.amount, 'good');
          burstAt(isPlayerSide(actorSide) ? els.playerPortrait : els.rivalPortrait, { good: true, element: CARD_LIBRARY[event.sourceKind]?.element });
          playSound('heal');
          addLog(state, (isPlayerSide(actorSide) ? 'You heal ' : rivalName() + ' heals ') + event.amount + '.', 'good');
        }
        break;
      case 'cleansed':
        addLog(state, (isPlayerSide(actorSide) ? 'Your' : rivalName() + "'s") + ' Burning is cleansed!', 'good');
        break;
      case 'kindled':
        addLog(state, (isPlayerSide(actorSide) ? 'Your' : rivalName() + "'s") + ' next Flame is kindled — free and +3!', 'info');
        break;
      case 'veiled':
        addLog(state, (isPlayerSide(actorSide) ? 'Your' : rivalName() + "'s") + ' next Flame is veiled — +2!', 'info');
        playSound('shield');
        break;
      case 'gale':
        addLog(state, (isPlayerSide(actorSide) ? 'You ride' : rivalName() + ' rides') + ' a Gale Step (+1 energy)!', toneFor(actorSide));
        playSound('draw');
        break;
      case 'sunfall-ready':
        addLog(state, 'Sun Charge full — Sunfall Sigil is ready!', 'good');
        playSound('heal');
        break;
      case 'hero-power':
        addLog(state, (isPlayerSide(actorSide) ? 'You loose ' : rivalName() + ' looses ') + 'Spark Lance!', toneFor(actorSide));
        playSound('burn');
        break;
      case 'returned':
        addLog(state, 'Rekindle returns ' + event.cardName + ' to hand!', toneFor(actorSide));
        break;
      case 'exhaust-returned':
        addLog(state, exhaustReturnLine(event.cardName), toneFor(actorSide));
        playSound('return');
        break;
      case 'retain-set':
        addLog(state, 'Rootanchor sets roots — 2 cards will be retained.', toneFor(actorSide));
        playSound('retain');
        break;
      case 'rewoven':
        addLog(state, reweaveLine(event.cardName), toneFor(actorSide));
        playSound('weave');
        break;
      case 'dredged':
        addLog(state, dredgeLine(event.cardName), toneFor(actorSide));
        playSound('dredge');
        break;
      case 'undertow':
        addLog(state, undertowLine(), toneFor(actorSide));
        playSound('undertow');
        break;
      case 'exhaust-bloom':
        addLog(state, exhaustBloomLine(event.amount), toneFor(actorSide));
        playSound('bloom');
        break;
      case 'shield-bloom':
        addLog(state, shieldBloomLine(event.amount), toneFor(actorSide));
        playSound('rampart');
        break;
      case 'attuned':
        addLog(state, attuneLine(), toneFor(actorSide));
        playSound('attune');
        break;
      case 'feast-bloom':
        addLog(state, feastBloomLine(event.amount), toneFor(actorSide));
        playSound('feast');
        break;
      case 'thorn-bloom':
        addLog(state, thornWallLine(event.amount), toneFor(actorSide));
        playSound('bulwark');
        break;
      case 'ashen-ward':
        addLog(state, ashenWardLine(event.amount), toneFor(actorSide));
        playSound('ashenward');
        break;
      case 'sun-ward':
        addLog(state, sunWardLine(event.amount), toneFor(actorSide));
        playSound('sunward');
        break;
      case 'shield-mend':
        addLog(state, wardMendLine(event.amount), toneFor(actorSide));
        playSound('wardmend');
        break;
      case 'pyre-ward':
        addLog(state, pyreWardLine(event.amount), toneFor(actorSide));
        playSound('pyreward');
        break;
      case 'prism-bloom':
        addLog(state, prismBloomLine(event.amount), toneFor(actorSide));
        playSound('prism');
        break;
      case 'pact':
        floatOver(isPlayerSide(actorSide) ? els.playerPortrait : els.rivalPortrait, '-' + event.amount, 'bad');
        addLog(state, (isPlayerSide(actorSide) ? 'You pay' : rivalName() + ' pays') + ' 3 HP for power!', toneFor(actorSide));
        break;
      case 'snuffed':
        addLog(state, (isPlayerSide(actorSide) ? 'You snuff' : rivalName() + ' snuffs') + ' a layer of Burning!', toneFor(actorSide));
        break;
      case 'shield-stripped':
        if (event.amount > 0) {
          addLog(state, (isPlayerSide(actorSide) ? 'You strip' : rivalName() + ' strips') + ' ' + event.amount + ' shield!', toneFor(actorSide));
        }
        break;
      case 'thorns':
        floatOver(isPlayerSide(actorSide) ? els.playerPortrait : els.rivalPortrait, '-' + event.amount + ' THORNS', 'bad');
        burstAt(isPlayerSide(actorSide) ? els.playerPortrait : els.rivalPortrait, { element: 'grove' });
        playSound('thorns');
        addLog(state, 'Thornwick bites back for ' + event.amount + '!', 'info');
        break;
      case 'thorns-set':
        addLog(state, (isPlayerSide(actorSide) ? 'You grow' : rivalName() + ' grows') + ' Thorns ' + event.amount + '!', toneFor(actorSide));
        playSound('shield');
        break;
      case 'syphon':
        if (event.amount > 0) {
          addLog(state, (isPlayerSide(actorSide) ? 'You syphon' : rivalName() + ' syphons') + ' ' + event.amount + ' shield away!', toneFor(actorSide));
          playSound('steal');
        }
        break;
      case 'advantage': {
        const cap = (word) => word.charAt(0).toUpperCase() + word.slice(1);
        addLog(state, cap(event.element) + ' beats ' + cap(event.vs) + ' — advantage!', 'good');
        break;
      }
      case 'draw':
        if (event.amount > 0) playSound('draw');
        break;
      default:
        break;
    }
  }
}

function describeBurnTick(side, events) {
  for (const event of events) {
    if (event.type === 'feast') {
      floatOver(els.rivalPortrait, '+1 ENERGY · +1 CARD', 'shield');
      addLog(state, rivalName() + ' feasts — +1 energy and +1 card this turn.', 'rival');
      continue;
    }
    if (event.type === 'surge') {
      floatOver(els.rivalPortrait, '+1 ENERGY', 'shield');
      addLog(state, rivalName() + ' surges — +1 energy this turn.', 'rival');
      continue;
    }
    if (event.type === 'smolder') {
      floatOver(els.playerPortrait, 'BURNING +1', 'bad');
      addLog(state, rivalName() + ' smolders — you gain Burning 1.', 'rival');
      continue;
    }
    if (event.type === 'ember-debt') {
      floatOver(els.playerPortrait, 'EMBER DEBT +1 ENERGY · BURNING', 'bad');
      addLog(state, 'Ember Debt: +1 energy, and the debt burns you for 1 next turn.', 'bad');
      continue;
    }
    if (event.type === 'iron-tithe') {
      floatOver(els.playerPortrait, 'IRON TITHE +1 ENERGY', 'shield');
      addLog(state, 'Iron Tithe: +1 energy this turn.', 'player');
      continue;
    }
    if (event.type === 'sun-tithe') {
      floatOver(els.playerPortrait, 'SUN TITHE +1 ENERGY · SUN −1', 'shield');
      addLog(state, 'Sun Tithe: +1 energy, but your Sun Charge fades.', 'player');
      continue;
    }
    if (event.type === 'enrage') {
      floatOver(els.rivalPortrait, 'ENRAGED +1 ENERGY', 'bad');
      addLog(state, rivalName() + ' is ENRAGED below half HP — +1 energy this turn.', 'rival');
      continue;
    }
    if (event.type === 'mirror') {
      floatOver(els.rivalPortrait, 'MIRROR +1 ENERGY · +2 SHIELD', 'shield');
      addLog(state, rivalName() + ' mirrors your last element — +1 energy and +2 shield.', 'rival');
      continue;
    }
    if (event.type === 'drainward') {
      floatOver(els.rivalPortrait, 'DRAINED ' + event.amount, 'shield');
      playSound('drainward');
      addLog(state, rivalName() + ' drains ' + event.amount + ' shield into her guard.', 'rival');
      continue;
    }
    if (event.type === 'greedy-ward') {
      floatOver(els.rivalPortrait, 'GEARS +2 SHIELD', 'shield');
      playSound('shield');
      addLog(state, rivalName() + "'s gears grind — +2 shield.", 'rival');
      continue;
    }
    if (event.type === 'mantle') {
      floatOver(els.rivalPortrait, 'MANTLE +4 SHIELD', 'shield');
      playSound('mantle');
      addLog(state, rivalName() + "'s mantle rises — +4 shield.", 'rival');
      continue;
    }
    if (event.type === 'boss-echo') {
      if (event.hpDamage > 0) floatOver(els.playerPortrait, '-' + event.hpDamage + ' ECHO', 'bad');
      playSound('echo');
      addLog(state, rivalName() + ' echoes your last turn for ' + event.amount + (event.blocked > 0 ? ' (' + event.blocked + ' blocked)' : '') + '.', 'rival');
      continue;
    }
    if (event.type === 'tithe') {
      floatOver(els.playerPortrait, '-' + event.amount + ' TITHE', 'bad');
      playSound('tithe');
      addLog(state, rivalName() + ' collects the tithe — you lose ' + event.amount + ' HP.', 'rival');
      continue;
    }
    if (event.type === 'retained') {
      addLog(state, retainLine(event.amount), 'player');
      continue;
    }
    if (event.type === 'frostbite') {
      floatOver(els.playerPortrait, 'FROSTBITE −1 ENERGY', 'bad');
      playSound('frostbite');
      addLog(state, rivalName() + ' frostbites — your turn starts 1 energy colder.', 'rival');
      continue;
    }
    if (event.type === 'hush') {
      floatOver(els.playerPortrait, 'HUSH −' + event.amount + ' SHIELD', 'bad');
      playSound('hush');
      addLog(state, rivalName() + ' hushes — your ' + event.amount + ' shield falls silent.' + (event.bonus > 0 ? ' It bites ' + event.bonus + ' HP!' : ''), 'rival');
      continue;
    }
    if (event.type === 'pale-tithe') {
      floatOver(els.playerPortrait, 'PALE TITHE +1 ENERGY', 'shield');
      addLog(state, 'Pale Tithe: +1 energy this turn.', 'player');
      continue;
    }
    if (event.type === 'iron-discard') {
      floatOver(els.playerPortrait, 'IRON DISCARD +1 ENERGY', 'shield');
      addLog(state, 'Iron Discard: +1 energy, but your opening draw is 1 less.', 'player');
      continue;
    }
    if (event.type === 'burn-tithe') {
      floatOver(els.playerPortrait, 'BURN TITHE +1 ENERGY', 'shield');
      addLog(state, 'Burn Tithe: +1 energy, but your Burning ticks 1 harder.', 'player');
      continue;
    }
    if (event.type === 'slow-tithe') {
      floatOver(els.playerPortrait, 'SLOW TITHE +1 ENERGY', 'shield');
      addLog(state, 'Slow Tithe: +1 energy, but your first card costs +1 each turn.', 'player');
      continue;
    }
    if (event.type === 'briar-tithe') {
      floatOver(els.playerPortrait, 'BRIAR TITHE +1 ENERGY', 'shield');
      addLog(state, 'Briar Tithe: +1 energy, but your Thorns grow 1 less.', 'player');
      continue;
    }
    if (event.type === 'dim-tithe') {
      floatOver(els.playerPortrait, 'DIM TITHE +1 ENERGY', 'shield');
      addLog(state, 'Dim Tithe: +1 energy, but your hits deal 1 less.', 'player');
      continue;
    }
    if (event.type === 'mend-tithe') {
      floatOver(els.playerPortrait, 'MEND TITHE +1 ENERGY', 'shield');
      addLog(state, 'Mend Tithe: +1 energy, but your heals are 1 less.', 'player');
      continue;
    }
    if (event.type === 'thorn-tithe') {
      floatOver(els.playerPortrait, 'THORN TITHE +1 ENERGY', 'shield');
      addLog(state, 'Thorn Tithe: +1 energy, but your Thorns bite 1 less.', 'player');
      continue;
    }
    if (event.type === 'delayed-weak') {
      const foePortrait = isPlayerSide(side) ? els.rivalPortrait : els.playerPortrait;
      floatOver(foePortrait, 'WEAKENED −3', 'shield');
      addLog(state, delayedGiftLine('weak', event.amount), 'info');
      continue;
    }
    if (event.type === 'delayed-burn') {
      const foePortrait = isPlayerSide(side) ? els.rivalPortrait : els.playerPortrait;
      floatOver(foePortrait, 'BURNING +' + event.amount, 'bad');
      playSound('burn');
      addLog(state, delayedGiftLine('burn', event.amount), 'bad');
      continue;
    }
    if (event.type === 'delayed-thorns') {
      floatOver(isPlayerSide(side) ? els.playerPortrait : els.rivalPortrait, '+' + event.amount + ' THORNS', 'shield');
      addLog(state, delayedGiftLine('thorns', event.amount), 'good');
      continue;
    }
    if (event.type === 'delayed-energy') {
      floatOver(isPlayerSide(side) ? els.playerPortrait : els.rivalPortrait, '+1 ENERGY (BANKED)', 'shield');
      addLog(state, (isPlayerSide(side) ? 'Your banked spark pays out: +1 energy.' : rivalName() + "'s banked spark pays out: +1 energy."), 'info');
      continue;
    }
    if (event.type === 'delayed-heal') {
      if (event.amount > 0) floatOver(isPlayerSide(side) ? els.playerPortrait : els.rivalPortrait, '+' + event.amount, 'good');
      addLog(state, (isPlayerSide(side) ? 'You heal ' : rivalName() + ' heals ') + event.amount + ' (delayed).', 'good');
      continue;
    }
    if (event.type === 'delayed-shield') {
      floatOver(isPlayerSide(side) ? els.playerPortrait : els.rivalPortrait, '+' + event.amount + ' SHIELD', 'shield');
      addLog(state, (isPlayerSide(side) ? 'You gain ' : rivalName() + ' gains ') + event.amount + ' shield (delayed).', 'info');
      continue;
    }
    if (event.type === 'delayed-damage') {
      const foePortrait = isPlayerSide(side) ? els.rivalPortrait : els.playerPortrait;
      if (event.hpDamage > 0) floatOver(foePortrait, '-' + event.hpDamage, 'bad');
      addLog(state, (CARD_LIBRARY[event.sourceKind] ? CARD_LIBRARY[event.sourceKind].name : 'Slow Ember') + ' lands for ' + event.amount + (event.blocked > 0 ? ' (' + event.blocked + ' blocked)' : '') + '.', 'bad');
      continue;
    }
    if (event.type !== 'burn-tick') continue;
    floatOver(isPlayerSide(side) ? els.playerPortrait : els.rivalPortrait, '-' + event.amount, 'bad');
    shakeElement(isPlayerSide(side) ? els.playerPortrait : els.rivalPortrait);
    playSound('burn');
    addLog(state, (isPlayerSide(side) ? 'You burn' : rivalName() + ' burns') + ' for ' + event.amount + '.', 'bad');
  }
}

async function finishDuel() {
  if (finishing) return;
  const generation = duelGeneration;
  finishing = true;
  clearDuelSave();
  ui.busy = false;
  ui.mulligan = null;
  ui.discardArmed = false;
  clearTurnTimer();
  const career = loadCareer();
  career.duels += 1;
  if (state.winner === state.player) {
    career.wins += 1;
    // Challenge-seed win (round 64): counts only at a ?seed= table.
    if (challengeSeed > 0) career.seededWins = (career.seededWins || 0) + 1;
    if (ui.dailyActive) career.daily[new Date().toISOString().slice(0, 10)] = true;
    if (ui.mode === 'ladder' && ui.ladderStage === RIVAL_PERSONAS.length - 1) {
      career.ladderClears += 1;
      career.bestAscensionClear = Math.max(career.bestAscensionClear || 0, ui.ascension || 0);
    }
    if (ui.mode === 'ladder' && loopBossForStage(ui.ladderStage, RIVAL_PERSONAS.length)) {
      career.bossWins = (career.bossWins || 0) + 1;
      const bossWonDef = loopBossForStage(ui.ladderStage, RIVAL_PERSONAS.length);
      if (bossWonDef) {
        if (!career.bossWinsById || typeof career.bossWinsById !== 'object') career.bossWinsById = {};
        career.bossWinsById[bossWonDef.id] = (career.bossWinsById[bossWonDef.id] || 0) + 1;
      }
    }
    if (ui.mode === 'ladder') {
      career.bestLadder = Math.max(career.bestLadder || 0, ui.ladderStage + 1);
      const sparkId = RIVAL_PERSONAS[ui.currentPersonaIdx] && RIVAL_PERSONAS[ui.currentPersonaIdx].id;
      if (sparkId && Array.isArray(career.sparks) && !career.sparks.includes(sparkId)) career.sparks.push(sparkId);
      // Per-warden wins (round 59): boss-stage victories credit the
      // bossWins counter above, not a warden — only real warden falls count.
      if (sparkId && !loopBossForStage(ui.ladderStage, RIVAL_PERSONAS.length)) {
        if (!career.wardenWins || typeof career.wardenWins !== 'object') career.wardenWins = {};
        career.wardenWins[sparkId] = (career.wardenWins[sparkId] || 0) + 1;
      }
    }
  }
  saveCareer(career);
  if (ui.mode === 'ladder' && state.winner === state.player) {
    const nextStage = ui.ladderStage + 1;
    ui.runSnapshot = {
      ladderStage: nextStage,
      personaIdx: nextStage,
      hp: Math.ceil(state.player.maxHp * 0.6),
      maxHp: state.player.maxHp,
      cards: collectPlayerCards(),
      relics: [...state.player.relics],
      ascension: ui.ascension || 0,
      difficulty: ui.difficulty,
    };
    autosaveRun();
  } else if (ui.mode === 'ladder') {
    clearRunSave();
  }
  refreshCareerLine();
  refreshDailyButton();
  refreshContinueButton();
  refreshDuelContinueButton();
  refresh();
  await sleep(850);
  if (generation !== duelGeneration) return;
  renderEndOverlay(els, state, challengeSeed);
  els.endScreen.hidden = false;
  if (state.winner === state.player) {
    playSound('win');
    spawnEmbers(endEmbers, 46, false);
    addLog(state, 'Victory! ' + rivalName() + ' is beaten.', 'good');
  } else {
    playSound('lose');
    spawnEmbers(endEmbers, 0, false);
    addLog(state, 'Defeat. ' + rivalName() + ' wins this duel.', 'bad');
  }
  if (ui.mode === 'ladder' && state.winner === state.player) {
    if (ui.ladderStage < RIVAL_PERSONAS.length - 1) {
      ui.ladderContinue = true;
      const next = RIVAL_PERSONAS[ui.ladderStage + 1];
      els.againBtn.textContent = 'Face ' + next.name;
      els.endSub.textContent = rivalName() + ' falls! ' + sparkForPersona(state.rivalPersonaId) + ' claimed. ' + storyVictoryForStage(ui.ladderStage, RIVAL_PERSONAS.length) + ' Next: ' + next.name + ' (60% HP).';
    } else {
      ui.ladderContinue = true;
      const bossDef = loopBossForStage(ui.ladderStage, RIVAL_PERSONAS.length);
      if (bossDef) {
        const next = RIVAL_PERSONAS[(ui.ladderStage + 1) % RIVAL_PERSONAS.length];
        els.againBtn.textContent = 'Face ' + next.name;
        els.endSub.textContent = rivalName() + ' falls! ' + storyVictoryForStage(ui.ladderStage, RIVAL_PERSONAS.length) + ' Pick a boss relic, then a mutator. Next: ' + next.name + '.';
        const bossChoices = pickBossRelicChoices(state, state.player);
        if (bossChoices.length > 0) {
          ui.bossRelicPending = true;
          ui.relicChoices = bossChoices;
          if (els.relicSub) els.relicSub.textContent = 'A loop boss falls — take one boss relic for the rest of the Gauntlet.';
        } else {
          const mutators = pickMutatorChoices(state, state.player);
          if (mutators.length > 0) {
            ui.mutatorPending = true;
            ui.relicChoices = mutators;
            if (els.relicSub) els.relicSub.textContent = 'The Gauntlet shifts — choose a loop mutator for the rest of the run.';
          }
        }
      } else if (ui.ladderStage === RIVAL_PERSONAS.length - 1) {
        els.againBtn.textContent = 'Endless gauntlet…';
        els.endSub.textContent = 'Emberheart blazes! Gauntlet loops — stronger each time.';
      } else {
        // Gauntlet loop rival (round 57 fix): name the next fall like
        // the ladder branch, instead of the ladder-clear text.
        const next = RIVAL_PERSONAS[(ui.ladderStage + 1) % RIVAL_PERSONAS.length];
        els.againBtn.textContent = 'Face ' + next.name;
        els.endSub.textContent = rivalName() + ' falls! ' + storyVictoryForStage(ui.ladderStage, RIVAL_PERSONAS.length) + ' Next: ' + next.name + '.';
      }
    }
    // Elite spoils (round 57): a beaten elite fall drafts a normal
    // relic on the end screen (pickRelic appends it to the run save).
    if (isEliteStage(ui.ladderStage, RIVAL_PERSONAS.length) && !ui.relicChoices) {
      const spoils = pickRelicChoices(state, state.player);
      if (spoils.length > 0) {
        ui.relicChoices = spoils;
        if (els.relicSub) els.relicSub.textContent = 'Elite spoils — take a relic with you.';
        els.endSub.textContent += ' Elite spoils: take a relic.';
      }
    }
  } else if (ui.mode === 'ladder') {
    els.endSub.textContent = 'Ladder over: ' + ui.ladderStage + ' down. Fell to ' + rivalName() + '.';
  }
  refresh();
}

function waitForRewardPick() {
  return new Promise((resolve) => {
    rewardResolve = resolve;
  });
}

let relicResolve = null;

function waitForRelicPick() {
  return new Promise((resolve) => {
    relicResolve = resolve;
  });
}

function pickRelic(relicId) {
  if (!ui.relicChoices || !ui.relicChoices.includes(relicId)) return;
  const wasBossRelic = ui.bossRelicPending;
  const wasMutator = ui.mutatorPending;
  const def = applyRelic(state.player, relicId);
  ui.relicChoices = null;
  if (def && ui.runSnapshot && !ui.runSnapshot.relics.includes(relicId)) ui.runSnapshot.relics.push(relicId);
  if (def) autosaveRun();
  if (def && wasBossRelic) {
    ui.bossRelicPending = false;
    // Chain straight into the loop-mutator draft (round 39).
    const mutators = pickMutatorChoices(state, state.player);
    if (mutators.length > 0) {
      ui.relicChoices = mutators;
      ui.mutatorPending = true;
      if (els.relicSub) els.relicSub.textContent = 'The Gauntlet shifts — choose a loop mutator for the rest of the run.';
      addLog(state, 'You take the boss relic ' + def.name + '! The Gauntlet shifts — choose a mutator.', 'good');
      playSound('relic');
      refresh();
      return;
    }
  }
  if (def && wasMutator) ui.mutatorPending = false;
  if (def) addLog(state, 'You take the relic ' + def.name + '!', 'good');
  playSound(wasBossRelic ? 'relic' : 'draw');
  refresh();
  if (relicResolve) {
    const resolve = relicResolve;
    relicResolve = null;
    resolve();
  }
}

function pickReward(kind) {
  if (!ui.rewardChoices || !ui.rewardChoices.includes(kind)) return;
  const card = applyDraftChoice(state.player, kind);
  ui.rewardChoices = null;
  if (ui.runSnapshot) {
    ui.runSnapshot.cards.push({ kind: card.kind, foil: true });
    autosaveRun();
  }
  addLog(state, 'You draft ' + card.name + ' onto your deck.', 'good');
  playSound('draw');
  refresh();
  if (rewardResolve) {
    const resolve = rewardResolve;
    rewardResolve = null;
    resolve();
  }
}

// Undo: JSON snapshot taken before each player play (functions such as
// the rng are dropped by stringify and reattached on restore). One step
// only, and only on the player's own turn.
function snapshotState() {
  // Round 52: the undo snapshot also carries the rng stream position,
  // so taking a play back restores the exact draw sequence too.
  return JSON.stringify({ ...state, _rngState: rngStateOf(state.rng, state.seed) });
}

function undoLastAction() {
  if (!ui.started || ui.busy || ui.paused || ui.detail || state.over || state.turn !== 'player' || !ui.undoSnapshot) return;
  const saved = ui.undoSnapshot;
  ui.undoSnapshot = null;
  const restored = JSON.parse(saved);
  const undoRngState = restored._rngState;
  delete restored._rngState;
  const undoRng = Number.isFinite(undoRngState) ? makeRng(restored.seed, undoRngState) : state.rng;
  restored.rng = undoRng;
  restored.player.rng = undoRng;
  restored.rival.rng = undoRng;
  state = restored;
  if (ui.undoMeta && typeof ui.undoMeta.discardUsed === 'boolean') ui.discardUsed = ui.undoMeta.discardUsed;
  ui.undoMeta = null;
  ui.playerPlayedDisplay = [...state.player.ctx.played];
  addLog(state, 'You take back that play.', 'info');
  playSound('draw');
  refresh();
}

// Mulligan: once per duel, before the first play, mark up to
// MULLIGAN_LIMIT hand cards and redraw them (marked cards go to the
// bottom of the deck — drawCards pops from the top). While active,
// card picks toggle marks instead of playing (see playPlayerCard).
function toggleMulliganPick(cardUid) {
  if (!ui.mulligan) return;
  const card = state.player.hand.find((held) => held.uid === cardUid);
  if (!card) return;
  if (ui.mulligan.picks.has(cardUid)) ui.mulligan.picks.delete(cardUid);
  else if (ui.mulligan.picks.size < MULLIGAN_LIMIT) ui.mulligan.picks.add(cardUid);
  else {
    shakeElement(els.playerHand);
    return;
  }
  // Toggle the mark in place: rebuilding the hand here would replay
  // every card's deal-in animation. renderAll re-applies the class
  // from ui.mulligan whenever the hand does rebuild for other reasons.
  const el = els.playerHand.querySelector('[data-card-uid="' + cardUid + '"]');
  if (el) el.classList.toggle('mulligan-picked', ui.mulligan.picks.has(cardUid));
  playSound('draw');
  refresh();
}

function keepMulliganHand() {
  if (!ui.mulligan) return;
  ui.mulligan = null;
  playSound('draw');
  refresh();
  autosaveDuel();
}

function confirmMulligan() {
  if (!ui.mulligan) return;
  const picked = state.player.hand.filter((held) => ui.mulligan.picks.has(held.uid));
  ui.mulligan = null;
  if (picked.length === 0) {
    refresh();
    return;
  }
  const pickedUids = new Set(picked.map((held) => held.uid));
  state.player.hand = state.player.hand.filter((held) => !pickedUids.has(held.uid));
  for (const card of picked) state.player.deck.unshift(card);
  drawCards(state.player, picked.length);
  addLog(state, 'You mulligan ' + picked.length + (picked.length === 1 ? ' card' : ' cards') + ' away.', 'info');
  playSound('draw');
  refresh();
  autosaveDuel();
}

// Discard-to-draw: once per turn, arm with the Discard button or D,
// then click a hand card to swap it for a drawn card. The discard
// snapshot makes the swap undoable like a play (undoMeta restores the
// per-turn used flag so undo does not refund or burn it wrongly).
function toggleDiscardMode() {
  if (ui.discardArmed) {
    ui.discardArmed = false;
    playSound('draw');
    refresh();
    return;
  }
  if (!ui.started || ui.busy || ui.paused || ui.detail || state.over || state.turn !== 'player' || ui.mulligan || ui.discardUsed) return;
  if (ui.rewardChoices || ui.relicChoices || ui.shopChoices || ui.pruneChoices || ui.fuseChoices || ui.upgradeChoices) return;
  if (state.player.hand.length === 0) return;
  ui.discardArmed = true;
  playSound('draw');
  refresh();
}

function discardHandCard(cardUid) {
  if (!ui.discardArmed) return;
  const index = state.player.hand.findIndex((held) => held.uid === cardUid);
  if (index === -1) return;
  const before = snapshotState();
  const [card] = state.player.hand.splice(index, 1);
  state.player.discard.push(card);
  drawCards(state.player, 1);
  ui.discardArmed = false;
  ui.discardUsed = true;
  ui.undoSnapshot = before;
  ui.undoMeta = { discardUsed: false };
  addLog(state, 'You discard ' + card.name + ' and draw a card.', 'info');
  playSound('draw');
  refresh();
}

async function playHeroPower() {
  if (!ui.started || ui.busy || ui.paused || ui.detail || state.over || state.turn !== 'player' || ui.rewardChoices) return;
  if (ui.mulligan) ui.mulligan = null;
  ui.discardArmed = false;
  ui.discardCostUid = null;
  const before = snapshotState();
  const result = useHeroPower(state, state.player);
  if (!result.ok) {
    shakeElement(els.powerBtn);
    refresh();
    return;
  }
  ui.undoSnapshot = before;
  ui.undoMeta = { discardUsed: ui.discardUsed };
  describeEvents(state.player, state.rival, result.events);
  refresh();
  if (state.over) await finishDuel();
}

async function playPlayerCard(cardUid) {
  if (!ui.started || ui.busy || ui.paused || ui.detail || state.over || state.turn !== 'player') return;
  if (ui.mulligan) {
    toggleMulliganPick(cardUid);
    return;
  }
  if (ui.discardArmed) {
    discardHandCard(cardUid);
    return;
  }
  // Ember Cut (round 44): first click arms the discard pick (no
  // number is shown until a specific card is chosen — render shows
  // CUT badges per candidate); clicking a hand card then plays it
  // discarding that card, clicking Ember Cut again cancels.
  let discardUid = null;
  if (ui.discardCostUid) {
    if (cardUid === ui.discardCostUid) {
      ui.discardCostUid = null;
      refresh();
      return;
    }
    discardUid = cardUid;
    cardUid = ui.discardCostUid;
    ui.discardCostUid = null;
  } else {
    const held = state.player.hand.find((heldCard) => heldCard.uid === cardUid);
    if (held && (held.kind === 'emberCut' || held.kind === 'titheCut')) {
      if (!state.player.hand.some((other) => other.uid !== cardUid)) {
        shakeElement(els.playerHand);
        addLog(state, held.name + ' needs another card to discard.', 'bad');
        refresh();
        return;
      }
      if (!canPlayCard(state, state.player, held)) {
        shakeElement(els.playerHand);
        addLog(state, 'Not enough energy for that card.', 'bad');
        refresh();
        return;
      }
      ui.discardCostUid = cardUid;
      addLog(state, held.name + ': pick a card to discard (click it again to cancel).', 'info');
      refresh();
      return;
    }
  }
  ui.hoverCardUid = null;
  const before = snapshotState();
  const result = playCard(state, state.player, cardUid, discardUid);
  if (!result.ok) {
    shakeElement(els.playerHand);
    addLog(state, result.reason === 'needs-discard' ? 'That cut needs another card to discard.' : 'Not enough energy for that card.', 'bad');
    refresh();
    return;
  }
  ui.undoSnapshot = before;
  ui.undoMeta = { discardUsed: ui.discardUsed };
  ui.playerPlayedDisplay = [...state.player.ctx.played];
  describeEvents(state.player, state.rival, result.events);
  refresh();
  if (state.over) await finishDuel();
}

async function runRivalTurn() {
  const generation = duelGeneration;
  const isStale = () => generation !== duelGeneration;
  ui.busy = true;
  ui.rivalPlayedDisplay = [];
  state.turn = 'rival';
  addLog(state, rivalName() + "'s turn.", 'rival');
  addLog(state, rivalTaunt(state), 'rival');
  refresh();
  await sleep(520);
  if (isStale()) return;

  const burnEvents = beginTurn(state, state.rival);
  describeBurnTick(state.rival, burnEvents);
  refresh();
  if (state.over) {
    await finishDuel();
    return;
  }
  await sleep(620);
  if (isStale()) return;

  for (let step = 0; step < 8 && !state.over; step++) {
    const chosen = pickNextRivalCard(state);
    if (!chosen) break;
    const result = playCard(state, state.rival, chosen.uid);
    if (!result.ok) break;
    ui.rivalPlayedDisplay = [...state.rival.ctx.played];
    describeEvents(state.rival, state.player, result.events);
    refresh();
    await sleep(800);
    if (isStale()) return;
  }
  if (state.over) {
    await finishDuel();
    return;
  }

  if (state.rival.energy >= 2 && !state.rival.powerUsed) {
    const powerResult = useHeroPower(state, state.rival);
    if (powerResult.ok) {
      describeEvents(state.rival, state.player, powerResult.events);
      refresh();
      await sleep(700);
      if (isStale()) return;
      if (state.over) {
        await finishDuel();
        return;
      }
    }
  }

  endTurn(state.rival);
  const rivalDraft = applyDraftChoice(state.rival, draftChoices(state, ['dullmist', 'emberCut', 'titheCut', 'rootcall', 'rootanchor', 'reweave', 'dredge', 'undertow'])[0]);
  addLog(state, rivalName() + ' drafts ' + rivalDraft.name + '.', 'rival');
  state.round += 1;
  const newLocation = rollLocation(state);
  addLog(state, 'The table shifts: ' + newLocation.name + ' — ' + newLocation.text, 'info');
  ui.rewardChoices = draftChoices(state);
  addLog(state, 'Draft a card onto your deck.', 'info');
  refresh();
  await waitForRewardPick();
  if (isStale()) return;
  // Every second round the table offers relics: the rival takes one
  // unseen, then the player picks from two.
  if (state.round % 2 === 0) {
    const rivalRelicId = pickRelicChoices(state, state.rival)[0];
    if (rivalRelicId) {
      const rivalRelic = applyRelic(state.rival, rivalRelicId);
      if (rivalRelic) addLog(state, rivalName() + ' gains the relic ' + rivalRelic.name + '.', 'rival');
    }
    ui.relicChoices = pickRelicChoices(state, state.player);
    if (els.relicSub) els.relicSub.textContent = 'A spark of the table’s power — yours for the rest of the duel. Your rival takes one too.';
    if (ui.relicChoices.length > 0) {
      addLog(state, 'Choose a relic.', 'info');
      refresh();
      await waitForRelicPick();
      if (isStale()) return;
    }
  }
  state.turn = 'player';
  const playerBurnEvents = beginTurn(state, state.player);
  ui.playerPlayedDisplay = [];
  describeBurnTick(state.player, playerBurnEvents);
  ui.busy = false;
  refresh();
  ui.discardUsed = false;
  autosaveDuel();
  addLog(state, 'Round ' + state.round + ' — your turn.', 'player');
  refresh();
  startTurnTimer();
  if (state.over) await finishDuel();
}

async function endPlayerTurn() {
  if (!ui.started || ui.busy || ui.paused || ui.detail || state.over || state.turn !== 'player') return;
  ui.mulligan = null;
  ui.discardArmed = false;
  ui.discardCostUid = null;
  clearTurnTimer();
  ui.undoSnapshot = null;
  ui.undoMeta = null;
  const generation = duelGeneration;
  addLog(state, 'You end your turn.', 'player');
  endTurn(state.player);
  refresh();
  await sleep(420);
  if (generation !== duelGeneration) return;
  await runRivalTurn();
}

function freshSeed() {
  if (shotMode) return shotSeed;
  // Challenge chain (round 64): startDuel bumps duelStarts after the
  // seed is picked, so fall k derives from the pre-increment index.
  if (challengeSeed > 0) return seedForFall(challengeSeed, ui.duelStarts);
  return (Date.now() % 2147483647) + 1;
}

function collectPlayerCards() {
  // Exhaust semantics (round 66): exhausted cards rejoin the
  // collection between falls, so the run save needs no exhaust
  // field — within a duel they stay out until Rootcall returns one.
  return [...state.player.deck, ...state.player.hand, ...state.player.discard, ...(state.player.exhaust || [])];
}

function shopChoiceIds() {
  const ids = ['mend', 'recruit'];
  if (pickRelicChoices(state, state.player).length > 0) ids.push('relic');
  // Pruning only pays with a deck worth thinning: offer it once the
  // carry-over holds more than a dozen cards.
  if (ui.pendingCarry && ui.pendingCarry.cards.length > 12) ids.push('prune');
  // Fuse is only offered when a recipe can actually be cooked from the
  // carry-over deck (two same-element ingredients on hand).
  if (ui.pendingCarry && fusionOptionsForDeck(ui.pendingCarry.cards).some((option) => option.available)) ids.push('fuse');
  if (ui.pendingCarry && upgradeOptionsForDeck(ui.pendingCarry.cards).length > 0) ids.push('upgrade');
  return ids;
}

function advanceLadder(carry) {
  const nextStage = ui.ladderStage + 1;
  ui.runSnapshot = {
    ladderStage: nextStage,
    personaIdx: nextStage,
    hp: carry.hp,
    maxHp: state.player.maxHp,
    cards: carry.cards,
    relics: carry.relics,
    ascension: ui.ascension || 0,
    difficulty: ui.difficulty,
  };
  autosaveRun();
  ui.shopChoices = null;
  ui.pruneChoices = null;
  ui.fuseChoices = null;
  ui.upgradeChoices = null;
  ui.pendingCarry = null;
  ui.ladderStage += 1;
  playSound('draw');
  startDuel(freshSeed(), { personaIdx: ui.ladderStage, carry });
}

function pickPrune(kind) {
  if (!ui.pruneChoices || !ui.pruneChoices.some((entry) => entry.kind === kind)) return;
  const carry = ui.pendingCarry;
  if (!carry) return;
  // Prefer dropping a plain copy: foil cards were drafted on purpose
  // and ▲ cards were upgraded on purpose.
  let index = carry.cards.findIndex((card) => card.kind === kind && !card.foil && !card.up);
  if (index === -1) index = carry.cards.findIndex((card) => card.kind === kind && !card.up);
  if (index === -1) index = carry.cards.findIndex((card) => card.kind === kind);
  if (index === -1) return;
  carry.cards.splice(index, 1);
  advanceLadder(carry);
}

// Upgrade (rounds 41/43): mark one copy ▲ hit / ◆ shield / ✚ heal
// for +1 on its primary effect. Foil copies upgrade first (the
// drafted investment), then any plain copy. Prune already prefers
// dropping non-upgraded copies, so upgraded cards survive pruning.
function pickUpgrade(kind) {
  if (!ui.upgradeChoices || !ui.upgradeChoices.some((option) => option.kind === kind)) return;
  const carry = ui.pendingCarry;
  if (!carry) return;
  // Level priority (round 51): foil level-1 to 2, foil plain to 1,
  // plain level-1 to 2, then any plain to 1.
  let index = carry.cards.findIndex((card) => card.kind === kind && card.foil && card.up && !card.up2);
  if (index === -1) index = carry.cards.findIndex((card) => card.kind === kind && card.foil && !card.up);
  if (index === -1) index = carry.cards.findIndex((card) => card.kind === kind && card.up && !card.up2);
  if (index === -1) index = carry.cards.findIndex((card) => card.kind === kind && !card.up);
  if (index === -1) return;
  if (carry.cards[index].up) carry.cards[index].up2 = true;
  else carry.cards[index].up = true;
  ui.upgradeChoices = null;
  playSound('draw');
  advanceLadder(carry);
}

function pickFuse(resultKind) {
  if (!ui.fuseChoices || !ui.fuseChoices.some((option) => option.result === resultKind && option.available)) return;
  const carry = ui.pendingCarry;
  if (!carry) return;
  const fused = fuseCardsInDeck(carry.cards, resultKind);
  if (!fused.ok) return;
  carry.cards = fused.cards;
  ui.fuseChoices = null;
  playSound('fuse');
  advanceLadder(carry);
}

function continueLadder() {
  ui.ladderContinue = false;
  els.againBtn.textContent = 'Duel again';
  els.endScreen.hidden = true;
  ui.pendingCarry = {
    cards: collectPlayerCards(),
    relics: [...state.player.relics],
    hp: Math.ceil(state.player.maxHp * 0.6),
    totals: { ...state.player.stats },
  };
  ui.runSnapshot = {
    ladderStage: ui.ladderStage + 1,
    personaIdx: ui.ladderStage + 1,
    hp: ui.pendingCarry.hp,
    maxHp: state.player.maxHp,
    cards: ui.pendingCarry.cards,
    relics: ui.pendingCarry.relics,
    ascension: ui.ascension || 0,
    difficulty: ui.difficulty,
  };
  autosaveRun();
  ui.shopChoices = shopChoiceIds();
  refresh();
}

function pickShop(shopId) {
  if (!ui.shopChoices || !ui.shopChoices.includes(shopId)) return;
  const carry = ui.pendingCarry;
  if (!carry) return;
  if (shopId === 'mend') {
    carry.hp = Math.min(state.player.maxHp, carry.hp + 12);
  } else if (shopId === 'recruit') {
    const kinds = recruitableKinds();
    const card = makeCard(kinds[Math.floor(state.rng() * kinds.length)]);
    card.foil = true;
    carry.cards.push(card);
  } else if (shopId === 'relic') {
    const rid = pickRelicChoices(state, state.player)[0];
    if (rid && applyRelic(state.player, rid)) carry.relics = [...state.player.relics];
  } else if (shopId === 'prune') {
    ui.shopChoices = null;
    ui.pruneChoices = deckKindCounts(carry.cards);
    playSound('draw');
    refresh();
    return;
  } else if (shopId === 'fuse') {
    ui.shopChoices = null;
    ui.fuseChoices = fusionOptionsForDeck(carry.cards);
    playSound('draw');
    refresh();
    return;
  } else if (shopId === 'upgrade') {
    ui.shopChoices = null;
    ui.upgradeChoices = upgradeOptionsForDeck(carry.cards);
    playSound('draw');
    refresh();
    return;
  }
  advanceLadder(carry);
}

function startDuel(seed, options) {
  const opts = options || {};
  duelGeneration += 1;
  ui.duelStarts += 1;
  // Gauntlet loops past the roster: stage 5+ cycles the personas again,
  // except every loop closes against its rotating boss (round 33).
  const stage = ui.mode === 'ladder' ? (opts.personaIdx ?? ui.personaIdx) : 0;
  const bossDef = ui.mode === 'ladder' ? loopBossForStage(stage, RIVAL_PERSONAS.length) : null;
  const cycledPersona = RIVAL_PERSONAS[((stage % RIVAL_PERSONAS.length) + RIVAL_PERSONAS.length) % RIVAL_PERSONAS.length] || RIVAL_PERSONAS[0];
  const persona = bossDef || (ui.mode === 'ladder' ? cycledPersona : RIVAL_PERSONAS[(opts.personaIdx ?? ui.personaIdx) % RIVAL_PERSONAS.length] || RIVAL_PERSONAS[0]);
  ui.currentPersonaIdx = bossDef ? RIVAL_PERSONAS.indexOf(cycledPersona) : RIVAL_PERSONAS.indexOf(persona);
  const diffs = {
    apprentice: { hp: -4, agg: -2 },
    adept: { hp: 0, agg: 0 },
    archon: { hp: 4, agg: 2 },
  };
  const diff = diffs[ui.difficulty] || diffs.adept;
  const bonus = stageRivalBonus(stage, RIVAL_PERSONAS.length);
  state = createDuel(seed, {
    rivalHp: Math.max(18, persona.hp + diff.hp + bonus.hpBonus + (ui.ascension || 0) * 4),
    aggression: persona.aggression + diff.agg + (ui.ascension || 0),
    rivalName: persona.name,
    rivalTitle: persona.title,
    personaId: persona.id,
    trait: persona.trait,
  });
  const stageNotes = [];
  // Crowned boss keeps exactly its two createDuel relics (round 33).
  if (!bossDef || bossDef.trait !== 'crowned') {
    for (let i = 0; i < stage && state.rival.relics.length < 3; i++) {
      const rid = pickRelicChoices(state, state.rival)[0];
      if (rid) {
        const def = applyRelic(state.rival, rid);
        if (def) stageNotes.push(state.rivalName + ' brings the relic ' + def.name + ' to the ladder.');
      }
    }
  }
  if (bonus.isBoss) stageNotes.push(state.rivalName + ' fights as the loop BOSS (+8 HP): ' + persona.blurb + '. Victory drafts a boss relic.');
  if (bonus.isElite && !bossDef) stageNotes.push(state.rivalName + ': ' + eliteStageLine(stage, RIVAL_PERSONAS.length));
  if (challengeSeed > 0 && !opts.daily) stageNotes.push(seededLine(seed));
  if (ui.mode === 'ladder') {
    const chapter = bossDef ? bossChapterForStage(stage, RIVAL_PERSONAS.length) : chapterForStage(stage, RIVAL_PERSONAS.length);
    if (chapter) stageNotes.push(chapter.title + ' — ' + chapter.text);
  }
  ui.dailyActive = Boolean(opts.daily);
  ui.tipsActive = loadCareer().duels === 0 || params.get('coach') === '1';
  if (opts.carry) {
    const carried = [...opts.carry.cards, ...state.player.hand];
    state.player.hand = [];
    state.player.discard = [];
    state.player.deck = shuffleWithRng(carried, state.rng);
    drawCards(state.player, 4);
    state.player.relics = [...opts.carry.relics];
    state.player.hp = Math.min(state.player.maxHp, opts.carry.hp);
    const totals = opts.carry.totals || {};
    state.player.stats = {
      ...state.player.stats,
      damageDealt: totals.damageDealt || 0,
      cardsPlayed: totals.cardsPlayed || 0,
      healsUsed: totals.healsUsed || 0,
      advantages: totals.advantages || 0,
      bestTurnCards: Math.max(state.player.stats.bestTurnCards, totals.bestTurnCards || 0),
    };
  }
  // First-duel lesson (skipped for the seeded Daily and ladder carries):
  // a fixed opening hand that teaches the kindle-then-strike sequence.
  const lessonHand = ui.tipsActive && !opts.daily && !opts.carry;
  if (lessonHand) {
    state.player.discard.push(...state.player.hand);
    state.player.hand = ['kindling', 'emberSnap', 'stoneGuard', 'tideMend'].map((kind) => makeCard(kind));
    stageNotes.push('The Rite begins with a lesson: kindle first, then strike.');
  }
  if ((ui.ascension || 0) >= 2) {
    const ascRelic = pickRelicChoices(state, state.player)[0];
    if (ascRelic) {
      const def = applyRelic(state.player, ascRelic);
      if (def) stageNotes.push('Ascension ' + ui.ascension + ' grants you the relic ' + def.name + '.');
    }
  }
  const resonance = resonanceShield(claimedSparkCount());
  if (resonance > 0) {
    state.player.shield += resonance;
    stageNotes.push('Spark resonance: +' + resonance + ' starting shield (every 3 Sparks claimed).');
  }
  const lvlBonus = levelShieldBonus(loadCareer());
  if (lvlBonus > 0) {
    state.player.shield += lvlBonus;
    stageNotes.push('Level ' + careerLevel(loadCareer()) + ': +' + lvlBonus + ' starting shield.');
  }
  // Wardheart (round 78): the boss-relic starting shield, granted
  // next to Resonance/level at duel start (player side only —
  // boss relics never enter the rival relic pool).
  if (state.player.relics && state.player.relics.includes('wardheart')) {
    state.player.shield += 2;
    stageNotes.push('Wardheart: +2 starting shield.');
  }
  if (ui.mode === 'ladder') {
    ui.runSnapshot = {
      ladderStage: stage,
      personaIdx: stage,
      hp: state.player.hp,
      maxHp: state.player.maxHp,
      cards: collectPlayerCards(),
      relics: [...state.player.relics],
      ascension: ui.ascension || 0,
      difficulty: ui.difficulty,
    };
    autosaveRun();
  }
  ui.mulligan = (!opts.carry && !lessonHand) ? { picks: new Set() } : null;
  finishing = false;
  ui.started = true;
  ui.busy = false;
  ui.rewardChoices = null;
  ui.relicChoices = null;
  ui.shopChoices = null;
  ui.pruneChoices = null;
  ui.fuseChoices = null;
  ui.upgradeChoices = null;
  ui.bossRelicPending = false;
  ui.mutatorPending = false;
  ui.undoSnapshot = null;
  ui.undoMeta = null;
  ui.discardArmed = false;
  ui.discardUsed = false;
  ui.paused = false;
  ui.detail = null;
  ui.playerPlayedDisplay = [];
  ui.rivalPlayedDisplay = [];
  els.titleScreen.hidden = true;
  els.endScreen.hidden = true;
  els.relicScreen.hidden = true;
  if (endEmbers) endEmbers.innerHTML = '';
  els.rivalPortrait.querySelectorAll('.staged-float, .staged-burst').forEach((el) => el.remove());
  els.playerPortrait.querySelectorAll('.staged-float, .staged-burst').forEach((el) => el.remove());
  // Turn coroutines from the previous duel are abandoned: the
  // generation token makes them bail at their next await, and a
  // reward wait left pending never resolves at all.
  addLog(state, 'A new duel begins against ' + persona.name + ', ' + persona.title + '.', 'info');
  addLog(state, 'Chain elements, kindle flames, and mind the intent banner.', 'info');
  addLog(state, rivalTaunt(state), 'rival');
  if (persona.trait === 'greedy' || persona.trait === 'crowned') {
    for (const relicId of state.rival.relics) {
      const def = RELIC_LIBRARY[relicId];
      if (def) stageNotes.push(state.rivalName + ' arrives with the relic ' + def.name + '.');
    }
  }
  for (const note of stageNotes) addLog(state, note, 'rival');
  startAmbience();
  autosaveDuel();
  refresh();
  startTurnTimer();
}

function toggleHelp() {
  els.helpPanel.hidden = !els.helpPanel.hidden;
  if (els.helpPanel.hidden) resumeTurnTimer();
  else {
    freezeTurnTimer();
    updateCareerStats();
  }
}

const FX_CYCLE = ['full', 'reduced', 'still'];
const SOUND_CYCLE = ['full', 'hum', 'melody'];

function toggleFx() {
  const next = (FX_CYCLE.indexOf(ui.fxQuality) + 1) % FX_CYCLE.length;
  ui.fxQuality = FX_CYCLE[next];
  setFxQuality(ui.fxQuality);
  savePref('emberfall-fxquality', ui.fxQuality);
  playSound('draw');
  refresh();
}

function toggleSound() {
  const next = (SOUND_CYCLE.indexOf(ui.soundMode) + 1) % SOUND_CYCLE.length;
  ui.soundMode = SOUND_CYCLE[next];
  setSoundMode(ui.soundMode);
  savePref('emberfall-soundmode', ui.soundMode);
  playSound('draw');
  refresh();
}

function toggleTurnTimer() {
  const next = (TIMER_CYCLE.indexOf(ui.turnTimer) + 1) % TIMER_CYCLE.length;
  ui.turnTimer = TIMER_CYCLE[next];
  savePref('emberfall-turntimer', String(ui.turnTimer));
  if (ui.turnTimer === 0) {
    clearTurnTimer();
  } else if (ui.paused || ui.detail || !els.helpPanel.hidden) {
    turnTimerEndsAt = null;
    turnTimerFrozenMs = ui.turnTimer * 1000;
    ui.turnTimeLeft = ui.turnTimer;
  } else if (ui.started && !state.over && state.turn === 'player' && !ui.busy) {
    startTurnTimer();
  } else {
    ui.turnTimeLeft = ui.turnTimer;
  }
  updatePauseTimerLabel();
  playSound('draw');
  refresh();
  syncTurnTimerEl();
  if (ui.paused) renderPauseStats();
}

function updatePauseSpeedLabel() {
  if (!els.pauseSpeedBtn) return;
  els.pauseSpeedBtn.textContent = 'Game speed: ' + ui.animSpeed + '× (G)';
}

function toggleAnimSpeed() {
  const next = (SPEED_CYCLE.indexOf(ui.animSpeed) + 1) % SPEED_CYCLE.length;
  ui.animSpeed = SPEED_CYCLE[next];
  setAnimSpeed(ui.animSpeed);
  savePref('emberfall-animspeed', String(ui.animSpeed));
  updatePauseSpeedLabel();
  playSound('draw');
  refresh();
  if (ui.paused) renderPauseStats();
}

// Arrow-key hand cycling (round 54): move the deployment-bar read
// through the displayed hand order, wrapping at both ends. Idle
// player turn only — the same guards as hover.
function cycleHoverCard(delta) {
  if (!ui.started || ui.busy || ui.paused || ui.detail || state.over || state.turn !== 'player' || ui.mulligan) return;
  if (ui.rewardChoices || ui.relicChoices || ui.shopChoices || ui.pruneChoices || ui.fuseChoices || ui.upgradeChoices) return;
  const hand = sortedHand(state, state.player, ui.handSort);
  if (hand.length === 0) return;
  const current = hand.findIndex((card) => card.uid === ui.hoverCardUid);
  const nextIndex = current === -1
    ? (delta > 0 ? 0 : hand.length - 1)
    : (current + delta + hand.length) % hand.length;
  ui.hoverCardUid = hand[nextIndex].uid;
  playSound('hover');
  refresh();
}

function toggleHandSort() {
  const next = (SORT_CYCLE.indexOf(ui.handSort) + 1) % SORT_CYCLE.length;
  ui.handSort = SORT_CYCLE[next];
  savePref('emberfall-handsort', ui.handSort);
  playSound('draw');
  refresh();
}

// Challenge link (round 64): the current duel's seed as a shareable
// ?seed= URL (Y key or the pause button). Clipboard failures fall
// back to showing the link in the log — never silent, never fatal.
function copySeedLink() {
  const url = new URL(window.location.href);
  url.searchParams.set('seed', String(state.seed >>> 0));
  url.searchParams.delete('shot');
  const link = url.toString();
  playSound('seed');
  const done = () => addLog(state, seededLine(state.seed) + ' Link copied.', 'good');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(link).then(done, () => addLog(state, 'Challenge link: ' + link, 'plain'));
  } else {
    addLog(state, 'Challenge link: ' + link, 'plain');
  }
  refresh();
}

function renderPauseStats() {
  updatePauseTimerLabel();
  updatePauseSpeedLabel();
  const p = state.player;
  const r = state.rival;
  const rows = [
    ['Round', String(state.round) + (ui.mode === 'ladder' ? ' · Ladder rival ' + ((ui.ladderStage || 0) + 1) : (!ui.dailyActive && (ui.ascension || 0) > 0 ? ' · Ascension ' + ui.ascension : ''))],
    ['You', Math.max(0, p.hp) + ' / ' + p.maxHp + ' HP · shield ' + p.shield + (p.burn > 0 ? ' · burning ' + p.burn : '')],
    [rivalName(), Math.max(0, r.hp) + ' / ' + r.maxHp + ' HP · shield ' + r.shield + (r.burn > 0 ? ' · burning ' + r.burn : '')],
    ['Your piles', 'deck ' + p.deck.length + ' · hand ' + p.hand.length + ' · discard ' + p.discard.length + ((p.exhaust || []).length > 0 ? ' · exhaust ' + p.exhaust.length : '')],
    [challengeSeed > 0 ? 'Seed (challenge)' : 'Seed', String(state.seed)],
    ['Cards played', String(p.stats.cardsPlayed)],
    ['Damage dealt', String(p.stats.damageDealt)],
    ['Sparks claimed', ((loadCareer().sparks || []).length) + '/' + RIVAL_PERSONAS.length],
  ];
  els.pauseStats.innerHTML = rows.map((row) => '<div class="stat-row"><span>' + row[0] + '</span><strong>' + row[1] + '</strong></div>').join('');
  if (els.pauseHistory) {
    els.pauseHistory.innerHTML = state.log.slice(-6).map((entry) => '<li class="log-' + entry.tone + '">' + entry.text + '</li>').join('');
  }
}

// Pause is an idle-turn freeze: the rival turn runs on animated
// coroutines, so pausing mid-turn would lie. Opening during rewards,
// shop or prune picks is likewise refused — finish the pick first.
// Card detail: an enlarged look with the live reads (right-click or
// long-press on a hand card, click on a discovered codex entry).
function closeDetail() {
  if (!ui.detail) return;
  ui.detail = null;
  resumeTurnTimer();
  refresh();
}

function openHandDetail(cardUid) {
  if (!ui.started || ui.busy || ui.paused || state.over || state.turn !== 'player') return;
  const card = state.player.hand.find((held) => held.uid === cardUid);
  if (!card) return;
  const def = elementDef(card.element);
  const strongName = elementDef(def.strongVs).name;
  const advantageNow = card.kind !== 'kindling' && card.kind !== 'rekindle' && def.strongVs === state.rival.lastPlayedElement;
  const lines = [
    def.name + ' beats ' + strongName + (advantageNow ? ' — advantage right now (+2)' : ''),
  ];
  const effCost = effectiveCost(state, state.player, card);
  if (card.element === 'flame' && state.player.ctx.kindled && card.kind !== 'kindling') {
    lines.push('Kindled: this play is free and hits harder.');
  } else if (effCost !== card.cost) {
    lines.push('Costs ' + effCost + ' this play (base ' + card.cost + ') at ' + state.location.name + '.');
  }
  if (card.kind === 'sunfallSigil') lines.push('Sun Charge ' + state.player.charge + '/3 — playable only at full charge.');
  if (card.foil) lines.push('Foil — drafted with care.');
  ui.detail = { key: 'hand:' + card.uid, card: { ...card }, effCost, impact: previewCardImpact(state, state.player, card), lines };
  freezeTurnTimer();
  playSound('draw');
  refresh();
}

function openKindDetail(kind) {
  const def = CARD_LIBRARY[kind];
  const seen = discoveredKinds();
  if (!def || !seen.has(kind)) return;
  const defEl = elementDef(def.element);
  const owned = [...state.player.deck, ...state.player.hand, ...state.player.discard].filter((card) => card.kind === kind).length;
  ui.detail = {
    key: 'kind:' + kind,
    card: { uid: 'codex-' + kind, kind: def.kind, name: def.name, element: def.element, cost: def.cost, text: def.text },
    effCost: def.cost,
    impact: null,
    lines: [
      defEl.name + ' beats ' + elementDef(defEl.strongVs).name + '.',
      owned > 0 ? 'You own ×' + owned + ' (deck, hand and discard).' : 'Not in your deck right now — draft it after a round.',
    ],
  };
  freezeTurnTimer();
  playSound('draw');
  refresh();
}

function togglePause() {
  if (ui.detail) {
    closeDetail();
    return;
  }
  if (!ui.started || state.over) return;
  if (!ui.paused && (ui.busy || ui.rewardChoices || ui.relicChoices || ui.shopChoices || ui.pruneChoices || ui.fuseChoices || ui.upgradeChoices)) return;
  ui.paused = !ui.paused;
  if (ui.paused) {
    freezeTurnTimer();
    renderPauseStats();
  } else {
    resumeTurnTimer();
  }
  playSound('draw');
  refresh();
  syncTurnTimerEl();
}

function pauseToTitle() {
  ui.paused = false;
  ui.started = false;
  ui.busy = false;
  ui.undoSnapshot = null;
  ui.mulligan = null;
  ui.discardArmed = false;
  clearTurnTimer();
  duelGeneration += 1;
  els.titleScreen.hidden = false;
  els.endScreen.hidden = true;
  refreshCareerLine();
  refreshDailyButton();
  refreshContinueButton();
  refreshDuelContinueButton();
  refresh();
}

// Pause → Save duel & title (round 52): write the turn-start snapshot
// (pause is only reachable on the player's idle turn), then show the
// title screen where Resume duel offers the restore.
function pauseSaveTitle() {
  autosaveDuel();
  pauseToTitle();
}

function toggleMute() {
  const nowMuted = els.muteBtn.classList.toggle('muted');
  setMuted(nowMuted);
  savePref('emberfall-muted', nowMuted ? '1' : '0');
  if (!nowMuted && ui.started) startAmbience();
}

// Difficulty and mute survive a reload; storage can be unavailable in
// odd embeddings, so both directions fail soft.
function loadPref(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function savePref(key, value) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // private mode or blocked storage: the duel plays on regardless
  }
}

function playedRecordOf(kind, chainCount, kindledBonus) {
  return { ...makeCard(kind), chainCount: chainCount || 0, kindledBonus: !!kindledBonus };
}

function stagePlayState() {
  state.turn = 'player';
  state.round = 4;
  state.player.hp = 18;
  state.player.shield = 4;
  state.player.thorns = 2;
  state.player.burn = 0;
  state.player.energy = 4;
  state.player.charge = 3;
  state.player.wasHitByFoe = true;
  state.player.hand = ['sunfallSigil', 'emberSnap', 'thornwick', 'counterwave', 'syphon'].map((kind) => makeCard(kind));
  state.player.hand[0].foil = true;
  state.player.hand[4].foil = true;
  const played = [
    playedRecordOf('kindling', 0, false),
    playedRecordOf('emberSnap', 1, true),
    playedRecordOf('burstbloom', 1, false),
  ];
  state.player.ctx.played = played;
  state.player.ctx.kindled = false;
  state.player.stats.bestTurnCards = 4;
  state.rival.hp = 8;
  state.rival.shield = 2;
  state.rival.burn = 3;
  state.rival.energy = 4;
  state.rival.wasHitByFoe = true;
  state.rival.lastPlayedElement = 'grove';
  state.player.lastPlayedElement = 'grove';
  state.location = LOCATIONS.find((loc) => loc.kind === 'ember-spring');
  state.rival.hand = ['counterwave', 'emberSnap', 'stoneGuard', 'burstbloom'].map((kind) => makeCard(kind));
  ui.playerPlayedDisplay = [...played];
  ui.rivalPlayedDisplay = [
    playedRecordOf('emberSnap', 0, true),
    playedRecordOf('groveBloom', 0),
  ];
  addLog(state, rivalName() + ' plays Ember Snap — KINDLED +3!', 'rival');
  addLog(state, 'Flame beats Grove — your next strike gains +2.', 'good');
  addLog(state, rivalTaunt(state), 'rival');
  const stagedFloat = document.createElement('span');
  stagedFloat.className = 'float-num bad staged-float';
  stagedFloat.textContent = '-9';
  els.rivalPortrait.appendChild(stagedFloat);
  const stagedShield = document.createElement('span');
  stagedShield.className = 'float-num shield staged-float';
  stagedShield.textContent = '+4 SHIELD';
  els.playerPortrait.appendChild(stagedShield);
  burstAt(els.rivalPortrait, { settled: true, element: 'flame' });
  burstAt(els.playerPortrait, { settled: true, good: true, element: 'stone' });
  els.titleScreen.hidden = true;
}

function stageEndState(playerWon) {
  state.over = true;
  state.round = 6;
  state.turn = 'player';
  if (playerWon) {
    state.rival.hp = 0;
    state.player.hp = 24;
    state.winner = state.player;
    state.player.stats = { damageDealt: 38, cardsPlayed: 21, bestTurnCards: 4, healsUsed: 3, advantages: 0 };
  } else {
    state.player.hp = 0;
    state.rival.hp = 17;
    state.winner = state.rival;
    state.player.stats = { damageDealt: 29, cardsPlayed: 19, bestTurnCards: 3, healsUsed: 2, advantages: 0 };
  }
  state.player.energy = 5;
  state.rival.energy = 5;
  ui.playerPlayedDisplay = [playedRecordOf('burstbloom', 1, false), playedRecordOf('emberSnap', 0, true)];
  ui.rivalPlayedDisplay = [playedRecordOf('stoneGuard', 0), playedRecordOf('tideMend', 0)];
  addLog(state, playerWon ? 'Victory! ' + rivalName() + ' is beaten.' : 'Defeat. ' + rivalName() + ' wins this duel.', playerWon ? 'good' : 'bad');
  els.titleScreen.hidden = true;
}

function applyShotMode() {
  if (shotMode === 'play') {
    ui.started = true;
    stagePlayState();
    refresh();
    startTurnTimer();
  } else if (shotMode === 'win' || shotMode === 'loss') {
    ui.started = true;
    const playerWon = shotMode === 'win';
    stageEndState(playerWon);
    refresh();
    renderEndOverlay(els, state, challengeSeed);
    els.endScreen.hidden = false;
    if (playerWon) spawnEmbers(endEmbers, 46, true);
  } else {
    ui.started = false;
    refresh();
  }
}

bindDuelControls({
  onStart: () => {
    if (ui.mode === 'ladder') clearRunSave();
    ui.ladderStage = 0;
    startDuel(freshSeed(), { personaIdx: ui.mode === 'ladder' ? 0 : ui.personaIdx });
  },
  onEndTurn: () => { void endPlayerTurn(); },
  onRestart: () => {
    if (ui.ladderContinue) continueLadder();
    else startDuel(freshSeed(), { personaIdx: restartPersonaIdx() });
  },
  onRestartKey: () => {
    if (ui.started) startDuel(freshSeed(), { personaIdx: restartPersonaIdx() });
  },
  onCardKey: (index) => {
    if (ui.detail) {
      closeDetail();
      return;
    }
    if (ui.upgradeChoices) {
      const option = ui.upgradeChoices[index];
      if (option) pickUpgrade(option.kind);
      return;
    }
    if (ui.fuseChoices) {
      const option = ui.fuseChoices[index];
      if (option && option.available) pickFuse(option.result);
      return;
    }
    if (ui.pruneChoices) {
      const entry = ui.pruneChoices[index];
      if (entry) pickPrune(entry.kind);
      return;
    }
    if (ui.shopChoices) {
      const shopId = ui.shopChoices[index];
      if (shopId) pickShop(shopId);
      return;
    }
    if (ui.relicChoices) {
      const relicId = ui.relicChoices[index];
      if (relicId) pickRelic(relicId);
      return;
    }
    if (ui.rewardChoices) {
      const kind = ui.rewardChoices[index];
      if (kind) pickReward(kind);
      return;
    }
    const card = sortedHand(state, state.player, ui.handSort)[index];
    if (card) void playPlayerCard(card.uid);
  },
  onHeroPower: () => { void playHeroPower(); },
  onUndo: () => { undoLastAction(); },
  onConfirm: () => {
    if (ui.mulligan) {
      if (ui.mulligan.picks.size > 0) confirmMulligan();
      else keepMulliganHand();
      return;
    }
    if (!ui.started) {
      if (ui.mode === 'ladder') clearRunSave();
      ui.ladderStage = 0;
      startDuel(freshSeed(), { personaIdx: ui.mode === 'ladder' ? 0 : ui.personaIdx });
    } else if (ui.ladderContinue) continueLadder();
    else if (state.over) startDuel(freshSeed(), { personaIdx: restartPersonaIdx() });
    else { void endPlayerTurn(); }
  },
  onToggleHelp: toggleHelp,
  onToggleMute: toggleMute,
  onToggleFx: toggleFx,
  onToggleSound: toggleSound,
  onToggleTimer: toggleTurnTimer,
  onToggleSpeed: toggleAnimSpeed,
  onMulliganRedraw: confirmMulligan,
  onMulliganKeep: keepMulliganHand,
  onToggleDiscard: toggleDiscardMode,
  onToggleSort: toggleHandSort,
  onCycleHover: cycleHoverCard,
  onTogglePause: togglePause,
  onResumeDuelSave: () => { resumeSavedDuel(); },
  onPauseSaveTitle: () => { pauseSaveTitle(); },
  onCopySeedLink: () => { copySeedLink(); },
  onToggleContrast: () => { toggleContrast(); },
  onToggleText: () => { toggleTextMode(); },
  onToggleLang: () => { toggleLanguage(); },
  onAnnounceIntent: () => { announceIntent(); },
  onAnnounceStatus: () => { announceStatus(); },
  onCycleCodexFilter: () => { cycleCodexFilter(); },
  onPauseResume: () => { if (ui.paused) togglePause(); },
  onPauseRestart: () => {
    ui.paused = false;
    startDuel(freshSeed(), { personaIdx: restartPersonaIdx() });
  },
  onPauseTitle: pauseToTitle,
});
bindHandClicks(els.playerHand, (uid) => {
  if (ui.suppressClick) {
    ui.suppressClick = false;
    return;
  }
  void playPlayerCard(uid);
}, (uid) => { openHandDetail(uid); }, (dir) => { cycleHoverCard(dir); });
// Deployment bar (round 35): hovering or focusing a hand card reads
// its live cost/preview and sequencing hint in the center column.
els.playerHand.addEventListener('mouseover', (event) => {
  const el = event.target.closest('[data-card-uid]');
  if (!el) return;
  const uid = el.getAttribute('data-card-uid');
  if (ui.hoverCardUid !== uid) {
    ui.hoverCardUid = uid;
    refresh();
  }
});
els.playerHand.addEventListener('mouseout', (event) => {
  const el = event.target.closest('[data-card-uid]');
  if (!el) return;
  const related = event.relatedTarget;
  if (related && el.contains(related)) return;
  if (ui.hoverCardUid === el.getAttribute('data-card-uid')) {
    ui.hoverCardUid = null;
    refresh();
  }
});
els.playerHand.addEventListener('focusin', (event) => {
  const el = event.target.closest('[data-card-uid]');
  if (!el) return;
  ui.hoverCardUid = el.getAttribute('data-card-uid');
  refresh();
});
els.playerHand.addEventListener('focusout', () => {
  if (ui.hoverCardUid) {
    ui.hoverCardUid = null;
    refresh();
  }
});
els.playerHand.addEventListener('mouseleave', () => {
  if (ui.hoverCardUid) {
    ui.hoverCardUid = null;
    refresh();
  }
});
els.playerHand.addEventListener('contextmenu', (event) => {
  const el = event.target.closest('[data-card-uid]');
  if (!el) return;
  event.preventDefault();
  openHandDetail(el.getAttribute('data-card-uid'));
});
let detailPressTimer = null;
// Drag-to-play (round 36): drag a hand card up onto the rival portrait
// or the table center to play it. Click, keys, mulligan picks, discard
// picks and the long-press detail view are unchanged — a drag only
// starts past a 12px move on your own playable turn, cancels the
// long-press timer, and always suppresses the trailing click.
let dragState = null;
const DRAG_THRESHOLD = 12;

function dragEligible() {
  return ui.started && !state.over && state.turn === 'player' && !ui.busy && !ui.paused && !ui.detail
    && !ui.mulligan && !ui.discardArmed && !ui.rewardChoices && !ui.relicChoices
    && !ui.shopChoices && !ui.pruneChoices && !ui.fuseChoices;
}

function rectContains(rect, x, y, pad) {
  return x >= rect.left - pad && x <= rect.right + pad && y >= rect.top - pad && y <= rect.bottom + pad;
}

function isDropPoint(x, y) {
  const portraitRect = els.rivalPortrait.getBoundingClientRect();
  if (rectContains(portraitRect, x, y, 70)) return true;
  const centerBand = document.querySelector('.center-band');
  return centerBand ? rectContains(centerBand.getBoundingClientRect(), x, y, 24) : false;
}

function cleanupDrag() {
  if (dragState && dragState.ghost) dragState.ghost.remove();
  if (dragState && dragState.el) dragState.el.classList.remove('drag-src');
  els.rivalPortrait.classList.remove('drop-target');
}

els.playerHand.addEventListener('pointerdown', (event) => {
  const el = event.target.closest('[data-card-uid]');
  if (!el) return;
  const uid = el.getAttribute('data-card-uid');
  dragState = { uid, el, startX: event.clientX, startY: event.clientY, ghost: null, active: false };
  // Long-press detail is a touch/pen affordance (mouse right-click
  // covers it) — and a held mouse button must never mature into the
  // detail overlay mid-drag.
  if (event.pointerType !== 'mouse') {
    detailPressTimer = setTimeout(() => {
      ui.suppressClick = true;
      setTimeout(() => { ui.suppressClick = false; }, 900);
      openHandDetail(uid);
    }, 500);
  }
});
// Move/up live on window (not the hand container): a fast drag — or
// one synthetic jump — leaves the hand element immediately, and only
// window-level listeners still see the gesture. Both early-return
// unless a hand pointerdown armed dragState.
window.addEventListener('pointermove', (event) => {
  if (!dragState) return;
  if (!dragState.active) {
    const moved = Math.hypot(event.clientX - dragState.startX, event.clientY - dragState.startY);
    if (moved <= DRAG_THRESHOLD || !dragEligible()) return;
    if (detailPressTimer) {
      clearTimeout(detailPressTimer);
      detailPressTimer = null;
    }
    // Mouse drags ride the native HTML5 drag image (dragstart handler
    // below); the ghost clone is for touch pointer drags where no
    // native drag image exists.
    const touchLike = event.pointerType !== 'mouse';
    if (touchLike) {
      try { dragState.el.setPointerCapture(event.pointerId); } catch { /* capture is best-effort */ }
      const rect = dragState.el.getBoundingClientRect();
      const ghost = dragState.el.cloneNode(true);
      ghost.classList.add('drag-ghost');
      ghost.classList.remove('playable');
      ghost.style.width = rect.width + 'px';
      ghost.style.height = rect.height + 'px';
      document.body.appendChild(ghost);
      dragState.ghost = ghost;
    }
    dragState.active = true;
    dragState.el.classList.add('drag-src');
    ui.suppressClick = true;
    playSound('draw');
  }
  if (dragState.ghost) {
    dragState.ghost.style.left = (event.clientX - dragState.ghost.offsetWidth / 2) + 'px';
    dragState.ghost.style.top = (event.clientY - dragState.ghost.offsetHeight / 2) + 'px';
    els.rivalPortrait.classList.toggle('drop-target', isDropPoint(event.clientX, event.clientY));
  }
});
window.addEventListener('pointerup', (event) => {
  if (!dragState) return;
  if (detailPressTimer) {
    clearTimeout(detailPressTimer);
    detailPressTimer = null;
  }
  if (!dragState || !dragState.active) {
    dragState = null;
    return;
  }
  const { uid } = dragState;
  const over = isDropPoint(event.clientX, event.clientY);
  cleanupDrag();
  dragState = null;
  ui.suppressClick = true;
  setTimeout(() => { ui.suppressClick = false; }, 250);
  if (over) void playPlayerCard(uid);
});
for (const endEvent of ['pointerleave', 'pointercancel']) {
  els.playerHand.addEventListener(endEvent, (event) => {
    if (endEvent === 'pointerleave' && dragState && dragState.active) return;
    if (detailPressTimer) {
      clearTimeout(detailPressTimer);
      detailPressTimer = null;
    }
    if (endEvent === 'pointercancel') {
      cleanupDrag();
      dragState = null;
      ui.suppressClick = true;
      setTimeout(() => { ui.suppressClick = false; }, 250);
    }
  });
}
// Native HTML5 drag path (round 36): mouse drags announce dragstart,
// dragover on the portrait/table center highlights the drop target,
// drop plays through the same guarded playPlayerCard path.
els.playerHand.addEventListener('dragstart', (event) => {
  // A drag in progress must never mature into the long-press detail.
  if (detailPressTimer) {
    clearTimeout(detailPressTimer);
    detailPressTimer = null;
  }
  const el = event.target.closest('[data-card-uid]');
  if (!el || !dragEligible()) {
    event.preventDefault();
    return;
  }
  const uid = el.getAttribute('data-card-uid');
  if (!dragState) dragState = { uid, el, startX: 0, startY: 0, ghost: null, active: false };
  dragState.active = true;
  dragState.el = el;
  dragState.uid = uid;
  ui.suppressClick = true;
  el.classList.add('drag-src');
  if (event.dataTransfer) {
    try {
      event.dataTransfer.setData('text/plain', uid);
      event.dataTransfer.effectAllowed = 'play';
    } catch { /* synthetic drags may lack a real store */ }
  }
});
function allowDragDrop(event) {
  if (!dragState || !dragState.active) return;
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'play';
  els.rivalPortrait.classList.add('drop-target');
}
function clearDragDropHighlight() {
  els.rivalPortrait.classList.remove('drop-target');
}
els.rivalPortrait.addEventListener('dragover', allowDragDrop);
els.rivalPortrait.addEventListener('dragleave', clearDragDropHighlight);
els.rivalPortrait.addEventListener('drop', (event) => {
  event.preventDefault();
  const uid = (event.dataTransfer && event.dataTransfer.getData('text/plain')) || (dragState && dragState.uid);
  cleanupDrag();
  dragState = null;
  clearDragDropHighlight();
  ui.suppressClick = true;
  setTimeout(() => { ui.suppressClick = false; }, 250);
  if (uid) void playPlayerCard(uid);
});
const centerBandEl = document.querySelector('.center-band');
if (centerBandEl) {
  centerBandEl.addEventListener('dragover', allowDragDrop);
  centerBandEl.addEventListener('drop', (event) => {
    event.preventDefault();
    const uid = (event.dataTransfer && event.dataTransfer.getData('text/plain')) || (dragState && dragState.uid);
    cleanupDrag();
    dragState = null;
    clearDragDropHighlight();
    ui.suppressClick = true;
    setTimeout(() => { ui.suppressClick = false; }, 250);
    if (uid) void playPlayerCard(uid);
  });
}
els.playerHand.addEventListener('dragend', () => {
  cleanupDrag();
  dragState = null;
  clearDragDropHighlight();
  ui.suppressClick = true;
  setTimeout(() => { ui.suppressClick = false; }, 250);
});

const codexGrid = document.getElementById('codex-grid');
if (codexGrid) {
  codexGrid.addEventListener('click', (event) => {
    const cell = event.target.closest('[data-kind]');
    if (cell) openKindDetail(cell.getAttribute('data-kind'));
  });
}
document.querySelectorAll('[data-codex-filter]').forEach((btn) => {
  btn.addEventListener('click', () => {
    ui.codexFilter = btn.getAttribute('data-codex-filter') || 'all';
    applyCodexFilter();
  });
});
const detailCloseBtn = document.getElementById('detail-close-btn');
if (detailCloseBtn) detailCloseBtn.addEventListener('click', closeDetail);
els.detailScreen.addEventListener('click', (event) => {
  if (event.target === els.detailScreen) closeDetail();
});
els.rewardChoices.addEventListener('click', (event) => {
  const btn = event.target.closest('[data-reward-kind]');
  if (btn) pickReward(btn.getAttribute('data-reward-kind'));
});
els.relicChoices.addEventListener('click', (event) => {
  const btn = event.target.closest('[data-relic-id]');
  if (btn) pickRelic(btn.getAttribute('data-relic-id'));
});
els.shopChoices.addEventListener('click', (event) => {
  const btn = event.target.closest('[data-shop-id]');
  if (btn) pickShop(btn.getAttribute('data-shop-id'));
});
els.pruneChoices.addEventListener('click', (event) => {
  const btn = event.target.closest('[data-prune-kind]');
  if (btn) pickPrune(btn.getAttribute('data-prune-kind'));
});
if (els.fuseChoices) {
  els.fuseChoices.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-fuse-result]');
    if (btn) pickFuse(btn.getAttribute('data-fuse-result'));
  });
}
if (els.upgradeChoicesEl) {
  els.upgradeChoicesEl.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-upgrade-kind]');
    if (btn) pickUpgrade(btn.getAttribute('data-upgrade-kind'));
  });
}

document.querySelectorAll('.diff-difficulty-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    ui.difficulty = btn.getAttribute('data-diff') || 'adept';
    document.querySelectorAll('.diff-difficulty-btn').forEach((other) => other.classList.toggle('selected', other === btn));
    savePref('emberfall-difficulty', ui.difficulty);
    playSound('draw');
  });
});
document.querySelectorAll('.asc-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    ui.ascension = Number(btn.getAttribute('data-asc') || 0);
    document.querySelectorAll('.asc-btn').forEach((other) => other.classList.toggle('selected', other === btn));
    savePref('emberfall-ascension', String(ui.ascension));
    playSound('draw');
  });
});
document.querySelectorAll('.persona-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    ui.personaIdx = Number(btn.getAttribute('data-persona') || 0);
    document.querySelectorAll('.persona-btn').forEach((other) => other.classList.toggle('selected', other === btn));
    playSound('draw');
  });
});
document.querySelectorAll('.mode-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    ui.mode = btn.getAttribute('data-mode') || 'single';
    document.querySelectorAll('.mode-btn').forEach((other) => other.classList.toggle('selected', other === btn));
    const row = document.querySelector('.persona-row');
    if (row) row.style.opacity = ui.mode === 'ladder' ? '0.45' : '';
    playSound('draw');
  });
});

// Element spirits gallery (round 37): one cell per spirit — face,
// element glyph, name/title and the advantage arrow, no prose needed.
function buildElementSpirits() {
  const grid = els.elementSpirits;
  if (!grid) return;
  grid.innerHTML = Object.entries(ELEMENT_SPIRITS)
    .map(([elementKey, spirit]) => {
      const def = ELEMENTS[elementKey];
      return (
        '<div class="spirit-cell">' + spiritArtSvg(elementKey) +
        '<span><b>' + spirit.name + '</b> · ' + spirit.title + '<small>' + def.name + ' ▸ beats ' + ELEMENTS[def.strongVs].name + '</small></span></div>'
      );
    })
    .join('');
}

// Codex element filter (round 48): hide cells outside the chosen
// element; 'all' shows everything. Buttons mirror the state.
// F cycles the same filter from the keyboard (round 67) — only
// meaningful while the help panel (and its codex) is open.
const CODEX_FILTERS = ['all', 'flame', 'tide', 'grove', 'stone'];
function cycleCodexFilter() {
  if (!els.helpPanel || els.helpPanel.hidden) return;
  const next = CODEX_FILTERS[(CODEX_FILTERS.indexOf(ui.codexFilter) + 1) % CODEX_FILTERS.length];
  ui.codexFilter = next;
  applyCodexFilter();
  playSound('hover');
}

function applyCodexFilter() {
  const grid = document.getElementById('codex-grid');
  if (grid) {
    for (const cell of grid.children) {
      const show = ui.codexFilter === 'all' || cell.getAttribute('data-element') === ui.codexFilter;
      cell.classList.toggle('filtered-out', !show);
    }
  }
  document.querySelectorAll('[data-codex-filter]').forEach((btn) => {
    btn.classList.toggle('selected', btn.getAttribute('data-codex-filter') === ui.codexFilter);
  });
}

function buildCodex() {
  const grid = document.getElementById('codex-grid');
  if (!grid) return;
  const seen = discoveredKinds();
  grid.innerHTML = Object.values(CARD_LIBRARY)
    .map((def) => {
      const sub = elementDef(def.element).name + ' · ' + (def.cost === 0 ? 'FREE' : def.cost + ' ◆');
      const found = seen.has(def.kind);
      return (
        '<div class="codex-cell' + (found ? '' : ' undiscovered') + '" data-kind="' + def.kind + '" data-element="' + def.element + '" data-name="' + def.name + '" data-small="' + sub + '">' +
        kindArtSvg(def.kind, def.element) +
        '<span class="codex-name">' + (found ? def.name : '???') + '</span>' +
        '<small class="codex-sub">' + (found ? sub : 'undiscovered') + '</small></div>'
      );
    })
    .join('');
  applyCodexFilter();
}

// Relic codex (round 55): every relic/mutator in the library with its
// sigil and effect, built once next to the card codex in the help
// panel — the draft picks become readable before they are offered.
function buildRelicCodex() {
  const grid = document.getElementById('relic-codex');
  if (!grid) return;
  grid.innerHTML = Object.values(RELIC_LIBRARY)
    .map((def) =>
      '<span class="relic-codex-cell">' +
      '<svg class="relic-icon" viewBox="0 0 48 48" aria-hidden="true"><g fill="#b8862e">' + def.icon + '</g></svg>' +
      '<b>' + def.name + '</b><small>' + relicTextFor(def, ui.lang) + '</small></span>'
    )
    .join('');
}

// The career record is read on hot paths (every refreshCareerLine /
// pause render), so it is parsed once and kept in memory; saveCareer
// is the single write-back. A second tab's writes are picked up on
// the next reload, not live — same trade-off as the other prefs.
let careerCache = null;

function loadCareer() {
  if (careerCache) return careerCache;
  try {
    const raw = JSON.parse(window.localStorage.getItem('emberfall-career') || '{}');
    // normalizeCareer defaults every missing field (old saves have no
    // bossWins yet) and drops malformed sparks/daily entries.
    careerCache = normalizeCareer(raw);
  } catch {
    careerCache = normalizeCareer(null);
  }
  return careerCache;
}

function saveCareer(career) {
  careerCache = career;
  try {
    window.localStorage.setItem('emberfall-career', JSON.stringify(career));
  } catch {
    // storage unavailable: career lasts for this page only
  }
}

function dailyStreak(daily) {
  let streak = 0;
  const day = new Date();
  // A streak counts back from today (or yesterday, before today's duel).
  if (!daily[day.toISOString().slice(0, 10)]) day.setDate(day.getDate() - 1);
  while (daily[day.toISOString().slice(0, 10)] === true) {
    streak += 1;
    day.setDate(day.getDate() - 1);
  }
  return streak;
}

// Story progress (round 34): the seven chapters with claimed/fallen
// state from the career Sparks, the current chapter on a live Ladder,
// and the next loop boss waiting in the Gauntlet.
function refreshStoryProgress() {
  const el = els.storyProgress;
  if (!el) return;
  const career = loadCareer();
  const owned = new Set(career.sparks || []);
  const liveStage = ui.mode === 'ladder' && ui.started ? ui.ladderStage : -1;
  const rows = RIVAL_PERSONAS.map((persona, index) => {
    const chapter = chapterForStage(index, RIVAL_PERSONAS.length);
    const claimed = owned.has(persona.id);
    const current = index === liveStage % RIVAL_PERSONAS.length && liveStage >= 0 && liveStage < RIVAL_PERSONAS.length;
    const wardenWinCount = (career.wardenWins || {})[persona.id] || 0;
    const stateText = claimed ? 'Spark claimed' + (wardenWinCount > 1 ? ' · ×' + wardenWinCount + ' wins' : '') : current ? 'you are here' : 'still guarded';
    return '<div class="story-row' + (claimed ? ' done' : '') + '"><span>' + (chapter ? chapter.title : persona.name) + '</span><small>' + stateText + '</small></div>';
  });
  // Per-boss win counts (round 62): one story row per loop boss.
  for (const boss of LOOP_BOSSES) {
    const bossWinCount = (career.bossWinsById || {})[boss.id] || 0;
    rows.push('<div class="story-row' + (bossWinCount > 0 ? ' done' : '') + '"><span>⚑ ' + boss.name + ' · ' + boss.title + '</span><small>' + (bossWinCount > 0 ? '×' + bossWinCount + ' boss wins' : 'undefeated yet') + '</small></div>');
  }
  const anchorStage = liveStage >= 0 ? liveStage : Math.max(0, career.bestLadder || 0);
  const next = nextBossInfo(anchorStage, RIVAL_PERSONAS.length);
  if (next && next.boss) {
    rows.push('<div class="story-row next-boss"><span>Next loop boss · ' + next.boss.name + ', ' + next.boss.title + ' (Loop ' + next.loop + ')</span><small>' + next.boss.blurb + '</small></div>');
  }
  const recap = loopRecapLine(career.bestLadder || 0);
  if (recap) {
    rows.push('<div class="story-row done"><span>' + recap + '</span><small>' + career.bestLadder + ' rivals beaten</small></div>');
  }
  const lit = emberheartLitLine(owned.size, RIVAL_PERSONAS.length);
  if (lit) {
    rows.push('<div class="story-row done"><span>' + lit + '</span><small>Resonance +' + resonanceShield(owned.size) + ' shield</small></div>');
  }
  el.innerHTML = rows.join('');
}

function refreshAchievements() {
  const grid = document.getElementById('achievement-grid');
  if (!grid) return;
  grid.innerHTML = achievementsForCareer(loadCareer()).map((honour) =>
    '<span class="ach-cell' + (honour.unlocked ? ' got' : ' locked') + '" title="' + honour.label + '"><b>' + honour.glyph + '</b><small>' + honour.label + '</small></span>'
  ).join('');
}

function refreshSparkGallery() {
  const gallery = document.getElementById('spark-gallery');
  if (!gallery) return;
  const owned = new Set(loadCareer().sparks || []);
  gallery.innerHTML = RIVAL_PERSONAS.map((persona) => {
    const got = owned.has(persona.id);
    const winCount = (loadCareer().wardenWins || {})[persona.id] || 0;
    return '<span class="spark-cell' + (got ? ' got' : ' locked') + '">' + sparkForPersona(persona.id) + '<small>' + (got ? 'claimed from ' : 'guarded by ') + persona.name + (winCount > 1 ? ' · ×' + winCount + ' wins' : '') + '</small></span>';
  }).join('');
}

function updateCareerStats() {
  const el = document.getElementById('career-stats');
  if (!el) return;
  const career = loadCareer();
  const streak = dailyStreak(career.daily || {});
  const resonance = resonanceShield(claimedSparkCount());
  const winRate = career.duels > 0 ? Math.round((career.wins / career.duels) * 100) + '%' : '—';
  const rows = [
    ['Duels fought', String(career.duels)],
    ['Wins', career.wins + ' (' + winRate + ')'],
    ['Level', careerLevel(career) + ' · ' + levelTitle(careerLevel(career)) + ' · +' + levelShieldBonus(career) + ' shield'],
    ['Ladder clears', String(career.ladderClears)],
    ['Best ladder run', career.bestLadder > RIVAL_PERSONAS.length ? 'Gauntlet · ' + career.bestLadder + ' rivals' : career.bestLadder > 0 ? career.bestLadder + ' / ' + RIVAL_PERSONAS.length : '—'],
    ['Best ascension clear', career.bestAscensionClear > 0 ? 'A' + career.bestAscensionClear : '—'],
    ['Sparks claimed', (career.sparks || []).length + '/' + RIVAL_PERSONAS.length + (resonance > 0 ? ' · Resonance +' + resonance + ' shield' : '')],
    ['Daily streak', streak >= 2 ? streak + ' days' : streak === 1 ? '1 day' : '—'],
  ];
  el.innerHTML = rows.map((row) => '<div class="stat-row"><span>' + row[0] + '</span><strong>' + row[1] + '</strong></div>').join('');
}

function refreshCareerLine() {
  const el = document.getElementById('career-line');
  if (!el) return;
  refreshSparkGallery();
  refreshAchievements();
  refreshStoryProgress();
  updateCareerStats();
  const career = loadCareer();
  const streak = dailyStreak(career.daily || {});
  const resonance = resonanceShield(claimedSparkCount());
  el.textContent = career.duels > 0
    ? 'Duels ' + career.duels + ' · Wins ' + career.wins + ' · Ladder clears ' + career.ladderClears + ((career.sparks || []).length > 0 ? ' · Sparks ' + career.sparks.length + '/' + RIVAL_PERSONAS.length : '') + (resonance > 0 ? ' · Resonance +' + resonance + ' shield' : '') + (career.bestLadder > RIVAL_PERSONAS.length ? ' · Gauntlet best ' + career.bestLadder : '') + (career.bestAscensionClear > 0 ? ' · Ascension clear A' + career.bestAscensionClear : '') + (streak >= 2 ? ' · Daily streak ' + streak : '') + (career.seededWins > 0 ? ' · Seeded wins ' + career.seededWins : '') + loopBossMarksLine(career.bossWinsById)
    : '';
}

function hashSeed(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function refreshDailyButton() {
  const btn = document.getElementById('daily-btn');
  if (!btn) return;
  const today = new Date().toISOString().slice(0, 10);
  const persona = RIVAL_PERSONAS[hashSeed(today) % RIVAL_PERSONAS.length];
  const cleared = loadCareer().daily[today] === true;
  btn.textContent = 'Daily Duel · ' + persona.name + (cleared ? ' ✓ cleared' : '');
}

const dailyBtn = document.getElementById('daily-btn');
if (dailyBtn) {
  dailyBtn.addEventListener('click', () => {
    const today = new Date().toISOString().slice(0, 10);
    const seed = hashSeed(today);
    ui.ladderStage = 0;
    startDuel(seed, { personaIdx: seed % RIVAL_PERSONAS.length, daily: true });
  });
}

const continueBtn = document.getElementById('continue-btn');
if (continueBtn) {
  continueBtn.addEventListener('click', () => {
    playSound('draw');
    continueSavedRun();
  });
}

buildCodex();
buildRelicCodex();
buildElementSpirits();
refreshCareerLine();
refreshDailyButton();
refreshContinueButton();
refreshDuelContinueButton();

const savedDifficulty = loadPref('emberfall-difficulty');
if (savedDifficulty && ['apprentice', 'adept', 'archon'].includes(savedDifficulty)) {
  ui.difficulty = savedDifficulty;
  document.querySelectorAll('.diff-difficulty-btn').forEach((btn) => {
    btn.classList.toggle('selected', btn.getAttribute('data-diff') === savedDifficulty);
  });
}
const savedAscension = Number(loadPref('emberfall-ascension') || 0);
if (Number.isInteger(savedAscension) && savedAscension >= 0 && savedAscension <= 5) {
  ui.ascension = savedAscension;
  document.querySelectorAll('.asc-btn').forEach((btn) => {
    btn.classList.toggle('selected', btn.getAttribute('data-asc') === String(savedAscension));
  });
}
const savedFxQuality = loadPref('emberfall-fxquality');
if (FX_CYCLE.includes(savedFxQuality)) {
  ui.fxQuality = savedFxQuality;
} else if (loadPref('emberfall-calmfx') === '1') {
  ui.fxQuality = 'still';
} else if (reducedMotionPreferred()) {
  ui.fxQuality = 'still';
}
setFxQuality(ui.fxQuality);
const savedSoundMode = loadPref('emberfall-soundmode');
if (SOUND_CYCLE.includes(savedSoundMode)) {
  ui.soundMode = savedSoundMode;
  setSoundMode(savedSoundMode);
}
// ?turntime=N (3..300s) presets the clock for screenshots/tests without
// persisting it, like ?coach=1; otherwise the saved cycle value applies.
const shotTurnTimer = Number(params.get('turntime') || 0);
const savedTurnTimer = Number(loadPref('emberfall-turntimer') || 0);
if (Number.isFinite(shotTurnTimer) && shotTurnTimer >= 3 && shotTurnTimer <= 300) {
  ui.turnTimer = shotTurnTimer;
} else if (TIMER_CYCLE.includes(savedTurnTimer)) {
  ui.turnTimer = savedTurnTimer;
}
updatePauseTimerLabel();
const savedAnimSpeed = Number(loadPref('emberfall-animspeed') || 1);
if (SPEED_CYCLE.includes(savedAnimSpeed)) {
  ui.animSpeed = savedAnimSpeed;
  setAnimSpeed(savedAnimSpeed);
}
updatePauseSpeedLabel();
const savedHandSort = loadPref('emberfall-handsort');
if (SORT_CYCLE.includes(savedHandSort)) {
  ui.handSort = savedHandSort;
}
setInterval(tickTurnTimer, 200);
if (loadPref('emberfall-muted') === '1') {
  setMuted(true);
  els.muteBtn.classList.add('muted');
}

if (shotMode) {
  applyShotMode();
} else {
  addLog(state, rivalName() + ' waits across the table, embers rising.', 'info');
  refresh();
}
