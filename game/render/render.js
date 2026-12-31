// DOM rendering for Emberfall Duel: builds the table, both hands, HP
// and status chips, the intent banner, the chain meter, the log and the
// end overlay from engine state. Rendering never changes the rules —
// every number here comes from engine.js state or rival.js intent.

import { CARD_ART, CARD_LIBRARY, ELEMENT_SPIRITS, RELIC_LIBRARY, SHOP_SERVICES, elementDef, upgradeSymbolForKind } from '../card/cards.js';
import { locationTextFor, relicTextFor } from '../app/i18n.js';
import { canPlayCard, effectiveCost, energyForRound, previewCardImpact } from '../engine/engine.js';
import { RIVAL_PERSONAS, deploymentHint, isEliteStage, previewIntent } from '../rival/rival.js';

// Render caches: rebuilding a hand every refresh replays its deal-in
// animation and flickers the table. Each zone rebuilds only when the
// state its HTML depends on actually changed (uids are unique per card
// instance, so a new duel always misses the cache).
let lastRivalHandKey = '';
let lastPlayedRivalKey = '';
let lastPlayedPlayerKey = '';
let lastHandKey = '';
let lastDeckViewKey = '';
let lastRivalDeckViewKey = '';
let lastLogKey = '';
let lastEnergyKey = '';
let lastRivalStatusHtml = '';
let lastPlayerStatusHtml = '';
let lastChainKey = null;
let lastIntentKey = null;
let lastLocationKey = null;
let lastDetailKey = '';
let lastRewardKey = '';
let lastRelicKey = '';
let lastShopKey = '';
let lastPruneKey = '';
let lastFuseKey = '';
let lastDeployText = null;
let lastHandUids = new Set();
let lastHpKey = '';
let lastPileKey = '';
let lastRoundLabelText = '';
let lastRivalNameKey = '';
let lastEndTurnKey = '';
let lastPowerKey = '';
let lastSpiritKey = '';
let lastUpgradeKey = '';

// Codex discovery: card kinds the player has seen (hand, played, draft)
// are recorded and persisted; the codex shows the rest as silhouettes.
const seenKinds = loadSeenKinds();

function loadSeenKinds() {
  try {
    const raw = JSON.parse(window.localStorage.getItem('emberfall-seen') || '[]');
    return new Set(Array.isArray(raw) ? raw : []);
  } catch {
    return new Set();
  }
}

export function discoveredKinds() {
  return seenKinds;
}

function noteSeen(kind) {
  if (!kind || seenKinds.has(kind)) return;
  seenKinds.add(kind);
  try {
    window.localStorage.setItem('emberfall-seen', JSON.stringify([...seenKinds]));
  } catch {
    // storage unavailable: discovery lasts for this page only
  }
  const cell = document.querySelector('.codex-cell[data-kind="' + kind + '"]');
  if (cell) {
    cell.classList.remove('undiscovered');
    const nameEl = cell.querySelector('.codex-name');
    if (nameEl && cell.dataset.name) nameEl.textContent = cell.dataset.name;
    const subEl = cell.querySelector('.codex-sub');
    if (subEl && cell.dataset.small) subEl.textContent = cell.dataset.small;
  }
}

// High-contrast mode (round 65): toggles the hc-mode class the CSS
// contrast rules key off. main.js owns the preference + persistence;
// this only applies it to the document element.
// Large-text mode (round 76, B key): roomier type on the dense
// surfaces (CSS .large-text block); main.js owns the preference.
export function applyTextMode(on) {
  try {
    document.documentElement.classList.toggle('large-text', Boolean(on));
  } catch {
    // non-DOM contexts (tests) simply skip the class
  }
}

export function applyContrastMode(on) {
  try {
    document.documentElement.classList.toggle('hc-mode', Boolean(on));
  } catch {
    // non-DOM contexts (tests) simply skip the class
  }
}

// Language chrome (round 70): applies the i18n dictionary (app/
// i18n.js) to every element carrying data-lang-key. Only static
// chrome is keyed — dynamic texts (daily rival name, timers) and
// all game-data strings stay untouched by design.
export function applyLanguage(lang, strings, helpStrings) {
  const dict = (strings && strings[lang]) || (strings && strings.en) || {};
  try {
    document.querySelectorAll('[data-lang-key]').forEach((el) => {
      const value = dict[el.getAttribute('data-lang-key')];
      if (typeof value === 'string') el.innerHTML = value;
    });
    // Help body (round 74): the <ul> lines carry no per-line keys —
    // the HTML attribute budget cannot afford 45 more at <4200 raw
    // chars — so the lines swap by index from HELP_STRINGS (same
    // order as the static EN fallback in index.html).
    const lines = helpStrings && (helpStrings[lang] || helpStrings.en);
    if (Array.isArray(lines)) {
      document.querySelectorAll('#help-panel ul li').forEach((el, i) => {
        if (typeof lines[i] === 'string') el.innerHTML = lines[i];
      });
    }
  } catch {
    // non-DOM contexts (tests) simply skip
  }
}

// Intent announcement (round 74): the plain-text read of the rival
// intent for the aria-live region — same previewIntent source the
// visible banner uses, so ears and eyes hear the same threat.
// Status announcement (round 79, A key): the plain-text table
// read for the same aria-live region the intent mirror uses.
export function statusAnnouncementText(state) {
  if (!state) return '';
  const p = state.player;
  const r = state.rival;
  return 'You ' + Math.max(0, p.hp) + '/' + p.maxHp + ' HP, shield ' + p.shield + ', ' + p.energy + ' energy. '
    + (state.rivalName || 'Rival') + ' ' + Math.max(0, r.hp) + '/' + r.maxHp + ' HP, shield ' + r.shield + '.';
}

export function intentAnnouncementText(state) {
  if (!state) return '';
  const intent = previewIntent(state);
  return intent ? (state.rivalName || 'Vesper') + ' intends: ' + intent.text : '';
}

// Turn timer clock face (main.js owns the countdown; this only formats).
export function formatTurnTimer(totalSeconds) {
  const seconds = Math.max(0, Math.ceil(totalSeconds || 0));
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

// Display order for the hand only — the engine hand array (actual draw
// order) never changes. main.js maps number keys through this same
// helper so position keys always play the card shown there.
const HAND_SORT_ELEMENTS = ['flame', 'grove', 'stone', 'tide'];

export function sortedHand(state, player, mode) {
  const cards = [...player.hand];
  if (mode === 'cost') {
    cards.sort((a, b) => effectiveCost(state, player, a) - effectiveCost(state, player, b));
  } else if (mode === 'element') {
    cards.sort((a, b) => HAND_SORT_ELEMENTS.indexOf(a.element) - HAND_SORT_ELEMENTS.indexOf(b.element)
      || effectiveCost(state, player, a) - effectiveCost(state, player, b));
  }
  return cards;
}

export function cacheElements() {
  const byId = (id) => document.getElementById(id);
  return {
    root: byId('game-root'),
    rivalHand: byId('rival-hand'),
    rivalPlayed: byId('rival-played'),
    playerPlayed: byId('player-played'),
    playerHand: byId('player-hand'),
    logList: byId('log-list'),
    rivalHpFill: byId('rival-hp-fill'),
    rivalHpText: byId('rival-hp-text'),
    rivalStatus: byId('rival-status'),
    rivalDeckCount: byId('rival-deck-count'),
    rivalPortrait: byId('rival-portrait'),
    rivalName: byId('rival-name'),
    rivalTitle: byId('rival-title'),
    intentKicker: byId('intent-kicker'),
    playerHpFill: byId('player-hp-fill'),
    playerHpText: byId('player-hp-text'),
    playerStatus: byId('player-status'),
    playerDeckCount: byId('player-deck-count'),
    playerPortrait: byId('player-portrait'),
    energyRow: byId('energy-row'),
    energyText: byId('energy-text'),
    roundLabel: byId('round-label'),
    ladderLabel: byId('ladder-label'),
    tipBox: byId('tip-box'),
    turnTimer: byId('turn-timer'),
    mulliganBar: byId('mulligan-bar'),
    mulliganText: byId('mulligan-text'),
    mulliganRedrawBtn: byId('mulligan-redraw-btn'),
    mulliganKeepBtn: byId('mulligan-keep-btn'),
    discardBtn: byId('discard-btn'),
    sortBtn: byId('sort-btn'),
    discardBar: byId('discard-bar'),
    chainMeter: byId('chain-meter'),
    intentBox: byId('intent-box'),
    intentText: byId('intent-text'),
    intentLive: byId('intent-live'),
    endTurnBtn: byId('end-turn-btn'),
    titleScreen: byId('title-screen'),
    endScreen: byId('end-screen'),
    endTitle: byId('end-title'),
    endSub: byId('end-sub'),
    endStats: byId('end-stats'),
    againBtn: byId('again-btn'),
    embers: byId('embers'),
    helpPanel: byId('help-panel'),
    muteBtn: byId('mute-btn'),
    undoBtn: byId('undo-btn'),
    fxBtn: byId('fx-btn'),
    soundBtn: byId('sound-btn'),
    pauseScreen: byId('pause-screen'),
    pauseTimerBtn: byId('pause-timer-btn'),
    pauseSpeedBtn: byId('pause-speed-btn'),
    pauseStats: byId('pause-stats'),
    pauseHistory: byId('pause-history'),
    detailScreen: byId('card-detail-screen'),
    detailBody: byId('card-detail-body'),
    powerBtn: byId('power-btn'),
    locationBanner: byId('location-banner'),
    rewardScreen: byId('reward-screen'),
    rewardChoices: byId('reward-choices'),
    relicScreen: byId('relic-screen'),
    relicChoices: byId('relic-choices'),
    relicSub: byId('relic-sub'),
    shopScreen: byId('shop-screen'),
    shopChoices: byId('shop-choices'),
    pruneScreen: byId('prune-screen'),
    pruneChoices: byId('prune-choices'),
    fuseScreen: byId('fuse-screen'),
    fuseChoices: byId('fuse-choices'),
    upgradeScreen: byId('upgrade-screen'),
    upgradeChoicesEl: byId('upgrade-choices'),
    deckViewer: byId('deck-viewer'),
    rivalDeckViewer: byId('rival-deck-viewer'),
    continueBtn: byId('continue-btn'),
    duelContinueBtn: byId('duel-continue-btn'),
    pauseSaveTitleBtn: byId('pause-save-title-btn'),
    pauseCopyBtn: byId('pause-copy-btn'),
    langBtn: byId('lang-btn'),
    storyProgress: byId('story-progress'),
    deployBar: byId('deploy-bar'),
    spiritBox: byId('spirit-box'),
    intentIcon: byId('intent-icon'),
    elementSpirits: byId('element-spirits'),
  };
}

export function elementIconSvg(elementKey, className) {
  const def = elementDef(elementKey);
  return (
    '<svg class="element-icon ' + (className || '') + '" viewBox="0 0 48 48" aria-hidden="true">' +
    '<g fill="' + def.color + '">' + def.icon + '</g></svg>'
  );
}

// The card's own sigil: one silhouette per kind in its element colour, so
// same-element cards never look alike. Falls back to the element icon.
export function kindArtSvg(kind, elementKey) {
  const def = elementDef(elementKey);
  const art = CARD_ART[kind];
  if (!art) return elementIconSvg(elementKey, 'card-art-icon');
  return (
    '<svg class="element-icon card-art-icon" viewBox="0 0 48 48" style="color:' + def.color + '" aria-hidden="true">' +
    '<g fill="' + def.color + '">' + art + '</g></svg>'
  );
}

// Small table symbols (round 37): chips and intents lead with a glyph
// so the state reads before the two-word label does.
function chipIconSvg(artKey, color) {
  const art = CARD_ART[artKey];
  if (!art) return '';
  return '<svg class="chip-icon" viewBox="0 0 48 48" aria-hidden="true" style="color:' + color + '"><g fill="currentColor">' + art + '</g></svg>';
}

// NEXT-chip glyphs (round 81): one sigil per pending kind so the
// dawn gifts read by shape before the NEXT label does.
const PENDING_ART = {
  damage: ['emberSnap', '#ffe3d3'],
  heal: ['tideMend', '#dff2ff'],
  shield: ['stoneGuard', '#bfe0ff'],
  draw: ['galeStep', '#ffe9c4'],
  weak: ['syphon', '#e4e0ff'],
  thorns: ['briarPatch', '#dcf3df'],
  burn: ['emberSnap', '#ffe3d3'],
  energy: ['bankedSpark', '#fff3c4'],
};

function pendingChipIcon(kind) {
  const art = PENDING_ART[kind];
  return art ? chipIconSvg(art[0], art[1]) : '';
}

function statusChipsHtml(side) {
  let chips = '';
  if (side.shield > 0) chips += '<span class="chip chip-shield">' + chipIconSvg('stoneGuard', '#bfe0ff') + 'Shield ' + side.shield + '</span>';
  if (side.burn > 0) chips += '<span class="chip chip-burn">' + chipIconSvg('emberSnap', '#ffe3d3') + 'Burning ' + side.burn + '</span>';
  if (side.thorns > 0) chips += '<span class="chip chip-thorns">' + chipIconSvg('briarPatch', '#dcf3df') + 'Thorns ' + side.thorns + '</span>';
  if (side.weak > 0) chips += '<span class="chip chip-weak">' + chipIconSvg('syphon', '#e4e0ff') + 'Weakened ' + side.weak + '</span>';
  for (const pending of side.pendingNext || []) {
    chips += '<span class="chip chip-pending">' + pendingChipIcon(pending.kind) + 'NEXT ' + (pending.kind === 'damage' ? '−' : '+') + pending.amount + (pending.kind === 'heal' ? ' HP' : pending.kind === 'damage' ? ' HIT' : pending.kind === 'draw' ? ' CARD' : pending.kind === 'weak' ? ' WEAK' : pending.kind === 'thorns' ? ' THORNS' : pending.kind === 'burn' ? ' BURN' : ' ◆') + '</span>';
  }
  for (const relicId of side.relics || []) {
    const def = RELIC_LIBRARY[relicId];
    if (def) chips += '<span class="chip chip-relic"><svg class="chip-icon" viewBox="0 0 48 48" aria-hidden="true"><g fill="#ffe9c4">' + def.icon + '</g></svg>' + def.name + '</span>';
  }
  return chips;
}

// One small face per table spirit: shared round face, element hair.
export function spiritArtSvg(elementKey) {
  const def = elementDef(elementKey);
  const hair = {
    flame: '<path d="M24 4c2 6 8 8 8 14a8 8 0 1 1-16 0c0-4 2-6 4-8 0 3 1 4 3 5-1-4 0-8 1-11z" fill="#ff7a33"/>',
    tide: '<path d="M10 22c5-9 10-11 14-6 3-6 9-7 14-2 3 3 2 8-1 10-4-3-8-3-11 1-3-4-8-4-12 0-3 3-5 0-4-3z" fill="#2e7fd1"/>',
    grove: '<path d="M24 3C16 6 10 13 10 20c7-1 12-6 14-13 2 7 7 12 14 13 0-7-6-14-14-17z" fill="#3d9b4f"/><path d="M24 7v10" stroke="#1c5c2a" stroke-width="2.4" stroke-linecap="round"/>',
    stone: '<path d="M14 18l6-12 5 8 5-10 5 10 5-8 4 12-8 4H22z" fill="#7b6fd0"/>',
  }[elementKey] || '';
  return (
    '<svg class="spirit-art" viewBox="0 0 48 48" aria-hidden="true" style="color:' + def.color + '">' +
    '<circle cx="24" cy="29" r="13" fill="#f7ecd2" stroke="currentColor" stroke-width="2.4"/>' + hair +
    '<circle cx="19.5" cy="29" r="2" fill="' + def.deep + '"/><circle cx="28.5" cy="29" r="2" fill="' + def.deep + '"/>' +
    '<path d="M20 35c2.4 2 5.6 2 8 0" fill="none" stroke="' + def.deep + '" stroke-width="2" stroke-linecap="round"/></svg>'
  );
}

// Intent glyph per banner kind, drawn from a card sigil silhouette.
const INTENT_ART = {
  lethal: ['wardbreaker', 'flame'],
  mend: ['tideMend', 'tide'],
  counter: ['counterwave', 'tide'],
  guard: ['stoneGuard', 'stone'],
  gather: ['kindling', 'flame'],
  burning: ['emberSnap', 'flame'],
  enrage: ['phoenixSigil', 'flame'],
  hush: ['dawnward', 'stone'],
  frostbite: ['slowChill', 'tide'],
  tithe: ['emberTithe', 'flame'],
  echo: ['echoSigil', 'tide'],
  bell: ['emberSnap', 'flame'],
  mirror: ['frostSnare', 'tide'],
  crowned: ['runeWard', 'stone'],
  mantle: ['anchorstone', 'stone'],
  drainward: ['syphon', 'stone'],
  warded: ['tideMend', 'tide'],
  smolder: ['slowBurn', 'flame'],
  surge: ['bankedSpark', 'flame'],
  feast: ['feastbloom', 'grove'],
  greedy: ['anchorstone', 'stone'],
  briar: ['heartthorn', 'grove'],
  strike: ['glassDagger', 'tide'],
  waiting: ['syphon', 'stone'],
};

function costBadgeHtml(cost) {
  if (cost === 0) return '<span class="cost-free">FREE</span>';
  let gems = '';
  for (let i = 0; i < cost; i++) gems += '<span class="cost-gem"></span>';
  return '<span class="cost-gems">' + gems + '</span>';
}

// Badge symbols (round 76): one glyph per preview label so the
// hand reads by shape before text; unknown labels fall back bare.
const BADGE_SYMBOLS = { HITS: '⚔', HEALS: '✚', '+SHIELD': '◆', NEXT: '→', REFLECTS: '↩', DRAWS: '↓', STEALS: '←', ECHO: '≈', THORNS: '✿', '+ENERGY': '⚡' };

export function badgeSymbol(label) {
  return BADGE_SYMBOLS[label] || '';
}

export function cardHtml(card, options) {
  const def = elementDef(card.element);
  const badges = [];
  const impact = options.impact || null;
  // The exact-number badge goes first and subsumes the state badges behind
  // it (its number already includes chain, advantage and counter bonuses),
  // so a hand card never needs more than two badge rows.
  if (impact) badges.push('<span class="card-badge badge-impact">' + (badgeSymbol(impact.label) ? badgeSymbol(impact.label) + ' ' : '') + impact.label + ' ' + impact.amount + '</span>');
  if (card.up) {
    const upSym = upgradeSymbolForKind(card.kind) || '▲';
    const upLvl = card.up2 ? 2 : 1;
    badges.push('<span class="card-badge badge-up">' + upSym.repeat(upLvl) + ' +' + upLvl + '</span>');
  }
  if (options.damageDealt > 0) badges.push('<span class="card-badge badge-impact">⚔ HIT ' + options.damageDealt + '</span>');
  if (options.kindledBonus) badges.push('<span class="card-badge badge-kindled">✦ KINDLED +3</span>');
  if (!impact && options.chainCount > 0 && !options.advantage) badges.push('<span class="card-badge badge-chain">CHAIN +' + options.chainCount + '</span>');
  if (options.counterReady && !impact) badges.push('<span class="card-badge badge-counter">COUNTER READY</span>');
  if (options.sunReady && !impact) badges.push('<span class="card-badge badge-kindled">SUN CHARGE READY</span>');
  if (options.advantage && !impact) badges.push('<span class="card-badge badge-advantage">ADVANTAGE</span>');
  const cost = typeof options.effectiveCost === 'number' ? options.effectiveCost : card.cost;
  return (
    '<div class="card-face el-' + card.element + (card.foil ? ' foil' : '') + '" style="--el:' + def.color + ';--el-deep:' + def.deep + ';--el-soft:' + def.soft + '">' +
    '<div class="card-top">' + costBadgeHtml(cost) + '<span class="card-element-name">' + elementIconSvg(card.element, 'card-el-icon') + def.name + '</span></div>' +
    '<div class="card-name">' + card.name + '</div>' +
    '<div class="card-art">' + kindArtSvg(card.kind, card.element) + '</div>' +
    '<p class="card-text">' + card.text + '</p>' +
    '<div class="card-badges">' + badges.join('') + '</div>' +
    '</div>'
  );
}

function playedRowHtml(playedRecords, flipClass) {
  return playedRecords
    .map((record, index) => {
      const copy = { ...record };
      return (
        '<div class="played-card ' + flipClass + '" style="--play-index:' + index + '">' +
        cardHtml(copy, {
          effectiveCost: typeof copy.costPaid === 'number' ? copy.costPaid : copy.kindledBonus ? 0 : copy.cost,
          chainCount: copy.chainCount || 0,
          kindledBonus: !!copy.kindledBonus,
          counterReady: false,
          advantage: !!copy.advantage,
          damageDealt: copy.damageDealt || 0,
        }) +
        '</div>'
      );
    })
    .join('');
}

function fanTilt(index, count) {
  const mid = (count - 1) / 2;
  const offset = index - mid;
  return 'rotate(' + (offset * 3).toFixed(1) + 'deg) translateY(' + Math.abs(offset) * 5 + 'px)';
}

export function renderAll(els, state, ui) {
  const player = state.player;
  const rival = state.rival;

  for (const card of player.hand) noteSeen(card.kind);
  for (const record of ui.playerPlayedDisplay || []) noteSeen(record.kind);
  for (const record of ui.rivalPlayedDisplay || []) noteSeen(record.kind);
  for (const kind of ui.rewardChoices || []) noteSeen(kind);

  // Write caches (round 36): renderAll runs on every event, so only
  // touch these DOM nodes when their rendered value actually changed.
  const hpKey = rival.hp + '/' + rival.maxHp + '|' + player.hp + '/' + player.maxHp;
  if (hpKey !== lastHpKey) {
    els.rivalHpFill.style.width = Math.max(0, (rival.hp / rival.maxHp) * 100) + '%';
    els.rivalHpText.textContent = Math.max(0, rival.hp) + ' / ' + rival.maxHp + ' HP';
    els.playerHpFill.style.width = Math.max(0, (player.hp / player.maxHp) * 100) + '%';
    els.playerHpText.textContent = Math.max(0, player.hp) + ' / ' + player.maxHp + ' HP';
    lastHpKey = hpKey;
  }
  const rivalStatusHtml = statusChipsHtml(rival);
  if (rivalStatusHtml !== lastRivalStatusHtml) {
    els.rivalStatus.innerHTML = rivalStatusHtml;
    lastRivalStatusHtml = rivalStatusHtml;
  }
  const playerStatusHtml = statusChipsHtml(player);
  if (playerStatusHtml !== lastPlayerStatusHtml) {
    els.playerStatus.innerHTML = playerStatusHtml;
    lastPlayerStatusHtml = playerStatusHtml;
  }
  const pileKey = rival.deck.length + '/' + player.deck.length;
  if (pileKey !== lastPileKey) {
    els.rivalDeckCount.textContent = String(rival.deck.length);
    els.playerDeckCount.textContent = String(player.deck.length);
    lastPileKey = pileKey;
  }

  const rivalHandKey = rival.hand.map((card) => card.uid).join(',');
  if (rivalHandKey !== lastRivalHandKey) {
    els.rivalHand.innerHTML = rival.hand
      .map((unused, index) => '<div class="mini-back" style="--tilt:' + fanTilt(index, rival.hand.length) + '"><span></span></div>')
      .join('');
    lastRivalHandKey = rivalHandKey;
  }

  const rivalPlayedKey = (ui.rivalPlayedDisplay || []).map((record) => record.uid).join(',');
  if (rivalPlayedKey !== lastPlayedRivalKey) {
    els.rivalPlayed.innerHTML = playedRowHtml(ui.rivalPlayedDisplay || [], 'flip-in');
    lastPlayedRivalKey = rivalPlayedKey;
  }
  const playerPlayedKey = (ui.playerPlayedDisplay || []).map((record) => record.uid).join(',');
  if (playerPlayedKey !== lastPlayedPlayerKey) {
    els.playerPlayed.innerHTML = playedRowHtml(ui.playerPlayedDisplay || [], 'snap-in');
    lastPlayedPlayerKey = playerPlayedKey;
  }

  const playerTurn = ui.started && !state.over && state.turn === 'player' && !ui.busy;
  const displayHand = sortedHand(state, player, ui.handSort);
  const handKey = [
    displayHand.map((card) => card.uid).join(','),
    player.energy,
    player.hp,
    player.ctx.kindled ? 1 : 0,
    player.ctx.veil ? 1 : 0,
    player.charge,
    player.wasHitByFoe ? 1 : 0,
    player.burn,
    rival.lastPlayedElement || '',
    rival.shield,
    rival.burn,
    state.location ? state.location.kind : '',
    state.turn,
    ui.busy ? 1 : 0,
    ui.started ? 1 : 0,
    state.over ? 1 : 0,
    player.ctx.played.map((played) => played.element).join(','),
    (player.relics || []).join(','),
    ui.discardCostUid || '',
  ].join('|');
  if (handKey !== lastHandKey) {
  const previouslyDealt = lastHandUids;
  const cutCard = ui.discardCostUid ? player.hand.find((held) => held.uid === ui.discardCostUid) : null;
  els.playerHand.innerHTML = displayHand
    .map((card, index) => {
      const effCost = effectiveCost(state, player, card);
      const playable = playerTurn && canPlayCard(state, player, card);
      let classes = 'hand-card el-' + card.element;
      // Round 36 optimization: cards already on the table keep their
      // dealt pose instead of replaying the deal-in animation on every
      // rebuild — only freshly drawn uids animate in.
      if (previouslyDealt.has(card.uid)) classes += ' settled';
      if (playable) classes += ' playable';
      else if (ui.started && !state.over) classes += ' unaffordable';
      const counterReady = card.kind === 'counterwave' && player.wasHitByFoe;
      if (cutCard && card.uid === cutCard.uid) classes += ' cut-armed';
      else if (cutCard) classes += ' cut-target';
      if (card.kind === 'sunfallSigil' && player.charge >= 3 && ui.started) classes += ' sun-ready';
      if (ui.mulligan && ui.mulligan.picks.has(card.uid)) classes += ' mulligan-picked';
      return (
        '<button type="button" draggable="true" class="' + classes + '" data-card-uid="' + card.uid + '" ' +
        'style="--deal-delay:' + index * 70 + 'ms;--tilt:' + fanTilt(index, displayHand.length) + '" ' +
        'aria-label="Play ' + card.name + '">' +
        cardHtml(card, {
          effectiveCost: effCost,
          impact: !ui.started || state.over ? null
            : cutCard && card.uid !== cutCard.uid
              // Round 44/62: while a discard-cost cut is armed, each
              // candidate shows its exact number for discarding THAT
              // card — the only place it is previewed (never guessed).
              // Ember Cut labels CUT (damage), Tithe Cut labels HEALS.
              ? { label: cutCard.kind === 'titheCut' ? 'HEALS' : 'CUT', amount: (previewCardImpact(state, player, cutCard, card) || { amount: 0 }).amount }
              : previewCardImpact(state, player, card),
          chainCount: ui.started && card.kind !== 'sunfallSigil' ? player.ctx.played.filter((p) => p.element === card.element).length : 0,
          kindledBonus: card.element === 'flame' && card.kind !== 'kindling' && player.ctx.kindled,
          counterReady,
          sunReady: card.kind === 'sunfallSigil' && player.charge >= 3,
          advantage: card.kind !== 'sunfallSigil' && card.kind !== 'kindling' && card.kind !== 'rekindle' && elementDef(card.element).strongVs === rival.lastPlayedElement,
        }) +
        '<span class="key-hint">' + (index + 1) + '</span>' +
        '</button>'
      );
    })
    .join('');
    lastHandKey = handKey;
    lastHandUids = new Set(displayHand.map((card) => card.uid));
  }

  const maxEnergy = Math.max(energyForRound(state.round), player.energy);
  const energyKey = player.energy + '|' + maxEnergy;
  if (energyKey !== lastEnergyKey) {
    let gems = '';
    for (let i = 0; i < maxEnergy; i++) {
      gems += '<span class="energy-gem' + (i < player.energy ? ' filled' : '') + '"></span>';
    }
    els.energyRow.innerHTML = gems;
    els.energyText.textContent = player.energy + ' energy';
    lastEnergyKey = energyKey;
  }
  const roundText = 'Round ' + state.round;
  if (roundText !== lastRoundLabelText) {
    els.roundLabel.textContent = roundText;
    lastRoundLabelText = roundText;
  }
  if (els.turnTimer) {
    const timerShow = (ui.turnTimer || 0) > 0 && typeof ui.turnTimeLeft === 'number' && ui.started && !state.over && state.turn === 'player' && !ui.busy;
    els.turnTimer.hidden = !timerShow;
    if (timerShow) {
      const left = ui.turnTimeLeft;
      els.turnTimer.textContent = '⏱ ' + formatTurnTimer(left);
      els.turnTimer.classList.toggle('urgent', left <= 10);
    }
  }
  if (els.mulliganBar) {
    els.mulliganBar.hidden = !ui.mulligan;
    if (ui.mulligan) {
      if (els.mulliganText) els.mulliganText.textContent = 'Mulligan (' + ui.mulligan.picks.size + '/2): click cards to mark';
      if (els.mulliganRedrawBtn) els.mulliganRedrawBtn.disabled = ui.mulligan.picks.size === 0;
    }
  }
  if (els.discardBar) els.discardBar.hidden = !ui.discardArmed;
  if (els.discardBtn) {
    const canDiscard = ui.started && !state.over && state.turn === 'player' && !ui.busy && !ui.mulligan && !ui.discardUsed && player.hand.length > 0;
    els.discardBtn.disabled = !ui.discardArmed && !canDiscard;
    els.discardBtn.textContent = ui.discardArmed ? 'Cancel' : 'Discard';
    els.discardBtn.classList.toggle('armed', Boolean(ui.discardArmed));
  }
  if (els.sortBtn) {
    const sortLabels = { draw: 'Sort: Draw', cost: 'Sort: Cost', element: 'Sort: Element' };
    els.sortBtn.textContent = sortLabels[ui.handSort] || sortLabels.draw;
  }
  if (els.ladderLabel) {
    const stageIdx = ui.ladderStage || 0;
    const len = RIVAL_PERSONAS.length;
    const isBoss = stageIdx >= len && stageIdx % len === len - 1;
    const isElite = isEliteStage(stageIdx, len) && !isBoss;
    els.ladderLabel.textContent = ui.mode === 'ladder' && ui.started
      ? (stageIdx < len
          ? 'Ladder · Rival ' + (stageIdx + 1) + '/' + len + (isElite ? ' · ELITE' : '')
          : (isBoss ? 'Gauntlet · BOSS ' + (state.rivalName || 'boss') + ' · rival ' + (stageIdx + 1) : 'Gauntlet · ' + (isElite ? 'ELITE · ' : '') + 'loop rival ' + (stageIdx + 1)))
        + ((ui.ascension || 0) > 0 ? ' · Ascension ' + ui.ascension : '')
      : ((ui.ascension || 0) > 0 && ui.started ? 'Ascension ' + ui.ascension : '');
  }

  // Table spirit (round 37): the spirit of the location element — or
  // of the last element you played — with its advantage arrow. One
  // short symbolic line replaces the static triangle hint.
  if (els.spiritBox) {
    const showSpirit = Boolean(ui.started && !state.over);
    els.spiritBox.hidden = !showSpirit;
    if (showSpirit) {
      const lastPlayed = (ui.playerPlayedDisplay || []).slice(-1)[0];
      const spiritElement = lastPlayed ? lastPlayed.element : (state.location ? state.location.element : 'flame');
      const spiritKey = spiritElement;
      if (spiritKey !== lastSpiritKey) {
        const spirit = ELEMENT_SPIRITS[spiritElement];
        const def = elementDef(spiritElement);
        els.spiritBox.style.setProperty('--el', def.color);
        els.spiritBox.innerHTML = spiritArtSvg(spiritElement)
          + '<span><b>' + spirit.name + '</b> · ' + def.name + ' ▸ ' + elementDef(def.strongVs).name + '</span>';
        lastSpiritKey = spiritKey;
      }
    }
  }

  if (els.tipBox) {
    els.tipBox.hidden = !ui.tip;
    if (ui.tip) els.tipBox.textContent = ui.tip;
  }

  if (els.deployBar) {
    const hovered = ui.hoverCardUid ? player.hand.find((card) => card.uid === ui.hoverCardUid) : null;
    let deployText = hovered && ui.started && !state.over ? deploymentHint(state, player, hovered) : '';
    if (deployText && ui.discardCostUid && hovered && hovered.uid !== ui.discardCostUid) {
      const armedCut = player.hand.find((card) => card.uid === ui.discardCostUid);
      const projected = armedCut ? previewCardImpact(state, player, armedCut, hovered) : null;
      if (projected) deployText = armedCut.name + ' · discard ' + hovered.name + ' → ' + projected.label + ' ' + projected.amount + '.';
    }
    if (deployText !== lastDeployText) {
      els.deployBar.hidden = !deployText;
      if (deployText) els.deployBar.textContent = deployText;
      lastDeployText = deployText;
    }
  }

  const playedNow = ui.playerPlayedDisplay || [];
  const chainKey = player.ctx.kindled && state.turn === 'player' && !state.over
    ? 'kindled'
    : playedNow.length > 0
      ? 'played:' + playedNow.map((record) => record.uid).join(',') + '|sun' + player.charge
      : player.charge > 0 ? 'charge:' + player.charge : 'default';
  if (chainKey !== lastChainKey) {
    if (player.ctx.kindled && state.turn === 'player' && !state.over) {
      els.chainMeter.innerHTML =
        '<span class="chain-title">Kindled!</span> Next Flame is FREE and +3.';
    } else if (playedNow.length > 0) {
      const icons = playedNow.map((record) => elementIconSvg(record.element, 'chain-icon')).join('');
      els.chainMeter.innerHTML =
        '<span class="chain-title">Played:</span><span class="chain-icons">' + icons + '</span>' +
        '<span class="chain-title"> Sun ' + player.charge + '/3</span>';
    } else if (player.charge > 0) {
      els.chainMeter.innerHTML =
        '<span class="chain-title">Sun Charge ' + player.charge + '/3.</span> Chain plays to unleash Sunfall Sigil.';
    } else {
      els.chainMeter.innerHTML = '<span class="chain-title">Chain same-element cards for bonuses.</span>';
    }
    lastChainKey = chainKey;
  }

  const rivalNameKey = (state.rivalName || 'Vesper') + '|' + (state.rivalTitle || 'the Ember Witch');
  if (rivalNameKey !== lastRivalNameKey) {
    if (els.rivalName) els.rivalName.textContent = (state.rivalName || 'Vesper').toUpperCase();
    if (els.rivalTitle) els.rivalTitle.textContent = state.rivalTitle || 'the Ember Witch';
    if (els.intentKicker) els.intentKicker.textContent = (state.rivalName || 'Vesper') + ' intends';
    lastRivalNameKey = rivalNameKey;
  }

  const intentKey = ui.intent ? ui.intent.kind + '|' + ui.intent.text : '';
  if (intentKey !== lastIntentKey) {
    if (ui.intent) {
      els.intentText.textContent = ui.intent.text;
      // aria-live mirror (round 74): polite announcement on change.
      if (els.intentLive) els.intentLive.textContent = (state.rivalName || 'Vesper') + ' intends: ' + ui.intent.text;
      els.intentBox.className = 'intent intent-' + ui.intent.kind;
      els.intentBox.style.display = '';
      if (els.intentIcon) {
        const art = INTENT_ART[ui.intent.kind];
        els.intentIcon.innerHTML = art ? kindArtSvg(art[0], art[1]).replace('card-art-icon', '') : '';
      }
    } else {
      els.intentBox.style.display = 'none';
    }
    lastIntentKey = intentKey;
  }

  if (state.location && els.locationBanner) {
    // Location text follows the UI language (round 75); the cache
    // key carries the language so a toggle repaints the banner.
    const locationKey = state.location.kind + '|' + (ui.lang || 'en');
    if (locationKey !== lastLocationKey) {
      // Element glyph (round 81): the banner leads with the seat's
      // element sigil so the table reads before the name does.
      els.locationBanner.innerHTML = elementIconSvg(state.location.element, 'location-icon') + '<span>' + state.location.name + ' — ' + locationTextFor(state.location, ui.lang) + '</span>';
      els.locationBanner.style.borderColor = elementDef(state.location.element).color;
      lastLocationKey = locationKey;
    }
    els.locationBanner.style.display = '';
  } else if (els.locationBanner) {
    els.locationBanner.style.display = 'none';
    lastLocationKey = null;
  }

  // Deck viewer (help panel): every card you own right now, grouped by
  // kind across deck, hand and discard so prune/draft choices are informed.
  if (els.deckViewer) {
    // Round 54 (measured constructively): cache hits used to pay the
    // full Map counting + sorted key build on every renderAll. The
    // signature is a uid concat only; counting runs on a miss alone.
    // Node micro-benchmark of this path: ~500-600ms -> ~45ms per 50k
    // cache-hit evaluations (not a browser frame-time claim). Any pile
    // change alters the uid order, so a miss is never skipped wrongly.
    let deckSig = '';
    for (const card of player.deck) deckSig += card.uid + ',';
    for (const card of player.hand) deckSig += card.uid + ',';
    for (const card of player.discard) deckSig += card.uid + ',';
    // Exhaust pile (round 66): exhausted cards are still owned, so
    // they count in the viewer and change its signature like any pile.
    for (const card of player.exhaust || []) deckSig += card.uid + ',';
    if (deckSig !== lastDeckViewKey) {
      const counts = new Map();
      for (const card of [...player.deck, ...player.hand, ...player.discard, ...(player.exhaust || [])]) {
        const entry = counts.get(card.kind) || { name: card.name, total: 0, foil: 0, up: 0 };
        entry.total += 1;
        if (card.foil) entry.foil += 1;
        if (card.up) entry.up += 1;
        if (card.up2) entry.up += 1;
        counts.set(card.kind, entry);
      }
      els.deckViewer.innerHTML = [...counts.entries()]
        .map(([kind, e]) => ({ kind, ...e }))
        .sort((a, b) => (a.name < b.name ? -1 : 1))
        .map((e) => '<span>' + e.name + ' ×' + e.total + (e.foil > 0 ? ' <b class="foil-mark">✦' + e.foil + '</b>' : '') + (e.up > 0 ? ' <b class="up-mark">' + (upgradeSymbolForKind(e.kind) || '▲') + e.up + '</b>' : '') + '</span>')
        .join('');
      lastDeckViewKey = deckSig;
    }
  }

  // Rival discard viewer: only cards already seen on the table (their
  // discard pile), so planning against their deck stays honest.
  if (els.rivalDeckViewer) {
    let rivalSig = '';
    for (const card of rival.discard) rivalSig += card.uid + ',';
    if (rivalSig !== lastRivalDeckViewKey) {
      const rivalCounts = new Map();
      for (const card of rival.discard) {
        const entry = rivalCounts.get(card.kind) || { name: card.name, total: 0 };
        entry.total += 1;
        rivalCounts.set(card.kind, entry);
      }
      els.rivalDeckViewer.innerHTML = rivalCounts.size > 0
        ? [...rivalCounts.values()].sort((a, b) => (a.name < b.name ? -1 : 1)).map((e) => '<span>' + e.name + ' ×' + e.total + '</span>').join('')
        : '<span>nothing seen yet</span>';
      lastRivalDeckViewKey = rivalSig;
    }
  }

  const recentLog = state.log.slice(-3);
  const logKey = state.log.length + '|' + recentLog.map((entry) => entry.tone + ':' + entry.text).join('|');
  if (logKey !== lastLogKey) {
    els.logList.innerHTML = recentLog
      .map((entry) => '<li class="log-' + entry.tone + '">' + entry.text + '</li>')
      .join('');
    lastLogKey = logKey;
  }

  let endTurnDisabled;
  let endTurnText;
  if (state.over) {
    endTurnDisabled = true;
    endTurnText = state.winner === player ? 'Victory!' : 'Defeat';
  } else if (!ui.started) {
    endTurnDisabled = true;
    endTurnText = 'End turn';
  } else if (ui.busy || state.turn === 'rival') {
    endTurnDisabled = true;
    endTurnText = (state.rivalName || 'Vesper') + ' is playing…';
  } else {
    endTurnDisabled = false;
    endTurnText = 'End turn';
  }
  const endTurnKey = endTurnDisabled + '|' + endTurnText;
  if (endTurnKey !== lastEndTurnKey) {
    els.endTurnBtn.disabled = endTurnDisabled;
    els.endTurnBtn.textContent = endTurnText;
    lastEndTurnKey = endTurnKey;
  }

  if (els.powerBtn) {
    const powerReady = ui.started && !state.over && state.turn === 'player' && !ui.busy && !ui.rewardChoices && !player.powerUsed && player.energy >= 2;
    const powerText = player.powerUsed ? 'Spark spent' : '✦ Spark · 2';
    const powerKey = (!powerReady) + '|' + powerText + '|' + !!player.powerUsed;
    if (powerKey !== lastPowerKey) {
      els.powerBtn.disabled = !powerReady;
      els.powerBtn.textContent = powerText;
      els.powerBtn.classList.toggle('spent', !!player.powerUsed);
      lastPowerKey = powerKey;
    }
  }

  if (ui.rewardChoices && ui.rewardChoices.length > 0) {
    els.rewardScreen.hidden = false;
    const rewardKey = ui.rewardChoices.join(',');
    if (rewardKey !== lastRewardKey) {
      els.rewardChoices.innerHTML = ui.rewardChoices
        .map((kind) => {
          const def = CARD_LIBRARY[kind];
          const pseudo = { uid: 'reward-' + kind, kind, name: def.name, element: def.element, cost: def.cost, text: def.text };
          return '<button type="button" class="reward-choice" data-reward-kind="' + kind + '" aria-label="Draft ' + def.name + '">' + cardHtml(pseudo, { effectiveCost: def.cost }) + '</button>';
        })
        .join('');
      lastRewardKey = rewardKey;
    }
  } else {
    els.rewardScreen.hidden = true;
    lastRewardKey = '';
  }

  if (ui.relicChoices && ui.relicChoices.length > 0) {
    els.relicScreen.hidden = false;
    const relicKey = ui.relicChoices.join(',') + '|' + (ui.lang || 'en');
    if (relicKey !== lastRelicKey) {
      els.relicChoices.innerHTML = ui.relicChoices
        .map((relicId) => {
          const def = RELIC_LIBRARY[relicId];
          return (
            '<button type="button" class="relic-choice" data-relic-id="' + relicId + '" aria-label="Take ' + def.name + '">' +
            '<svg class="relic-icon" viewBox="0 0 48 48" aria-hidden="true"><g fill="#b8862e">' + def.icon + '</g></svg>' +
            '<span class="relic-name">' + def.name + '</span><span class="relic-text">' + relicTextFor(def, ui.lang) + '</span></button>'
          );
        })
        .join('');
      lastRelicKey = relicKey;
    }
  } else {
    els.relicScreen.hidden = true;
    lastRelicKey = '';
  }

  els.root.classList.toggle('ended-win', state.over && state.winner === player);
  els.root.classList.toggle('ended-loss', state.over && state.winner === rival);
  if (ui.shopChoices && ui.shopChoices.length > 0) {
    els.shopScreen.hidden = false;
    const shopKey = ui.shopChoices.join(',');
    if (shopKey !== lastShopKey) {
      els.shopChoices.innerHTML = ui.shopChoices
        .map((shopId) => {
          const def = SHOP_SERVICES[shopId];
          return (
            '<button type="button" class="relic-choice" data-shop-id="' + shopId + '" aria-label="' + def.name + '">' +
            '<svg class="relic-icon" viewBox="0 0 48 48" aria-hidden="true"><g fill="#b8862e">' + def.icon + '</g></svg>' +
            '<span class="relic-name">' + def.name + '</span><span class="relic-text">' + relicTextFor(def, ui.lang) + '</span></button>'
          );
        })
        .join('');
      lastShopKey = shopKey;
    }
  } else {
    els.shopScreen.hidden = true;
    lastShopKey = '';
  }

  if (els.pruneScreen && ui.pruneChoices && ui.pruneChoices.length > 0) {
    els.pruneScreen.hidden = false;
    const pruneKey = ui.pruneChoices.map((e) => e.kind + ':' + e.count).join(',');
    if (pruneKey !== lastPruneKey) {
      els.pruneChoices.innerHTML = ui.pruneChoices
        .map((entry) => {
          const def = CARD_LIBRARY[entry.kind];
          return (
            '<button type="button" class="relic-choice prune-choice" data-prune-kind="' + entry.kind + '" aria-label="Remove one ' + def.name + '">' +
            kindArtSvg(entry.kind, def.element) +
            '<span class="relic-name">' + def.name + ' ×' + entry.count + '</span><span class="relic-text">' + elementDef(def.element).name + ' · remove one</span></button>'
          );
        })
        .join('');
      lastPruneKey = pruneKey;
    }
  } else if (els.pruneScreen) {
    els.pruneScreen.hidden = true;
    lastPruneKey = '';
  }

  if (els.fuseScreen && ui.fuseChoices && ui.fuseChoices.length > 0) {
    els.fuseScreen.hidden = false;
    const fuseKey = ui.fuseChoices.map((o) => o.result + ':' + o.countA + '/' + o.countB).join(',');
    if (fuseKey !== lastFuseKey) {
      els.fuseChoices.innerHTML = ui.fuseChoices
        .map((option) => {
          const resultDef = CARD_LIBRARY[option.result];
          const [a, b] = option.components;
          const names = CARD_LIBRARY[a].name + ' + ' + CARD_LIBRARY[b].name;
          return (
            '<button type="button" class="relic-choice prune-choice' + (option.available ? '' : ' fuse-unavailable') + '" data-fuse-result="' + option.result + '"' + (option.available ? '' : ' disabled') + ' aria-label="Fuse ' + names + ' into ' + resultDef.name + '">' +
            kindArtSvg(option.result, resultDef.element) +
            '<span class="relic-name">' + resultDef.name + '</span><span class="relic-text">' + names + ' → this card</span>' +
            '<span class="relic-text">' + elementDef(resultDef.element).name + ' · you hold ' + option.countA + ' + ' + option.countB + (option.available ? ' · deck −1' : ' · missing an ingredient') + '</span></button>'
          );
        })
        .join('');
      lastFuseKey = fuseKey;
    }
  } else if (els.fuseScreen) {
    els.fuseScreen.hidden = true;
    lastFuseKey = '';
  }

  if (els.upgradeScreen && ui.upgradeChoices && ui.upgradeChoices.length > 0) {
    els.upgradeScreen.hidden = false;
    const upgradeKey = ui.upgradeChoices.map((o) => o.kind + ':' + o.count).join(',');
    if (upgradeKey !== lastUpgradeKey) {
      els.upgradeChoicesEl.innerHTML = ui.upgradeChoices
        .map((option) => {
          const def = CARD_LIBRARY[option.kind];
          return (
            '<button type="button" class="relic-choice prune-choice" data-upgrade-kind="' + option.kind + '" aria-label="Upgrade ' + def.name + '">' +
            kindArtSvg(option.kind, def.element) +
            '<span class="relic-name">' + def.name + ' ×' + option.count + '</span><span class="relic-text">' + elementDef(def.element).name + ' · ' + (option.symbol || '▲').repeat(option.level || 1) + ' +' + (option.level || 1) + ' ' + (option.symbol === '◆' ? 'shield' : option.symbol === '✚' ? 'heal' : 'hit') + '</span></button>'
          );
        })
        .join('');
      lastUpgradeKey = upgradeKey;
    }
  } else if (els.upgradeScreen) {
    els.upgradeScreen.hidden = true;
    lastUpgradeKey = '';
  }

  for (const rivalId of ['vesper', 'bramble', 'odile', 'sable', 'ivo', 'kael', 'mira', 'fenna', 'maela', 'mirren', 'varro', 'kettil', 'ysolt', 'maren', 'rhea', 'ossa']) {
    els.root.classList.toggle('rival-' + rivalId, state.rivalPersonaId === rivalId);
  }
  if (els.undoBtn) {
    els.undoBtn.disabled = !(ui.undoSnapshot && ui.started && !state.over && state.turn === 'player' && !ui.busy);
  }
  if (els.detailScreen) {
    if (ui.detail) {
      els.detailScreen.hidden = false;
      if (ui.detail.key !== lastDetailKey) {
        els.detailBody.innerHTML =
          '<div class="detail-card-wrap">' +
          cardHtml(ui.detail.card, { effectiveCost: ui.detail.effCost, impact: ui.detail.impact }) +
          '</div>' +
          (ui.detail.lines.length > 0 ? '<ul class="detail-lines">' + ui.detail.lines.map((line) => '<li>' + line + '</li>').join('') + '</ul>' : '');
        lastDetailKey = ui.detail.key;
      }
    } else {
      els.detailScreen.hidden = true;
      lastDetailKey = '';
    }
  }

  els.root.classList.toggle('title-open', !ui.started);
  els.root.classList.toggle('fx-calm', ui.fxQuality === 'still');
  els.root.classList.toggle('fx-reduced', ui.fxQuality === 'reduced');
  if (els.fxBtn) {
    const fxLabel = ui.fxQuality === 'still' ? 'still' : ui.fxQuality === 'reduced' ? 'reduced' : 'full';
    els.fxBtn.setAttribute('aria-label', 'Animation quality: ' + fxLabel);
    els.fxBtn.setAttribute('title', 'Animations: ' + fxLabel + ' (click to cycle)');
    els.fxBtn.classList.toggle('dimmed', ui.fxQuality !== 'full');
  }
  if (els.soundBtn) {
    const soundLabel = ui.soundMode === 'hum' ? 'hum only' : ui.soundMode === 'melody' ? 'melody only' : 'hum + melody';
    els.soundBtn.setAttribute('aria-label', 'Sound: ' + soundLabel);
    els.soundBtn.setAttribute('title', 'Sound: ' + soundLabel + ' (click to cycle)');
    els.soundBtn.classList.toggle('dimmed', ui.soundMode !== 'full');
  }
  if (els.pauseScreen) els.pauseScreen.hidden = !ui.paused;
}

export function renderEndOverlay(els, state, challengeSeed) {
  const playerWon = state.winner === state.player;
  els.endTitle.textContent = playerWon ? 'VICTORY' : 'DEFEAT';
  els.endSub.textContent = playerWon
    ? (state.rivalName || 'Vesper') + ' falls. The table is yours.'
    : 'The ember takes you — this time.';
  const stats = state.player.stats;
  const rows = [
    ['Rounds fought', String(state.round)],
    ['Damage dealt', String(stats.damageDealt)],
    ['Cards played', String(stats.cardsPlayed)],
    ['Best turn', stats.bestTurnCards + ' cards in one turn'],
    ['Healing used', String(stats.healsUsed)],
    ['Element advantages', String(stats.advantages || 0)],
    // Challenge seed (round 73): the shared-table number on the end
    // screen too, so a seeded run can be re-dealt from the finish.
    ...(challengeSeed > 0 ? [['Challenge seed', String(state.seed)]] : []),
  ];
  els.endStats.innerHTML = rows
    .map((row) => '<div class="stat-row"><span>' + row[0] + '</span><strong>' + row[1] + '</strong></div>')
    .join('');
  els.endScreen.classList.toggle('win', playerWon);
  els.endScreen.classList.toggle('loss', !playerWon);
}
