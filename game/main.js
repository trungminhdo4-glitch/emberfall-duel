// Emberfall Duel bootstrap and turn orchestration: owns the duel state,
// runs the player's plays and Vesper's animated turns, narrates engine
// events into the log with sound and floating numbers, and sets up the
// deterministic screenshot states (?shot=play|title|win|loss&seed=N)
// the maker uses to capture the game's own screenshots.

import {
  addLog,
  applyDraftChoice,
  beginTurn,
  createDuel,
  draftChoices,
  endTurn,
  playCard,
  rollLocation,
  useHeroPower,
} from './engine.js';
import { pickNextRivalCard, previewIntent, rivalTaunt } from './rival.js';
import { cacheElements, renderAll, renderEndOverlay } from './render.js';
import { bindDuelControls, bindHandClicks } from './input.js';
import {
  burstAt,
  floatOver,
  playSound,
  setMuted,
  shakeElement,
  sleep,
  spawnEmbers,
} from './fx.js';
import { LOCATIONS, makeCard } from './cards.js';

const params = new URLSearchParams(window.location.search);
const shotMode = params.get('shot');
const shotSeed = Number(params.get('seed') || 7);

const els = cacheElements();
const endEmbers = document.getElementById('end-embers');

let state = createDuel(shotSeed);
let finishing = false;
let duelGeneration = 0;
let rewardResolve = null;
const ui = {
  started: false,
  busy: false,
  difficulty: 'adept',
  rewardChoices: null,
  intent: null,
  playerPlayedDisplay: [],
  rivalPlayedDisplay: [],
};

function refresh() {
  ui.intent = ui.started && !state.over ? previewIntent(state) : null;
  renderAll(els, state, ui);
}

function isPlayerSide(side) {
  return side === state.player;
}

function toneFor(side) {
  return isPlayerSide(side) ? 'player' : 'rival';
}

function describePlayedCard(side, playedRecord) {
  let line = (isPlayerSide(side) ? 'You play ' : 'Vesper plays ') + playedRecord.name;
  if (playedRecord.kindledBonus) line += ' — KINDLED +3!';
  else if (playedRecord.chainCount > 0) line += ' — chain bonus!';
  addLog(state, line, toneFor(side));
}

function describeEvents(actorSide, foeSide, events) {
  for (const event of events) {
    switch (event.type) {
      case 'played':
        describePlayedCard(actorSide, event.card);
        playSound('play');
        break;
      case 'damage':
        if (event.hpDamage > 0) {
          floatOver(isPlayerSide(foeSide) ? els.playerPortrait : els.rivalPortrait, '-' + event.hpDamage, 'bad');
          burstAt(isPlayerSide(foeSide) ? els.playerPortrait : els.rivalPortrait);
          shakeElement(isPlayerSide(foeSide) ? els.playerPortrait : els.rivalPortrait);
          playSound('hit');
          addLog(state, (isPlayerSide(foeSide) ? 'You take ' : 'Vesper takes ') + event.hpDamage + ' damage.', 'bad');
        } else if (event.blocked > 0) {
          floatOver(isPlayerSide(foeSide) ? els.playerPortrait : els.rivalPortrait, event.blocked + ' blocked', 'shield');
          playSound('shield');
        }
        break;
      case 'reflected':
        addLog(state, 'Counterwave bites back for ' + event.amount + '!', 'info');
        break;
      case 'burn-applied':
        addLog(state, (isPlayerSide(foeSide) ? 'You are' : 'Vesper is') + ' Burning ' + event.burnTotal + '.', 'bad');
        playSound('burn');
        break;
      case 'shield':
        addLog(state, (isPlayerSide(actorSide) ? 'You gain ' : 'Vesper gains ') + event.amount + ' shield.', 'info');
        playSound('shield');
        break;
      case 'heal':
        if (event.amount > 0) {
          floatOver(isPlayerSide(actorSide) ? els.playerPortrait : els.rivalPortrait, '+' + event.amount, 'good');
          burstAt(isPlayerSide(actorSide) ? els.playerPortrait : els.rivalPortrait, { good: true });
          playSound('heal');
          addLog(state, (isPlayerSide(actorSide) ? 'You heal ' : 'Vesper heals ') + event.amount + '.', 'good');
        }
        break;
      case 'cleansed':
        addLog(state, (isPlayerSide(actorSide) ? 'Your' : "Vesper's") + ' Burning is cleansed!', 'good');
        break;
      case 'kindled':
        addLog(state, (isPlayerSide(actorSide) ? 'Your' : "Vesper's") + ' next Flame is kindled — free and +3!', 'info');
        break;
      case 'sunfall-ready':
        addLog(state, 'Sun Charge full — Sunfall Sigil is ready!', 'good');
        playSound('heal');
        break;
      case 'hero-power':
        addLog(state, (isPlayerSide(actorSide) ? 'You loose' : 'Vesper looses') + ' Spark Lance!', toneFor(actorSide));
        playSound('burn');
        break;
      case 'returned':
        addLog(state, 'Rekindle returns ' + event.cardName + ' to hand!', toneFor(actorSide));
        break;
      case 'pact':
        floatOver(isPlayerSide(actorSide) ? els.playerPortrait : els.rivalPortrait, '-' + event.amount, 'bad');
        addLog(state, (isPlayerSide(actorSide) ? 'You pay' : 'Vesper pays') + ' 3 HP for power!', toneFor(actorSide));
        break;
      case 'shield-stripped':
        if (event.amount > 0) {
          addLog(state, (isPlayerSide(actorSide) ? 'You strip' : 'Vesper strips') + ' ' + event.amount + ' shield!', toneFor(actorSide));
        }
        break;
      case 'thorns':
        floatOver(isPlayerSide(actorSide) ? els.playerPortrait : els.rivalPortrait, '-' + event.amount + ' THORNS', 'bad');
        burstAt(isPlayerSide(actorSide) ? els.playerPortrait : els.rivalPortrait);
        playSound('thorns');
        addLog(state, 'Thornwick bites back for ' + event.amount + '!', 'info');
        break;
      case 'thorns-set':
        addLog(state, (isPlayerSide(actorSide) ? 'You grow' : 'Vesper grows') + ' Thorns ' + event.amount + '!', toneFor(actorSide));
        playSound('shield');
        break;
      case 'syphon':
        if (event.amount > 0) {
          addLog(state, (isPlayerSide(actorSide) ? 'You syphon' : 'Vesper syphons') + ' ' + event.amount + ' shield away!', toneFor(actorSide));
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
    if (event.type !== 'burn-tick') continue;
    floatOver(isPlayerSide(side) ? els.playerPortrait : els.rivalPortrait, '-' + event.amount, 'bad');
    shakeElement(isPlayerSide(side) ? els.playerPortrait : els.rivalPortrait);
    playSound('burn');
    addLog(state, (isPlayerSide(side) ? 'You burn' : 'Vesper burns') + ' for ' + event.amount + '.', 'bad');
  }
}

async function finishDuel() {
  if (finishing) return;
  const generation = duelGeneration;
  finishing = true;
  ui.busy = false;
  refresh();
  await sleep(850);
  if (generation !== duelGeneration) return;
  renderEndOverlay(els, state);
  els.endScreen.hidden = false;
  if (state.winner === state.player) {
    playSound('win');
    spawnEmbers(endEmbers, 46, false);
    addLog(state, 'Victory! Vesper is beaten.', 'good');
  } else {
    playSound('lose');
    spawnEmbers(endEmbers, 0, false);
    addLog(state, 'Defeat. Vesper wins this duel.', 'bad');
  }
  refresh();
}

function waitForRewardPick() {
  return new Promise((resolve) => {
    rewardResolve = resolve;
  });
}

function pickReward(kind) {
  if (!ui.rewardChoices || !ui.rewardChoices.includes(kind)) return;
  const card = applyDraftChoice(state.player, kind);
  ui.rewardChoices = null;
  addLog(state, 'You draft ' + card.name + ' onto your deck.', 'good');
  playSound('draw');
  refresh();
  if (rewardResolve) {
    const resolve = rewardResolve;
    rewardResolve = null;
    resolve();
  }
}

async function playHeroPower() {
  if (!ui.started || ui.busy || state.over || state.turn !== 'player' || ui.rewardChoices) return;
  const result = useHeroPower(state, state.player);
  if (!result.ok) {
    shakeElement(els.powerBtn);
    refresh();
    return;
  }
  describeEvents(state.player, state.rival, result.events);
  refresh();
  if (state.over) await finishDuel();
}

async function playPlayerCard(cardUid) {
  if (!ui.started || ui.busy || state.over || state.turn !== 'player') return;
  const result = playCard(state, state.player, cardUid);
  if (!result.ok) {
    shakeElement(els.playerHand);
    addLog(state, 'Not enough energy for that card.', 'bad');
    refresh();
    return;
  }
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
  addLog(state, "Vesper's turn.", 'rival');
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
  const rivalDraft = applyDraftChoice(state.rival, draftChoices(state)[0]);
  addLog(state, 'Vesper drafts ' + rivalDraft.name + '.', 'rival');
  state.round += 1;
  const newLocation = rollLocation(state);
  addLog(state, 'The table shifts: ' + newLocation.name + ' — ' + newLocation.text, 'info');
  ui.rewardChoices = draftChoices(state);
  addLog(state, 'Draft a card onto your deck.', 'info');
  refresh();
  await waitForRewardPick();
  if (isStale()) return;
  state.turn = 'player';
  const playerBurnEvents = beginTurn(state, state.player);
  ui.playerPlayedDisplay = [];
  describeBurnTick(state.player, playerBurnEvents);
  ui.busy = false;
  refresh();
  addLog(state, 'Round ' + state.round + ' — your turn.', 'player');
  refresh();
  if (state.over) await finishDuel();
}

async function endPlayerTurn() {
  if (!ui.started || ui.busy || state.over || state.turn !== 'player') return;
  const generation = duelGeneration;
  addLog(state, 'You end your turn.', 'player');
  endTurn(state.player);
  refresh();
  await sleep(420);
  if (generation !== duelGeneration) return;
  await runRivalTurn();
}

function freshSeed() {
  return shotMode ? shotSeed : (Date.now() % 2147483647) + 1;
}

function startDuel(seed) {
  duelGeneration += 1;
  const difficulties = {
    apprentice: { rivalHp: 26, aggression: -4 },
    adept: { rivalHp: 30, aggression: 0 },
    archon: { rivalHp: 34, aggression: 4 },
  };
  state = createDuel(seed, difficulties[ui.difficulty] || difficulties.adept);
  finishing = false;
  ui.started = true;
  ui.busy = false;
  ui.rewardChoices = null;
  ui.playerPlayedDisplay = [];
  ui.rivalPlayedDisplay = [];
  els.titleScreen.hidden = true;
  els.endScreen.hidden = true;
  if (endEmbers) endEmbers.innerHTML = '';
  els.rivalPortrait.querySelectorAll('.staged-float, .staged-burst').forEach((el) => el.remove());
  els.playerPortrait.querySelectorAll('.staged-float, .staged-burst').forEach((el) => el.remove());
  // Turn coroutines from the previous duel are abandoned: the
  // generation token makes them bail at their next await, and a
  // reward wait left pending never resolves at all.
  addLog(state, 'A new duel begins against Vesper, the Ember Witch.', 'info');
  addLog(state, 'Chain elements, kindle flames, and mind her intent.', 'info');
  addLog(state, rivalTaunt(state), 'rival');
  refresh();
}

function toggleHelp() {
  els.helpPanel.hidden = !els.helpPanel.hidden;
}

function toggleMute() {
  setMuted(!(els.muteBtn.classList.contains('muted')));
  els.muteBtn.classList.toggle('muted', els.muteBtn.classList.contains('muted') ? false : true);
  const nowMuted = els.muteBtn.classList.contains('muted');
  setMuted(nowMuted);
  savePref('emberfall-muted', nowMuted ? '1' : '0');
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
  state.player.burn = 0;
  state.player.energy = 4;
  state.player.charge = 3;
  state.player.wasHitByFoe = true;
  state.player.hand = ['sunfallSigil', 'emberSnap', 'thornwick', 'counterwave', 'syphon'].map((kind) => makeCard(kind));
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
  addLog(state, 'Vesper plays Ember Snap — KINDLED +3!', 'rival');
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
  burstAt(els.rivalPortrait, { settled: true });
  burstAt(els.playerPortrait, { settled: true, good: true });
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
    state.player.stats = { damageDealt: 38, cardsPlayed: 21, bestTurnCards: 4, healsUsed: 3 };
  } else {
    state.player.hp = 0;
    state.rival.hp = 17;
    state.winner = state.rival;
    state.player.stats = { damageDealt: 29, cardsPlayed: 19, bestTurnCards: 3, healsUsed: 2 };
  }
  state.player.energy = 5;
  state.rival.energy = 5;
  ui.playerPlayedDisplay = [playedRecordOf('burstbloom', 1, false), playedRecordOf('emberSnap', 0, true)];
  ui.rivalPlayedDisplay = [playedRecordOf('stoneGuard', 0), playedRecordOf('tideMend', 0)];
  addLog(state, playerWon ? 'Victory! Vesper is beaten.' : 'Defeat. Vesper wins this duel.', playerWon ? 'good' : 'bad');
  els.titleScreen.hidden = true;
}

function applyShotMode() {
  if (shotMode === 'play') {
    ui.started = true;
    stagePlayState();
    refresh();
  } else if (shotMode === 'win' || shotMode === 'loss') {
    ui.started = true;
    const playerWon = shotMode === 'win';
    stageEndState(playerWon);
    refresh();
    renderEndOverlay(els, state);
    els.endScreen.hidden = false;
    if (playerWon) spawnEmbers(endEmbers, 46, true);
  } else {
    ui.started = false;
    refresh();
  }
}

bindDuelControls({
  onStart: () => startDuel(freshSeed()),
  onEndTurn: () => { void endPlayerTurn(); },
  onRestart: () => startDuel(freshSeed()),
  onRestartKey: () => {
    if (ui.started) startDuel(freshSeed());
  },
  onCardKey: (index) => {
    if (ui.rewardChoices) {
      const kind = ui.rewardChoices[index];
      if (kind) pickReward(kind);
      return;
    }
    const card = state.player.hand[index];
    if (card) void playPlayerCard(card.uid);
  },
  onHeroPower: () => { void playHeroPower(); },
  onConfirm: () => {
    if (!ui.started) startDuel(freshSeed());
    else if (state.over) startDuel(freshSeed());
    else { void endPlayerTurn(); }
  },
  onToggleHelp: toggleHelp,
  onToggleMute: toggleMute,
});
bindHandClicks(els.playerHand, (uid) => { void playPlayerCard(uid); });
els.rewardChoices.addEventListener('click', (event) => {
  const btn = event.target.closest('[data-reward-kind]');
  if (btn) pickReward(btn.getAttribute('data-reward-kind'));
});

document.querySelectorAll('.diff-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    ui.difficulty = btn.getAttribute('data-diff') || 'adept';
    document.querySelectorAll('.diff-btn').forEach((other) => other.classList.toggle('selected', other === btn));
    savePref('emberfall-difficulty', ui.difficulty);
    playSound('draw');
  });
});

const savedDifficulty = loadPref('emberfall-difficulty');
if (savedDifficulty && ['apprentice', 'adept', 'archon'].includes(savedDifficulty)) {
  ui.difficulty = savedDifficulty;
  document.querySelectorAll('.diff-btn').forEach((btn) => {
    btn.classList.toggle('selected', btn.getAttribute('data-diff') === savedDifficulty);
  });
}
if (loadPref('emberfall-muted') === '1') {
  setMuted(true);
  els.muteBtn.classList.add('muted');
}

if (shotMode) {
  applyShotMode();
} else {
  addLog(state, 'Vesper waits across the table, embers rising.', 'info');
  refresh();
}
