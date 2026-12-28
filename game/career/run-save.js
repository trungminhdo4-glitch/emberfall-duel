// Emberfall Duel — persistent Ladder/Gauntlet run save (round 31).
// Between-falls snapshot only (no mid-duel save, no functions, no rng
// closure): deck as {kind, foil} pairs, relics, HP, stage, ascension and
// difficulty under the `emberfall-run-save` key. Validation is strict and
// fail-soft: corrupt JSON, an old version, unknown kinds/relics or
// out-of-range numbers discard the save (null) and never touch the career.

import { CARD_LIBRARY, RELIC_LIBRARY, makeCard } from '../card/cards.js';

export const RUN_SAVE_KEY = 'emberfall-run-save';
export const RUN_SAVE_VERSION = 1;
export const RUN_SAVE_DIFFICULTIES = ['apprentice', 'adept', 'archon'];

function isInt(value) {
  return Number.isInteger(value);
}

// Build the plain saved object from a snapshot (main.js owns the live
// cards). Sunfall Sigils are generated, never a deck property, so they
// are dropped here instead of being carried between falls.
export function serializeRunSave(snapshot, seed) {
  if (!snapshot) return null;
  const cards = (snapshot.cards || [])
    .filter((card) => card && card.kind && card.kind !== 'sunfallSigil')
    .map((card) => ({ kind: card.kind, foil: card.foil === true, up: card.up2 ? 2 : card.up ? 1 : 0 }));
  return {
    v: RUN_SAVE_VERSION,
    mode: 'ladder',
    ladderStage: snapshot.ladderStage,
    loop: Math.floor((snapshot.ladderStage || 0) / 7),
    personaIdx: snapshot.personaIdx,
    hp: snapshot.hp,
    maxHp: snapshot.maxHp || 30,
    deck: cards,
    relics: [...(snapshot.relics || [])],
    ascension: snapshot.ascension || 0,
    difficulty: RUN_SAVE_DIFFICULTIES.includes(snapshot.difficulty) ? snapshot.difficulty : 'adept',
    seed: Number.isFinite(seed) ? Math.floor(seed) >>> 0 : 0,
  };
}

// Accept a JSON string or a parsed object; return a normalized save or
// null when anything is untrustworthy (caller then discards the key).
export function deserializeRunSave(input) {
  let raw = input;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (raw.v !== RUN_SAVE_VERSION) return null;
  if (raw.mode !== 'ladder') return null;
  if (!isInt(raw.ladderStage) || raw.ladderStage < 0 || raw.ladderStage > 999) return null;
  if (!isInt(raw.personaIdx) || raw.personaIdx < 0 || raw.personaIdx > 999) return null;
  const maxHp = isInt(raw.maxHp) ? raw.maxHp : 30;
  if (maxHp < 1 || maxHp > 999) return null;
  if (!isInt(raw.hp) || raw.hp < 1 || raw.hp > maxHp) return null;
  if (!Array.isArray(raw.deck) || raw.deck.length < 1 || raw.deck.length > 200) return null;
  const deck = [];
  for (const entry of raw.deck) {
    if (!entry || typeof entry !== 'object') return null;
    if (typeof entry.kind !== 'string' || !CARD_LIBRARY[entry.kind]) return null;
    if (entry.kind === 'sunfallSigil') continue;
    const upLevel = entry.up === true ? 1 : Number.isInteger(entry.up) && entry.up >= 0 && entry.up <= 2 ? entry.up : 0;
    deck.push({ kind: entry.kind, foil: entry.foil === true, up: upLevel });
  }
  if (deck.length < 1) return null;
  if (!Array.isArray(raw.relics) || raw.relics.length > 50) return null;
  const relics = [];
  for (const relicId of raw.relics) {
    if (typeof relicId !== 'string' || !RELIC_LIBRARY[relicId]) return null;
    if (!relics.includes(relicId)) relics.push(relicId);
  }
  if (!isInt(raw.ascension) || raw.ascension < 0 || raw.ascension > 5) return null;
  if (!RUN_SAVE_DIFFICULTIES.includes(raw.difficulty)) return null;
  return {
    v: RUN_SAVE_VERSION,
    mode: 'ladder',
    ladderStage: raw.ladderStage,
    loop: Math.floor(raw.ladderStage / 7),
    personaIdx: raw.personaIdx,
    hp: raw.hp,
    maxHp,
    deck,
    relics,
    ascension: raw.ascension,
    difficulty: raw.difficulty,
    seed: isInt(raw.seed) ? raw.seed >>> 0 : 0,
  };
}

// Title-screen label: plain Ladder wording inside the first seven falls,
// Gauntlet wording (loop + fall) afterwards.
export function runSaveLabel(save, rosterLength) {
  if (!save) return '';
  const len = Math.max(1, rosterLength || 7);
  const stage = save.ladderStage;
  if (stage < len) {
    return 'Continue the Ladder · Rival ' + (stage + 1) + '/' + len + ' · ' + save.hp + ' HP';
  }
  const loop = Math.floor(stage / len) + 1;
  const fall = (stage % len) + 1;
  return 'Continue the Gauntlet · Loop ' + loop + ' · Rival ' + fall + '/' + len + ' · ' + save.hp + ' HP';
}

// Materialize a validated save into a startDuel carry: fresh card objects
// (fresh UIDs via makeCard), foil restored from the snapshot.
export function runSaveToCarry(save) {
  if (!save) return null;
  return {
    cards: save.deck.map((entry) => {
      const card = makeCard(entry.kind);
      if (entry.foil) card.foil = true;
      if (entry.up) card.up = true;
      if (entry.up === 2) card.up2 = true;
      return card;
    }),
    relics: [...save.relics],
    hp: save.hp,
    maxHp: save.maxHp,
  };
}
