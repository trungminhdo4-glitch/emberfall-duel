// Emberfall Duel — mid-duel save (round 52, "31b").
// Separate versioned key (`emberfall-duel-save` v1) from the between-
// falls run save: a full duel snapshot taken only at the start of the
// player's turn (the one moment with no card half-played, ctx fresh,
// rival intent recomputed on resume). The rng stream position rides
// along via the makeRng state box, and card uids are reserved on load
// so minted cards never collide. Validation is strict and fail-soft:
// anything untrustworthy returns null (caller discards the key) and
// the career record is never touched here.

import { CARD_LIBRARY, ELEMENTS, LOCATIONS, RELIC_LIBRARY, makeCard, reserveCardUids } from '../card/cards.js';
import { makeRng, rngStateOf } from '../engine/engine.js';

export const DUEL_SAVE_KEY = 'emberfall-duel-save';
export const DUEL_SAVE_VERSION = 1;
export const DUEL_SAVE_DIFFICULTIES = ['apprentice', 'adept', 'archon'];
const PENDING_KINDS = ['heal', 'shield', 'damage', 'draw', 'energy', 'weak', 'thorns', 'burn'];
const ELEMENT_KEYS = Object.keys(ELEMENTS);

function isInt(value) {
  return Number.isInteger(value);
}

function intIn(value, min, max) {
  return isInt(value) && value >= min && value <= max;
}

function cardToSave(card) {
  const saved = { kind: card.kind, uid: card.uid };
  if (card.foil) saved.foil = true;
  if (card.up) saved.up = true;
  if (card.up2) saved.up2 = true;
  return saved;
}

function playedToSave(record) {
  const saved = cardToSave(record);
  saved.chainCount = Number.isFinite(record.chainCount) ? record.chainCount : 0;
  saved.kindledBonus = record.kindledBonus === true;
  saved.veiledBonus = record.veiledBonus === true;
  saved.advantage = record.advantage === true;
  saved.costPaid = Number.isFinite(record.costPaid) ? record.costPaid : (CARD_LIBRARY[record.kind] ? CARD_LIBRARY[record.kind].cost : 0);
  saved.damageDealt = Number.isFinite(record.damageDealt) ? record.damageDealt : 0;
  return saved;
}

function sideToSave(side) {
  return {
    name: side.name,
    hp: side.hp,
    maxHp: side.maxHp,
    shield: side.shield,
    burn: side.burn,
    thorns: side.thorns,
    weak: side.weak,
    charge: side.charge,
    energy: side.energy,
    powerUsed: side.powerUsed === true,
    wasHitByFoe: side.wasHitByFoe === true,
    lastPlayedElement: side.lastPlayedElement || null,
    relics: [...(side.relics || [])],
    deck: (side.deck || []).map(cardToSave),
    hand: (side.hand || []).map(cardToSave),
    discard: (side.discard || []).map(cardToSave),
    exhaust: (side.exhaust || []).map(cardToSave),
    retainNext: side.retainNext || 0,
    ctx: {
      played: ((side.ctx && side.ctx.played) || []).map(playedToSave),
      kindled: Boolean(side.ctx && side.ctx.kindled),
      veil: Boolean(side.ctx && side.ctx.veil),
    },
    pendingNext: (side.pendingNext || []).map((entry) => ({ kind: entry.kind, amount: entry.amount, sourceKind: entry.sourceKind })),
    stats: {
      damageDealt: (side.stats && side.stats.damageDealt) || 0,
      cardsPlayed: (side.stats && side.stats.cardsPlayed) || 0,
      bestTurnCards: (side.stats && side.stats.bestTurnCards) || 0,
      healsUsed: (side.stats && side.stats.healsUsed) || 0,
      advantages: (side.stats && side.stats.advantages) || 0,
    },
    lastTurnDamage: side.lastTurnDamage || 0,
  };
}

function normalizeMeta(rawMeta) {
  if (rawMeta === undefined || rawMeta === null) {
    return { mode: 'single', ladderStage: 0, personaIdx: 0, currentPersonaIdx: 0, difficulty: 'adept', ascension: 0, dailyActive: false, discardUsed: false };
  }
  if (!rawMeta || typeof rawMeta !== 'object' || Array.isArray(rawMeta)) return null;
  if (rawMeta.mode !== undefined && rawMeta.mode !== 'single' && rawMeta.mode !== 'ladder') return null;
  if (rawMeta.ladderStage !== undefined && !intIn(rawMeta.ladderStage, 0, 999)) return null;
  if (rawMeta.personaIdx !== undefined && !intIn(rawMeta.personaIdx, 0, 999)) return null;
  if (rawMeta.currentPersonaIdx !== undefined && !intIn(rawMeta.currentPersonaIdx, 0, 999)) return null;
  if (rawMeta.difficulty !== undefined && !DUEL_SAVE_DIFFICULTIES.includes(rawMeta.difficulty)) return null;
  if (rawMeta.ascension !== undefined && !intIn(rawMeta.ascension, 0, 6)) return null;
  if (rawMeta.dailyActive !== undefined && typeof rawMeta.dailyActive !== 'boolean') return null;
  if (rawMeta.discardUsed !== undefined && typeof rawMeta.discardUsed !== 'boolean') return null;
  return {
    mode: rawMeta.mode === 'ladder' ? 'ladder' : 'single',
    ladderStage: rawMeta.ladderStage || 0,
    personaIdx: rawMeta.personaIdx || 0,
    currentPersonaIdx: rawMeta.currentPersonaIdx || 0,
    difficulty: DUEL_SAVE_DIFFICULTIES.includes(rawMeta.difficulty) ? rawMeta.difficulty : 'adept',
    ascension: rawMeta.ascension || 0,
    dailyActive: rawMeta.dailyActive === true,
    discardUsed: rawMeta.discardUsed === true,
  };
}

// Snapshot a live duel — only at the player's turn start. Returns null
// for a finished duel, the rival's turn, or a missing state: the save
// point is a rule, not a suggestion.
export function serializeDuelSave(state, meta) {
  if (!state || state.over || state.turn !== 'player') return null;
  const normalizedMeta = normalizeMeta(meta || {});
  if (!normalizedMeta) return null;
  const raw = {
    v: DUEL_SAVE_VERSION,
    seed: state.seed >>> 0,
    rngState: rngStateOf(state.rng, state.seed),
    round: state.round,
    turn: 'player',
    locationKind: state.location ? state.location.kind : '',
    rivalAggression: isInt(state.rivalAggression) ? state.rivalAggression : 0,
    rivalPersonaId: state.rivalPersonaId || 'vesper',
    rivalName: state.rivalName || 'Vesper',
    rivalTitle: state.rivalTitle || 'the Ember Witch',
    rivalTrait: state.rivalTrait || null,
    player: sideToSave(state.player),
    rival: sideToSave(state.rival),
    log: (state.log || []).slice(-40).map((entry) => ({ text: String(entry.text || ''), tone: String(entry.tone || 'plain') })),
    meta: normalizedMeta,
  };
  return deserializeDuelSave(raw);
}

function validCardEntry(entry) {
  return entry && typeof entry === 'object' && !Array.isArray(entry)
    && typeof entry.kind === 'string' && Boolean(CARD_LIBRARY[entry.kind])
    && typeof entry.uid === 'string' && /^card-\d+$/.test(entry.uid);
}

function normalizeSide(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (typeof raw.name !== 'string' || !raw.name || raw.name.length > 80) return null;
  if (!intIn(raw.maxHp, 1, 10000) || !intIn(raw.hp, 1, raw.maxHp)) return null;
  for (const field of ['shield', 'burn', 'thorns', 'weak', 'energy']) {
    if (!intIn(raw[field], 0, 999)) return null;
  }
  if (!intIn(raw.charge, 0, 3)) return null;
  if (raw.powerUsed !== undefined && typeof raw.powerUsed !== 'boolean') return null;
  if (raw.wasHitByFoe !== undefined && typeof raw.wasHitByFoe !== 'boolean') return null;
  if (raw.lastPlayedElement !== null && raw.lastPlayedElement !== undefined && !ELEMENT_KEYS.includes(raw.lastPlayedElement)) return null;
  if (!Array.isArray(raw.relics) || raw.relics.length > 50) return null;
  const relics = [];
  for (const relicId of raw.relics) {
    if (typeof relicId !== 'string' || !RELIC_LIBRARY[relicId]) return null;
    if (!relics.includes(relicId)) relics.push(relicId);
  }
  const piles = {};
  const seenUids = new Set();
  for (const pileName of ['deck', 'hand', 'discard']) {
    const pile = raw[pileName];
    if (!Array.isArray(pile) || pile.length > 500) return null;
    const normalized = [];
    for (const entry of pile) {
      if (!validCardEntry(entry)) return null;
      if (seenUids.has(entry.uid)) return null;
      seenUids.add(entry.uid);
      normalized.push({ kind: entry.kind, uid: entry.uid, foil: entry.foil === true, up: entry.up === true, up2: entry.up2 === true });
    }
    piles[pileName] = normalized;
  }
  // Exhaust pile (round 66): optional for backward compatibility —
  // pre-R66 saves have no exhaust field and normalize to [] (their
  // exhausted cards were simply gone, the pre-pile semantics).
  piles.exhaust = [];
  if (raw.exhaust !== undefined) {
    if (!Array.isArray(raw.exhaust) || raw.exhaust.length > 500) return null;
    for (const entry of raw.exhaust) {
      if (!validCardEntry(entry)) return null;
      if (seenUids.has(entry.uid)) return null;
      seenUids.add(entry.uid);
      piles.exhaust.push({ kind: entry.kind, uid: entry.uid, foil: entry.foil === true, up: entry.up === true, up2: entry.up2 === true });
    }
  }
  if (!raw.ctx || typeof raw.ctx !== 'object' || Array.isArray(raw.ctx)) return null;
  if (!Array.isArray(raw.ctx.played) || raw.ctx.played.length > 50) return null;
  const played = [];
  for (const entry of raw.ctx.played) {
    if (!validCardEntry(entry)) return null;
    if (entry.chainCount !== undefined && !intIn(entry.chainCount, 0, 99)) return null;
    if (entry.costPaid !== undefined && !intIn(entry.costPaid, 0, 99)) return null;
    if (entry.damageDealt !== undefined && !intIn(entry.damageDealt, 0, 1000000000)) return null;
    played.push({
      kind: entry.kind,
      uid: entry.uid,
      foil: entry.foil === true,
      up: entry.up === true,
      up2: entry.up2 === true,
      chainCount: entry.chainCount || 0,
      kindledBonus: entry.kindledBonus === true,
      veiledBonus: entry.veiledBonus === true,
      advantage: entry.advantage === true,
      costPaid: entry.costPaid === undefined ? CARD_LIBRARY[entry.kind].cost : entry.costPaid,
      damageDealt: entry.damageDealt || 0,
    });
  }
  if (!Array.isArray(raw.pendingNext) || raw.pendingNext.length > 50) return null;
  const pendingNext = [];
  for (const entry of raw.pendingNext) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
    if (!PENDING_KINDS.includes(entry.kind)) return null;
    if (!intIn(entry.amount, 0, 999)) return null;
    if (typeof entry.sourceKind !== 'string' || !CARD_LIBRARY[entry.sourceKind]) return null;
    pendingNext.push({ kind: entry.kind, amount: entry.amount, sourceKind: entry.sourceKind });
  }
  const lastTurnDamage = raw.lastTurnDamage === undefined ? 0 : raw.lastTurnDamage;
  if (!intIn(lastTurnDamage, 0, 1000000000)) return null;
  // Retain (round 68): optional like lastTurnDamage — pre-R68 saves
  // normalize to 0 retained cards.
  const retainNext = raw.retainNext === undefined ? 0 : raw.retainNext;
  if (!intIn(retainNext, 0, 99)) return null;
  const statsRaw = raw.stats && typeof raw.stats === 'object' && !Array.isArray(raw.stats) ? raw.stats : null;
  if (!statsRaw) return null;
  const stats = {};
  for (const field of ['damageDealt', 'cardsPlayed', 'bestTurnCards', 'healsUsed', 'advantages']) {
    const value = statsRaw[field] === undefined ? 0 : statsRaw[field];
    if (!intIn(value, 0, 1000000000)) return null;
    stats[field] = value;
  }
  return {
    name: raw.name,
    hp: raw.hp,
    maxHp: raw.maxHp,
    shield: raw.shield,
    burn: raw.burn,
    thorns: raw.thorns,
    weak: raw.weak,
    charge: raw.charge,
    energy: raw.energy,
    powerUsed: raw.powerUsed === true,
    wasHitByFoe: raw.wasHitByFoe === true,
    lastPlayedElement: raw.lastPlayedElement || null,
    relics,
    deck: piles.deck,
    hand: piles.hand,
    discard: piles.discard,
    exhaust: piles.exhaust,
    ctx: { played, kindled: raw.ctx.kindled === true, veil: raw.ctx.veil === true },
    pendingNext,
    stats,
    lastTurnDamage,
    retainNext,
  };
}

// Accept a JSON string or a parsed object; return the normalized save
// or null when anything is untrustworthy (caller discards the key).
export function deserializeDuelSave(input) {
  let raw = input;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (raw.v !== DUEL_SAVE_VERSION) return null;
  if (raw.turn !== 'player') return null;
  if (raw.over === true) return null;
  if (!intIn(raw.seed, 0, 4294967295) || !intIn(raw.rngState, 0, 4294967295)) return null;
  if (!intIn(raw.round, 1, 999)) return null;
  if (typeof raw.locationKind !== 'string' || !LOCATIONS.some((loc) => loc.kind === raw.locationKind)) return null;
  if (!intIn(raw.rivalAggression, -99, 99)) return null;
  if (typeof raw.rivalPersonaId !== 'string' || !raw.rivalPersonaId || raw.rivalPersonaId.length > 40) return null;
  if (typeof raw.rivalName !== 'string' || !raw.rivalName || raw.rivalName.length > 80) return null;
  if (typeof raw.rivalTitle !== 'string' || raw.rivalTitle.length > 80) return null;
  if (raw.rivalTrait !== null && raw.rivalTrait !== undefined && (typeof raw.rivalTrait !== 'string' || raw.rivalTrait.length > 40)) return null;
  const player = normalizeSide(raw.player);
  if (!player) return null;
  const rival = normalizeSide(raw.rival);
  if (!rival) return null;
  if (!Array.isArray(raw.log) || raw.log.length > 40) return null;
  const log = [];
  for (const entry of raw.log) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
    if (typeof entry.text !== 'string' || entry.text.length > 500) return null;
    if (typeof entry.tone !== 'string' || entry.tone.length > 20) return null;
    log.push({ text: entry.text, tone: entry.tone || 'plain' });
  }
  const meta = normalizeMeta(raw.meta);
  if (!meta) return null;
  return {
    v: DUEL_SAVE_VERSION,
    seed: raw.seed >>> 0,
    rngState: raw.rngState >>> 0,
    round: raw.round,
    turn: 'player',
    locationKind: raw.locationKind,
    rivalAggression: raw.rivalAggression,
    rivalPersonaId: raw.rivalPersonaId,
    rivalName: raw.rivalName,
    rivalTitle: raw.rivalTitle,
    rivalTrait: raw.rivalTrait || null,
    player,
    rival,
    log,
    meta,
  };
}

function materializeCard(entry, withPlayedFields) {
  const card = makeCard(entry.kind);
  card.uid = entry.uid;
  if (entry.foil) card.foil = true;
  if (entry.up) card.up = true;
  if (entry.up2) card.up2 = true;
  if (withPlayedFields) {
    card.chainCount = entry.chainCount || 0;
    card.kindledBonus = entry.kindledBonus === true;
    card.veiledBonus = entry.veiledBonus === true;
    card.advantage = entry.advantage === true;
    card.costPaid = entry.costPaid;
    card.damageDealt = entry.damageDealt || 0;
  }
  return card;
}

function materializeSide(savedSide, rng) {
  return {
    name: savedSide.name,
    hp: savedSide.hp,
    maxHp: savedSide.maxHp,
    shield: savedSide.shield,
    burn: savedSide.burn,
    thorns: savedSide.thorns,
    weak: savedSide.weak,
    relics: [...savedSide.relics],
    charge: savedSide.charge,
    powerUsed: savedSide.powerUsed,
    energy: savedSide.energy,
    deck: savedSide.deck.map((entry) => materializeCard(entry, false)),
    hand: savedSide.hand.map((entry) => materializeCard(entry, false)),
    discard: savedSide.discard.map((entry) => materializeCard(entry, false)),
    exhaust: (savedSide.exhaust || []).map((entry) => materializeCard(entry, false)),
    retainNext: savedSide.retainNext || 0,
    ctx: {
      played: savedSide.ctx.played.map((entry) => materializeCard(entry, true)),
      kindled: savedSide.ctx.kindled,
      veil: savedSide.ctx.veil,
    },
    pendingNext: savedSide.pendingNext.map((entry) => ({ ...entry })),
    wasHitByFoe: savedSide.wasHitByFoe,
    lastPlayedElement: savedSide.lastPlayedElement,
    stats: { ...savedSide.stats },
    lastTurnDamage: savedSide.lastTurnDamage || 0,
    rng,
  };
}

// Materialize a validated save into a live duel state: fresh rng from
// the saved stream position, restored uids reserved against the
// makeCard counter, intent left null (main recomputes it on refresh).
export function duelSaveToState(saveInput) {
  const save = saveInput && saveInput.v === DUEL_SAVE_VERSION ? deserializeDuelSave(saveInput) : null;
  if (!save) return null;
  const allUids = [];
  for (const side of [save.player, save.rival]) {
    for (const pile of [side.deck, side.hand, side.discard, side.exhaust || []]) {
      for (const entry of pile) allUids.push(entry.uid);
    }
    for (const entry of side.ctx.played) allUids.push(entry.uid);
  }
  reserveCardUids(allUids);
  const rng = makeRng(save.seed, save.rngState);
  return {
    seed: save.seed,
    rng,
    round: save.round,
    turn: 'player',
    over: false,
    winner: null,
    loseReason: '',
    player: materializeSide(save.player, rng),
    rival: materializeSide(save.rival, rng),
    log: save.log.map((entry) => ({ ...entry })),
    intent: null,
    rivalAggression: save.rivalAggression,
    rivalPersonaId: save.rivalPersonaId,
    rivalName: save.rivalName,
    rivalTitle: save.rivalTitle,
    rivalTrait: save.rivalTrait,
    location: LOCATIONS.find((loc) => loc.kind === save.locationKind),
  };
}

// Title-screen label: round, rival and current HP — enough to choose.
export function duelSaveLabel(save) {
  if (!save) return '';
  return 'Resume duel · Round ' + save.round + ' vs ' + save.rivalName + ' · ' + save.player.hp + ' HP';
}
