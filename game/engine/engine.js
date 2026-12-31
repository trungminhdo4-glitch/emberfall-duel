// Emberfall Duel rules engine: duel state, turn flow, energy, shield and
// burn, element chains, kindling setups, counter reflects, drawing and
// win/loss. No DOM here — main.js orchestrates turns and render.js draws
// whatever this file decides.

import { BOSS_RELIC_IDS, CARD_LIBRARY, HEAL_UPGRADEABLE_KINDS, LOCATIONS, MUTATOR_IDS, RELIC_LIBRARY, SHIELD_UPGRADEABLE_KINDS, UPGRADEABLE_KINDS, buildDeck, elementDef, makeCard, shuffleWithRng } from '../card/cards.js';

// Preview-wrapper kind checks (round 66 perf): Set copies of the
// upgradeable lists so the hot path (rival scoring calls preview per
// card per turn) pays O(1) lookups instead of linear scans. The
// exported arrays stay the single source of truth.
const UPGRADEABLE_SET = new Set(UPGRADEABLE_KINDS);
const SHIELD_UPGRADEABLE_SET = new Set(SHIELD_UPGRADEABLE_KINDS);
const HEAL_UPGRADEABLE_SET = new Set(HEAL_UPGRADEABLE_KINDS);

// Seeded rng (round 52 refactor): the closure state now lives in a
// box the returned function carries (getState/setState/state), so a
// mid-duel save can snapshot the exact stream position and a restore
// continues the same sequence. The arithmetic is unchanged — a seed
// still yields the identical stream as before the refactor.
export function makeRng(seed, restoredState) {
  const box = { s: (restoredState === undefined ? seed : restoredState) >>> 0 };
  function nextRandom() {
    box.s = (box.s + 0x6d2b79f5) >>> 0;
    let t = box.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  nextRandom.getState = () => box.s >>> 0;
  nextRandom.setState = (value) => { box.s = value >>> 0; };
  Object.defineProperty(nextRandom, 'state', {
    get: () => box.s >>> 0,
    set: (value) => { box.s = value >>> 0; },
  });
  return nextRandom;
}

// Current stream position of a duel rng, or the duel seed when the rng
// predates the box (tests/undo snapshots may carry a bare function).
// Challenge-seed chain (round 64): a shared ?seed=N link seeds the
// first duel exactly N; later falls in the same page session derive
// deterministically (fall index walked by a golden-ratio step), so
// everyone opening the link climbs the same ladder of tables while
// each fall still shuffles differently. Pure: main.js owns the index.
export function seedForFall(baseSeed, fallIndex) {
  const base = Math.floor(Number(baseSeed) || 0) >>> 0;
  const idx = Number.isFinite(fallIndex) ? Math.max(0, Math.floor(fallIndex)) : 0;
  return (base + Math.imul(idx, 0x9e3779b9)) >>> 0;
}

export function rngStateOf(rng, fallbackSeed) {
  if (rng && typeof rng.getState === 'function') return rng.getState() >>> 0;
  if (rng && Number.isFinite(rng.state)) return rng.state >>> 0;
  return (fallbackSeed || 0) >>> 0;
}

function freshSide(name) {
  return {
    name,
    hp: 30,
    maxHp: 30,
    shield: 0,
    burn: 0,
    thorns: 0,
    weak: 0,
    relics: [],
    charge: 0,
    powerUsed: false,
    energy: 3,
    deck: [],
    hand: [],
    discard: [],
    // Exhaust pile (round 66): played exhaust cards land here instead
    // of vanishing — out of the deck/discard cycle for this duel
    // (drawCards reshuffles discard only) until Rootcall returns the
    // newest one. Between falls the collection reclaims them
    // (main.js collectPlayerCards), so saves need no new key beyond
    // the duel-save pile below.
    exhaust: [],
    // Retain (round 68): cards this many of the hand's front survive
    // the next beginTurn discard (Rootanchor arms 2). Duel-save
    // carries it with an old-save default of 0.
    retainNext: 0,
    ctx: { played: [], kindled: false, veil: false, attuned: false },
    pendingNext: [],
    wasHitByFoe: false,
    lastPlayedElement: null,
    stats: { damageDealt: 0, cardsPlayed: 0, bestTurnCards: 0, healsUsed: 0, advantages: 0 },
    // Round 63: damage this side dealt on its last completed turn
    // (summed in endTurn) — Rhea's echo reads the player's value.
    lastTurnDamage: 0,
  };
}

export function createDuel(seed, options) {
  const rng = makeRng(seed);
  const state = {
    seed,
    rng,
    round: 1,
    turn: 'player',
    over: false,
    winner: null,
    loseReason: '',
    player: freshSide('You'),
    rival: freshSide('Vesper'),
    log: [],
    intent: null,
  };
  const rivalHp = (options && options.rivalHp) || 30;
  state.rival.maxHp = rivalHp;
  state.rival.hp = rivalHp;
  state.rivalAggression = (options && options.aggression) || 0;
  state.rivalPersonaId = (options && options.personaId) || 'vesper';
  state.rivalName = (options && options.rivalName) || 'Vesper';
  state.rivalTitle = (options && options.rivalTitle) || 'the Ember Witch';
  state.rivalTrait = (options && options.trait) || null;
  if (state.rivalTrait === 'warded') state.rival.shield = 4;
  if (state.rivalTrait === 'mantle') state.rival.shield = 4;
  if (state.rivalTrait === 'thorns') state.rival.thorns = 1;
  if (state.rivalTrait === 'greedy') {
    const greedyRelic = pickRelicChoices(state, state.rival)[0];
    if (greedyRelic) applyRelic(state.rival, greedyRelic);
  }
  if (state.rivalTrait === 'crowned') {
    // Loop boss Varro (round 33): exactly two starting relics here;
    // main.js skips its stage-relic loop for crowned bosses.
    for (const relicId of pickRelicChoices(state, state.rival).slice(0, 2)) {
      applyRelic(state.rival, relicId);
    }
  }
  state.location = LOCATIONS[Math.floor(rng() * LOCATIONS.length)];
  state.player.rng = rng;
  state.rival.rng = rng;
  state.player.deck = buildDeck(rng);
  state.rival.deck = buildDeck(rng);
  drawCards(state.player, 4);
  drawCards(state.rival, 4);
  return state;
}

export function energyForRound(round) {
  return Math.min(6, 3 + Math.floor((round - 1) / 2));
}

export function drawCards(side, count) {
  const drawn = [];
  for (let i = 0; i < count; i++) {
    if (side.deck.length === 0) {
      if (side.discard.length === 0) break;
      // Deck exhausted: shuffle the discard pile back in and play on.
      side.deck = shuffleWithRng(side.discard, side.rng || Math.random);
      side.discard = [];
    }
    const card = side.deck.pop();
    side.hand.push(card);
    drawn.push(card);
  }
  return drawn;
}

export function discardHand(side) {
  side.discard.push(...side.hand);
  side.hand = [];
}

export function opponentOf(state, side) {
  return side === state.player ? state.rival : state.player;
}

export function effectiveCost(state, side, card) {
  if (card.element === 'flame' && side.ctx.kindled) return 0;
  // Crown of Embers (round 47): the duel's first card is free — read
  // from the persistent play counter, before location discount/tax.
  if (hasRelic(side, 'crownOfEmbers') && side.stats.cardsPlayed === 0) return 0;
  let cost = card.cost;
  if (state && state.location && card.element === state.location.element) cost = Math.max(0, cost - 1);
  // Attune (round 79): the next non-Attune card costs 1 less,
  // after the location discount and before Opener's Charm.
  if (side.ctx && side.ctx.attuned && card.kind !== 'attune') cost = Math.max(0, cost - 1);
  // Opener's Charm (round 71): the turn's first card costs 1 less,
  // after the location discount and before the Crown tax below.
  if (hasRelic(side, 'openerCharm') && side.ctx && side.ctx.played.length === 0) cost = Math.max(0, cost - 1);
  // Crown tax (round 33, Varro): the player's first card each turn
  // costs +1 while the crowned boss holds the table. Kindled Flame
  // stays free above, but kindled is only set by a card already
  // played this turn, so the tax and the waiver never collide.
  if (state && side === state.player && state.rivalTrait === 'crowned' && side.ctx.played.length === 0) {
    cost += 1;
  }
  // Fenna's deep frost (round 78): below half HP her frostbite
  // also taxes your turn opener +1. Costs are read live by every
  // badge/hint/canPlay path, so previews stay exact.
  if (state && side === state.player && state.rivalTrait === 'frostbite' && state.rival.maxHp > 0 && state.rival.hp * 2 <= state.rival.maxHp && side.ctx.played.length === 0) {
    cost += 1;
  }
  // Slow Tithe (round 83): mutator tax — your first card each
  // turn costs +1, after discounts alongside the opener taxes.
  if (state && side === state.player && side.ctx && hasRelic(side, 'slowTithe') && side.ctx.played.length === 0) cost += 1;
  return cost;
}

export function canPlayCard(state, side, card) {
  if (card.kind === 'sunfallSigil' && side.charge < 3) return false;
  if (card.kind === 'ashenPact' && side.hp <= 3) return false;
  // Ember Cut (round 44) always needs another hand card to discard.
  if ((card.kind === 'emberCut' || card.kind === 'titheCut') && !side.hand.some((held) => held.uid !== card.uid)) return false;
  // Echo Sigil (round 49) needs a first card played this turn to copy.
  if (card.kind === 'echoSigil' && side.ctx.played.length === 0) return false;
  return side.energy >= effectiveCost(state, side, card);
}

export function hasRelic(side, relicId) {
  return Array.isArray(side.relics) && side.relics.includes(relicId);
}

function kindlePower(side) {
  return 3 + (hasRelic(side, 'emberCharm') ? 1 : 0) + (hasRelic(side, 'emberheart') ? 1 : 0);
}

function atLocationOf(state, locKind) {
  return Boolean(state.location && state.location.kind === locKind);
}

function shieldRelicBonus(side) {
  // Stone Heart +2 (round 33) and Bulwark Heart +1 (round 65, boss
  // relic) share this preview-base helper; gainShield adds both
  // centrally at the same position, so badge == actual always.
  return (hasRelic(side, 'stoneHeart') ? 2 : 0) + (hasRelic(side, 'bulwarkHeart') ? 1 : 0);
}

// Extra Thorns a thorn gain picks up from Crown/location (round 55
// helper so Slow Thorns freezes the exact same bonus in preview
// and play; existing instant thorn sources keep their inline form).
function thornGainBonus(state, side) {
  return (hasRelic(side, 'thornCrown') ? 1 : 0)
    + (atLocationOf(state, 'thorn-garden') ? 1 : 0)
    + (atLocationOf(state, 'bramble-court') && side.shield > 0 ? 1 : 0)
    - (hasRelic(side, 'briarTithe') ? 1 : 0);
}

// Upgrade level (rounds 41/43/51): up = level 1, up2 = level 2 —
// the bonus is the count of set flags, read everywhere via this.
function upBonusOf(card) {
  return (card.up ? 1 : 0) + (card.up2 ? 1 : 0);
}

// Desperate (round 45): a side at HP ≤ 10 empowers its Last cards.
// Read from live HP in both preview and play, so the badge is exact.
function isDesperate(side) {
  return side.hp <= 10;
}

export function elementChainCount(side, elementKey) {
  return side.ctx.played.filter((played) => played.element === elementKey).length;
}

// Read-only preview of what playing this card right now would do — the
// number the hand badge shows, so a play reads as a decision before it is
// made. Mirrors the playCard formulas; playCard stays authoritative and
// nothing here mutates state.
function previewCardImpactBase(state, side, card, discardCard) {
  const foe = opponentOf(state, side);
  const chainCount = elementChainCount(side, card.element);
  const kindledBonus = card.element === 'flame' && side.ctx.kindled && card.kind !== 'kindling';
  const veiledBonus = card.element === 'flame' && side.ctx.veil && card.kind !== 'kindling' && card.kind !== 'cinderVeil';
  const hasAdvantage =
    elementDef(card.element).strongVs === foe.lastPlayedElement && card.kind !== 'kindling' && card.kind !== 'rekindle';
  const playedBefore = side.ctx.played.length;
  const atLocation = (locKind) => Boolean(state.location && state.location.kind === locKind);
  switch (card.kind) {
    case 'emberSnap':
      return { label: 'HITS', amount: 3 + (chainCount > 0 ? 2 : 0) + (kindledBonus ? kindlePower(side) : 0) + (veiledBonus ? 2 : 0) + (hasAdvantage ? 2 : 0) };
    case 'phoenixSigil':
      return { label: 'HITS', amount: 6 + (chainCount > 0 ? 2 : 0) + (kindledBonus ? kindlePower(side) : 0) + (veiledBonus ? 2 : 0) + (hasAdvantage ? 2 : 0) };
    case 'ashenArchive':
      return { label: 'HITS', amount: 2 + Math.min(6, side.discard.length) + (hasRelic(side, 'ashenLedger') ? Math.floor(side.discard.length / 3) : 0) + (hasRelic(side, 'ashLens') ? 2 : 0) + (kindledBonus ? kindlePower(side) : 0) + (veiledBonus ? 2 : 0) + (hasAdvantage ? 2 : 0) };
    case 'burstbloom':
      return { label: 'HITS', amount: 5 + 2 * playedBefore + (chainCount > 0 ? 1 : 0) + (hasAdvantage ? 2 : 0) + (atLocation('grove-hollow') ? 2 : 0) };
    case 'cinderWaltz':
      return { label: 'HITS', amount: 2 + (playedBefore >= 2 ? 4 : 0) + (kindledBonus ? kindlePower(side) : 0) + (veiledBonus ? 2 : 0) + (hasAdvantage ? 2 : 0) };
    case 'sunfallSigil':
      return side.charge >= 3 ? { label: 'HITS', amount: 9 + (kindledBonus ? kindlePower(side) : 0) + (veiledBonus ? 2 : 0) + (hasAdvantage ? 2 : 0) } : null;
    case 'counterwave':
      return side.wasHitByFoe ? { label: 'REFLECTS', amount: 5 + (atLocation('moonlit-tide') ? 3 : 0) + (hasRelic(side, 'mirrorCharm') ? 2 : 0) } : { label: '+SHIELD', amount: 3 + (hasAdvantage ? 2 : 0) + shieldRelicBonus(side) };
    case 'wardbreaker':
      return { label: 'HITS', amount: 2 + (hasAdvantage ? 2 : 0) };
    case 'highwater':
      return { label: 'HITS', amount: Math.min(8, side.hand.length) + (hasAdvantage ? 2 : 0) };
    case 'emberTide':
      return { label: 'HITS', amount: 2 + (foe.burn > 0 ? 2 : 0) + (hasAdvantage ? 2 : 0) };
    case 'soulSpark':
      return { label: '+SHIELD', amount: 3 + (hasAdvantage ? 2 : 0) + shieldRelicBonus(side) };
    case 'cinderVeil':
      return { label: '+SHIELD', amount: 3 + (hasAdvantage ? 2 : 0) + shieldRelicBonus(side) };
    case 'ashenPact':
      return side.hp > 3 ? { label: '+ENERGY', amount: 2 + (hasAdvantage ? 1 : 0) } : null;
    case 'tideMend':
      return { label: 'HEALS', amount: 4 + (side.burn > 0 ? 3 : 0) + (hasAdvantage ? 2 : 0) + (atLocation('tide-pool') ? 3 : 0) + (hasRelic(side, 'tidePearl') ? 2 : 0) };
    case 'secondWind':
      return { label: 'HEALS', amount: 7 + (hasAdvantage ? 2 : 0) + (atLocation('tide-pool') ? 3 : 0) + (hasRelic(side, 'tidePearl') ? 2 : 0) };
    case 'stoneGuard':
      return { label: '+SHIELD', amount: 6 + (chainCount > 0 ? 2 : 0) + (hasAdvantage ? 2 : 0) + (atLocation('stone-shrine') ? 3 : 0) + (atLocation('guarddeep') ? 1 : 0) + shieldRelicBonus(side) };
    case 'thornwick':
      return { label: '+SHIELD', amount: 3 + (hasAdvantage ? 2 : 0) + shieldRelicBonus(side) };
    case 'witherBloom':
      return { label: 'HITS', amount: 3 + Math.min(4, foe.burn) + (hasAdvantage ? 2 : 0) + (atLocation('grove-hollow') ? 2 : 0) };
    case 'thornbloom':
      return { label: 'HITS', amount: 3 + side.thorns + (hasAdvantage ? 2 : 0) + (atLocation('grove-hollow') ? 2 : 0) + (hasRelic(side, 'briarLens') ? 2 : 0) };
    case 'heartthorn':
      return { label: 'HITS', amount: 2 + 2 * side.thorns + (hasAdvantage ? 2 : 0) + (atLocation('grove-hollow') ? 2 : 0) + (hasRelic(side, 'briarLens') ? 2 : 0) };
    case 'moltenCore':
      return { label: '+SHIELD', amount: 4 + (hasAdvantage ? 2 : 0) + shieldRelicBonus(side) };
    case 'galeStep':
      return chainCount > 0 ? { label: 'DRAWS', amount: 1 } : { label: '+ENERGY', amount: 1 };
    case 'briarPatch':
      return side.thorns > 0 ? { label: 'DRAWS', amount: 1 } : { label: 'THORNS', amount: 2 - (hasRelic(side, 'briarTithe') ? 1 : 0) + (atLocation('thorn-garden') ? 1 : 0) + (atLocation('bramble-court') && side.shield > 0 ? 1 : 0) };
    case 'glassDagger':
      return { label: 'HITS', amount: 2 + (playedBefore === 0 ? 3 : 0) + (hasAdvantage ? 2 : 0) };
    case 'anchorstone':
      return { label: '+SHIELD', amount: 2 + (side.thorns > 0 ? 2 : 0) + (hasAdvantage ? 2 : 0) + shieldRelicBonus(side) };
    case 'runeWard':
      return foe.shield > 0
        ? { label: 'HITS', amount: 2 + (hasAdvantage ? 2 : 0) }
        : { label: '+SHIELD', amount: 4 + (hasAdvantage ? 2 : 0) + shieldRelicBonus(side) };
    case 'runeAnchor':
      // Round 70: Rune Ward's conditional read one point hotter on
      // both branches (wrapper shield/hit modifiers apply as usual).
      return foe.shield > 0
        ? { label: 'HITS', amount: 3 + (hasAdvantage ? 2 : 0) }
        : { label: '+SHIELD', amount: 5 + (hasAdvantage ? 2 : 0) + shieldRelicBonus(side) };
    case 'emberMoss':
      return { label: 'HEALS', amount: 5 + (hasAdvantage ? 2 : 0) + (atLocation('mossdeep') ? 1 : 0) + (hasRelic(side, 'tidePearl') ? 2 : 0) };
    case 'galeBloom': {
      const stoneFirst = side.ctx.played.some((played) => played.element === 'stone');
      return { label: 'HITS', amount: 3 + (stoneFirst ? 3 : 0) + (hasAdvantage ? 2 : 0) + (atLocation('grove-hollow') ? 2 : 0) };
    }
    case 'frostSnare':
      return foe.burn > 0
        ? { label: 'HITS', amount: 2 + (hasAdvantage ? 2 : 0) }
        : { label: '+SHIELD', amount: 3 + (hasAdvantage ? 2 : 0) + shieldRelicBonus(side) };
    case 'syphon':
      return foe.shield > 0 ? { label: 'STEALS', amount: Math.min(2, foe.shield) } : { label: 'DRAWS', amount: 1 };
    // Fused kinds (round 32): previews mirror the play formulas below
    // exactly, including the frozen discard count for ashPhoenix.
    case 'kindledEmber':
      return { label: 'HITS', amount: 4 + (chainCount > 0 ? 2 : 0) + (kindledBonus ? kindlePower(side) : 0) + (veiledBonus ? 2 : 0) + (hasAdvantage ? 2 : 0) };
    case 'ashPhoenix':
      return { label: 'HITS', amount: 4 + Math.min(6, side.discard.length) + (hasRelic(side, 'ashenLedger') ? Math.floor(side.discard.length / 3) : 0) + (hasRelic(side, 'ashLens') ? 2 : 0) + (chainCount > 0 ? 2 : 0) + (kindledBonus ? kindlePower(side) : 0) + (veiledBonus ? 2 : 0) + (hasAdvantage ? 2 : 0) };
    case 'tidalRequital':
      return { label: 'HEALS', amount: 4 + (side.burn > 0 ? 3 : 0) + (hasAdvantage ? 2 : 0) + (atLocation('tide-pool') ? 3 : 0) + (hasRelic(side, 'tidePearl') ? 2 : 0) };
    case 'stonewallAnchor':
      return { label: '+SHIELD', amount: 8 + (chainCount > 0 ? 2 : 0) + (side.thorns > 0 ? 2 : 0) + (hasAdvantage ? 2 : 0) + (atLocation('stone-shrine') ? 3 : 0) + shieldRelicBonus(side) };
    case 'moltenWall':
      return { label: '+SHIELD', amount: 7 + (chainCount > 0 ? 2 : 0) + (hasAdvantage ? 2 : 0) + (atLocation('stone-shrine') ? 3 : 0) + shieldRelicBonus(side) };
    case 'tidalSyphon':
      return { label: 'HEALS', amount: 4 + (side.burn > 0 ? 3 : 0) + (hasAdvantage ? 2 : 0) + (atLocation('tide-pool') ? 3 : 0) + (hasRelic(side, 'tidePearl') ? 2 : 0) };
    case 'briarwick':
      return { label: '+SHIELD', amount: 4 + (hasAdvantage ? 2 : 0) + shieldRelicBonus(side) };
    case 'frostDagger':
      return { label: 'HITS', amount: 2 + (playedBefore === 0 ? 3 : 0) + (hasAdvantage ? 2 : 0) };
    case 'dullmist':
      return { label: 'HITS', amount: 1 + (hasAdvantage ? 2 : 0) };
    case 'emberTithe':
      return { label: 'HITS', amount: 3 + 2 * Math.min(3, side.burn) + (chainCount > 0 ? 2 : 0) + (kindledBonus ? kindlePower(side) : 0) + (veiledBonus ? 2 : 0) + (hasAdvantage ? 2 : 0) };
    case 'rainbowPrism': {
      const distinct = new Set(side.ctx.played.map((played) => played.element)).size;
      return { label: 'HITS', amount: 2 + 2 * Math.min(3, distinct) + (hasAdvantage ? 2 : 0) + (atLocation('grove-hollow') ? 2 : 0) };
    }
    case 'emberCut':
      // Round 44 discard-as-cost: NO number without a chosen card to
      // discard — the preview never guesses the player's throw. With
      // a specific discardCard it is exact (wrapper mods still apply).
      return discardCard ? { label: 'HITS', amount: 3 + discardCard.cost } : null;
    case 'titheCut':
      // Round 62 heal-axis mirror: same never-guess rule; with a
      // chosen discard the HEALS number is exact (wrapper applies
      // Ferryman/upgrade/Glass after the base here, Pearl included).
      return discardCard ? { label: 'HEALS', amount: 3 + discardCard.cost + (hasAdvantage ? 2 : 0) + (atLocation('tide-pool') ? 3 : 0) + (hasRelic(side, 'tidePearl') ? 2 : 0) } : null;
    case 'lastEmber':
      return { label: 'HITS', amount: 3 + (isDesperate(side) ? 4 : 0) + (chainCount > 0 ? 2 : 0) + (kindledBonus ? kindlePower(side) : 0) + (veiledBonus ? 2 : 0) + (hasAdvantage ? 2 : 0) };
    case 'lastTide':
      return { label: 'HEALS', amount: 4 + (isDesperate(side) ? 3 : 0) + (hasAdvantage ? 2 : 0) + (atLocation('tide-pool') ? 3 : 0) + (atLocation('lastdeep') ? 1 : 0) + (hasRelic(side, 'tidePearl') ? 2 : 0) };
    case 'dawnseed':
      return { label: 'NEXT', amount: 5 + (hasAdvantage ? 2 : 0) + (hasRelic(side, 'tidePearl') ? 2 : 0) };
    case 'dawnward':
      return { label: 'NEXT', amount: 5 + shieldRelicBonus(side) };
    case 'groveTithe':
      return { label: '+SHIELD', amount: 4 + 2 * Math.min(3, side.burn) + (chainCount > 0 ? 2 : 0) + (hasAdvantage ? 2 : 0) + shieldRelicBonus(side) };
    case 'slowEmber':
      return { label: 'NEXT', amount: 6 + (chainCount > 0 ? 2 : 0) + (kindledBonus ? kindlePower(side) : 0) + (veiledBonus ? 2 : 0) + (hasAdvantage ? 2 : 0) };
    case 'veiledKindle':
      return { label: 'HITS', amount: 4 + (chainCount > 0 ? 2 : 0) + (kindledBonus ? kindlePower(side) : 0) + (veiledBonus ? 2 : 0) + (hasAdvantage ? 2 : 0) };
    case 'heartwick':
      return { label: 'HITS', amount: 4 + 2 * side.thorns + (hasAdvantage ? 2 : 0) + (atLocation('grove-hollow') ? 2 : 0) };
    case 'emberWaltz':
      return { label: 'HITS', amount: 3 + (playedBefore >= 2 ? 4 : 0) + (chainCount > 0 ? 2 : 0) + (kindledBonus ? kindlePower(side) : 0) + (veiledBonus ? 2 : 0) + (hasAdvantage ? 2 : 0) };
    case 'slowfireSigil':
      return { label: 'HITS', amount: 3 + (chainCount > 0 ? 2 : 0) + (kindledBonus ? kindlePower(side) : 0) + (veiledBonus ? 2 : 0) + (hasAdvantage ? 2 : 0) };
    case 'echoSigil': {
      // No first card yet: no number (never guess). With one, the
      // amount is half its stored dealt damage — wrapper-safe (the
      // ECHO label matches no modifier branch and play applies raw).
      const first = side.ctx.played[0];
      return first ? { label: 'ECHO', amount: Math.floor((first.damageDealt || 0) / 2) } : null;
    }
    case 'tideTithe':
      return { label: 'HEALS', amount: 3 + 2 * Math.min(3, side.burn) + (hasAdvantage ? 2 : 0) + (atLocation('tide-pool') ? 3 : 0) + (hasRelic(side, 'tidePearl') ? 2 : 0) };
    case 'slowStudy':
      return { label: 'NEXT', amount: 2 + (atLocation('moonwell') ? 1 : 0) };
    case 'bankedSpark':
      // Delayed energy (round 53): like Slow Study, the amount never
      // scales with chain/advantage — Sparkdeep (round 84) is the
      // one seat that deepens it, badged exactly here and frozen.
      return { label: 'NEXT', amount: 1 + (atLocation('sparkdeep') ? 1 : 0) };
    case 'slowChill':
      return { label: 'NEXT', amount: 1 };
    case 'slowThorns':
      return { label: 'NEXT', amount: 2 + thornGainBonus(state, side) };
    case 'chillMend':
      return { label: 'HEALS', amount: 4 + (hasAdvantage ? 2 : 0) + (atLocation('tide-pool') ? 3 : 0) + (hasRelic(side, 'tidePearl') ? 2 : 0) };
    case 'slowBurn':
      return { label: 'NEXT', amount: 2 };
    case 'ashenMend':
      return { label: 'HEALS', amount: 2 + Math.min(6, side.discard.length) + (hasAdvantage ? 2 : 0) + (hasRelic(side, 'tidePearl') ? 2 : 0) };
    case 'gravebloom': {
      // Round 72: exhaust-axis scaler — the pile count as it stands
      // before the play (this card does not exhaust itself).
      const exhausted = Array.isArray(side.exhaust) ? side.exhaust.length : 0;
      return { label: 'HITS', amount: 2 + Math.min(6, exhausted) + (hasAdvantage ? 2 : 0) };
    }
    case 'cairnMend': {
      const exhausted = Array.isArray(side.exhaust) ? side.exhaust.length : 0;
      return { label: 'HEALS', amount: 2 + Math.min(6, exhausted) + (hasAdvantage ? 2 : 0) + (atLocation('cairndeep') ? 1 : 0) + (hasRelic(side, 'tidePearl') ? 2 : 0) };
    }
    case 'prismward': {
      // Round 78: Rainbow Prism's shield twin — distinct elements
      // already played this turn (preview reads the same set).
      const distinct = new Set(side.ctx.played.map((played) => played.element)).size;
      return { label: '+SHIELD', amount: 2 + 2 * Math.min(3, distinct) + (hasAdvantage ? 2 : 0) + shieldRelicBonus(side) };
    }
    case 'cairnDraw': {
      // Round 86: exhaust-axis draw — frozen pre-play pile count
      // (this card does not exhaust itself), badged as DRAWS.
      const exhausted = Array.isArray(side.exhaust) ? side.exhaust.length : 0;
      return { label: 'DRAWS', amount: 1 + Math.min(3, exhausted) };
    }
    case 'pyreWard':
      // Round 85: foe-burn shield — live foe Burning (nothing
      // removes it first), shieldRelicBonus in base.
      return { label: '+SHIELD', amount: 2 + Math.min(4, foe.burn) + (hasAdvantage ? 2 : 0) + shieldRelicBonus(side) };
    case 'wardmend':
      // Round 84: shield-axis heal — frozen live shield count
      // (mirrors Rampart), Pearl in healSide as usual.
      return { label: 'HEALS', amount: 2 + Math.min(6, Math.floor(side.shield / 2)) + (hasAdvantage ? 2 : 0) + (atLocation('grove-hollow') ? 2 : 0) + (hasRelic(side, 'tidePearl') ? 2 : 0) };
    case 'sunward':
      // Round 83: sun-axis shield — live Sun charge (the play
      // freezes it before the chain grant lands).
      return { label: '+SHIELD', amount: 2 + 2 * side.charge + (hasAdvantage ? 2 : 0) + shieldRelicBonus(side) };
    case 'ashenWard':
      // Round 82: discard-axis shield — frozen pre-play pile
      // (mirrors Ashen Mend), shieldRelicBonus in base.
      return { label: '+SHIELD', amount: 2 + Math.min(6, side.discard.length) + (hasAdvantage ? 2 : 0) + shieldRelicBonus(side) };
    case 'bulwarkBloom':
      // Round 81: thorn-axis shield — frozen live Thorn count
      // (this card grows none), shieldRelicBonus in base.
      return { label: '+SHIELD', amount: 2 + Math.min(4, side.thorns) + (hasAdvantage ? 2 : 0) + shieldRelicBonus(side) };
    case 'feastbloom':
      return { label: 'HEALS', amount: 2 + Math.min(4, foe.burn) + (hasAdvantage ? 2 : 0) + (atLocation('grove-hollow') ? 2 : 0) + (hasRelic(side, 'tidePearl') ? 2 : 0) };
    case 'rampart':
      // Round 76: shield-axis scaler — the frozen pre-play shield,
      // one point per 2 shield, capped; mirrors Thornbloom's read.
      return { label: 'HITS', amount: 2 + Math.min(6, Math.floor(side.shield / 2)) + (hasAdvantage ? 2 : 0) };
    case 'galebreaker':
      // Round 73: Wardbreaker's hit exactly (strip + chain draw are
      // unbadged secondaries, mirrored in play below).
      return { label: 'HITS', amount: 3 + (hasAdvantage ? 2 : 0) };
    case 'soulCairn':
      // Round 73: Soul Spark's shield exactly (exhaust-scaling heal
      // is the unbadged secondary, Tide Mend pattern).
      return { label: '+SHIELD', amount: 3 + (hasAdvantage ? 2 : 0) + shieldRelicBonus(side) };
    case 'dawnbriar':
      // Round 64: Dawnseed's frozen heal exactly (the draw-1 half is
      // the unbadged secondary, like Slowfire's burn). The NEXT-heal
      // wrapper branch applies ✚ upgrade and Glass halving.
      return { label: 'NEXT', amount: 5 + (hasAdvantage ? 2 : 0) + (hasRelic(side, 'tidePearl') ? 2 : 0) };
    case 'thornwake':
      // Round 64: Slow Thorns' frozen thorn gain exactly (the
      // immediate +2 is the unbadged secondary). Briardeep
      // (round 85) adds +1 to the gain — badged here, frozen there.
      return { label: 'NEXT', amount: 2 + thornGainBonus(state, side) + (atLocation('briardeep') ? 1 : 0) };
    default:
      return null;
  }
}

// Preview wrapper (rounds 38–39): the switch above reads the card's
// own formula; shared hit modifiers that playCard applies inside
// dealDamage/gainShield are mirrored here so badge == actual always.
export function previewCardImpact(state, side, card, discardCard) {
  const base = previewCardImpactBase(state, side, card, discardCard);
  if (!base) return null;
  let amount = base.amount;
  const locKind = state && state.location ? state.location.kind : '';
  const isHit = base.label === 'HITS' || base.label === 'REFLECTS';
  // Order mirrors dealDamage: upgrade bonus, location bonus, mutator
  // bonus, weakness cut.
  if (isHit && card.up) amount += upBonusOf(card);
  // Vesper phase (round 80): below half HP her witch-fire hits
  // +2 instead of +1 (live read on both paths; player badges
  // never include the rival-only bonus).
  if (isHit && side === state.rival && state.rivalTrait === 'emberwitch' && card.element === 'flame') amount += (side.maxHp > 0 && side.hp * 2 <= side.maxHp) ? 2 : 1;
  // Flamheart (round 81): boss-relic Flame +1, after witch-fire
  // and before Cinder Stage — dealDamage mirrors this position.
  if (isHit && card.element === 'flame' && hasRelic(side, 'flamheart')) amount += 1;
  // Groveheart (round 84): boss-relic Grove +1, after Flamheart
  // — dealDamage mirrors this position.
  if (isHit && card.element === 'grove' && hasRelic(side, 'groveheart')) amount += 1;
  // Runheart (round 85): boss-relic Stone +1, after Groveheart
  // — dealDamage mirrors this position.
  if (isHit && card.element === 'stone' && hasRelic(side, 'runheart')) amount += 1;
  if (isHit && card.element === 'flame' && locKind === 'cinder-stage') amount += 1;
  // Ashen Court (round 47): late Flame hits +1 — at resolution the
  // current card is already in ctx.played, so preview (pre-play)
  // counts >=1 prior card for the same >=2 threshold.
  if (isHit && card.element === 'flame' && locKind === 'ashen-court' && side.ctx.played.length >= 1) amount += 1;
  if (isHit && hasRelic(side, 'glassTable')) amount += 1;
  // Dim Tithe (round 74): after Glass, before the Weakness cut.
  if (isHit && hasRelic(side, 'dimTithe')) amount = Math.max(0, amount - 1);
  if (isHit && side.weak > 0) amount = Math.max(0, amount - 3);
  // Order mirrors gainShield (round 43): stoneHeart is included in
  // base, then Rune Circle +1, Iron Tithe -2, upgrade ◆ +1 LAST.
  if (base.label === '+SHIELD' && card.element === 'stone' && locKind === 'rune-circle') amount += 1;
  if (base.label === '+SHIELD' && card.element === 'stone' && locKind === 'thornforge' && side.thorns > 0) amount += 1;
  if (base.label === '+SHIELD' && card.element === 'stone' && locKind === 'deepforge') amount += 1;
  if (base.label === '+SHIELD' && hasRelic(side, 'ironTithe')) amount = Math.max(0, amount - 2);
  if (base.label === '+SHIELD' && hasRelic(side, 'paleTithe')) amount = Math.max(0, amount - 1);
  if (base.label === '+SHIELD' && card.up && SHIELD_UPGRADEABLE_SET.has(card.kind)) amount += upBonusOf(card);
  // Order mirrors healSide: pearl included in base, Ferryman's Rest
  // +2 (round 47), upgrade ✚ +1, then Glass halving. Delayed NEXT
  // gifts keep their play-time freeze and never gain this seat bonus.
  // Tideheart (round 82): boss-relic Tide heal +1, after Pearl
  // (in base) and before Ferryman — healSide mirrors it.
  if (base.label === 'HEALS' && card.element === 'tide' && hasRelic(side, 'tideheart')) amount += 1;
  if (base.label === 'HEALS' && locKind === 'ferryman-rest' && side.hp <= 15) amount += 2;
  if (base.label === 'HEALS' && hasRelic(side, 'ferryheart') && side.hp <= 15) amount += 2;
  if (base.label === 'HEALS' && card.up && HEAL_UPGRADEABLE_SET.has(card.kind)) amount += upBonusOf(card);
  if (base.label === 'HEALS' && hasRelic(side, 'mendTithe')) amount = Math.max(0, amount - 1);
  if (base.label === 'HEALS' && hasRelic(side, 'glassTable')) amount = Math.floor(amount / 2);
  // Delayed gifts (rounds 46/48): amounts freeze at play time (the
  // seat may shift before resolution), in the same modifier order as
  // the immediate versions — hit-next: upgrade -> Cinder -> Ashen ->
  // Glass -> weakness cut; heal-next: Pearl (in base) -> upgrade ->
  // Mend Tithe -1 (R69) -> Glass; shield-next: Stone Heart (in base)
  // -> Rune -> Deepforge -> Tithe -> up.
  if (base.label === 'NEXT' && UPGRADEABLE_SET.has(card.kind)) {
    if (card.up) amount += upBonusOf(card);
    if (card.element === 'flame' && locKind === 'cinder-stage') amount += 1;
    if (card.element === 'flame' && locKind === 'ashen-court' && side.ctx.played.length >= 1) amount += 1;
    if (card.element === 'flame' && hasRelic(side, 'flamheart')) amount += 1;
    if (hasRelic(side, 'glassTable')) amount += 1;
    if (hasRelic(side, 'dimTithe')) amount = Math.max(0, amount - 1);
    if (side.weak > 0) amount = Math.max(0, amount - 3);
  }
  if (base.label === 'NEXT' && HEAL_UPGRADEABLE_SET.has(card.kind)) {
    if (card.up) amount += upBonusOf(card);
    if (hasRelic(side, 'mendTithe')) amount = Math.max(0, amount - 1);
    if (hasRelic(side, 'glassTable')) amount = Math.floor(amount / 2);
  }
  if (base.label === 'NEXT' && SHIELD_UPGRADEABLE_SET.has(card.kind)) {
    if (card.element === 'stone' && locKind === 'rune-circle') amount += 1;
    if (card.element === 'stone' && locKind === 'deepforge') amount += 1;
    // Dawndeep (round 82): Dawnward's frozen ward +1 at this seat.
    if (card.kind === 'dawnward' && locKind === 'dawndeep') amount += 1;
    if (hasRelic(side, 'ironTithe')) amount = Math.max(0, amount - 2);
    if (hasRelic(side, 'paleTithe')) amount = Math.max(0, amount - 1);
    if (card.up) amount += upBonusOf(card);
  }
  return amount === base.amount ? base : { label: base.label, amount };
}

// Raw damage (rounds 48/49): shield-absorbing hit with NO central
// modifiers and no Thorns bite — used by delayed Slow Ember landings
// and Echo Sigil copies, whose amounts are frozen at scheduling /
// copying time. Event shape matches dealDamage's damage events.
function applyRawDamage(state, attacker, defender, amount, events, sourceKind, eventType) {
  const blocked = Math.min(defender.shield, amount);
  defender.shield -= blocked;
  const hpDamage = amount - blocked;
  defender.hp -= hpDamage;
  if (hpDamage > 0) defender.wasHitByFoe = true;
  attacker.stats.damageDealt += amount;
  events.push({ type: eventType || 'damage', sourceKind, amount, blocked, hpDamage, targetHp: Math.max(0, defender.hp) });
}

function dealDamage(attacker, defender, amount, events, sourceKind, state, upBonus) {
  // Central hit modifiers (rounds 38–41), in preview-wrapper order:
  // upgrade bonus, Cinder Stage flame bonus, Glass Table, weakness cut.
  if (upBonus) amount += upBonus;
  const sourceElement = CARD_LIBRARY[sourceKind] ? CARD_LIBRARY[sourceKind].element : null;
  // Vesper's witch-fire (round 51): her Flame hits land +1 harder.
  if (state && state.rivalTrait === 'emberwitch' && attacker === state.rival && sourceElement === 'flame') amount += (attacker.maxHp > 0 && attacker.hp * 2 <= attacker.maxHp) ? 2 : 1;
  // Flamheart (round 81): boss-relic Flame +1 — the preview
  // wrapper (HITS/NEXT) and the Slow Ember freeze mirror it.
  if (state && sourceElement === 'flame' && hasRelic(attacker, 'flamheart')) amount += 1;
  // Groveheart (round 84): boss-relic Grove +1 — the preview
  // HITS wrapper mirrors it.
  if (state && sourceElement === 'grove' && hasRelic(attacker, 'groveheart')) amount += 1;
  // Runheart (round 85): boss-relic Stone +1 — the preview
  // HITS wrapper mirrors it.
  if (state && sourceElement === 'stone' && hasRelic(attacker, 'runheart')) amount += 1;
  if (state && state.location && state.location.kind === 'cinder-stage' && sourceElement === 'flame') amount += 1;
  if (state && state.location && state.location.kind === 'ashen-court' && sourceElement === 'flame' && attacker.ctx.played.length >= 2) amount += 1;
  if (hasRelic(attacker, 'glassTable')) amount += 1;
  // Dim Tithe (round 74): +hit tax after Glass, before Weakness.
  if (hasRelic(attacker, 'dimTithe')) amount = Math.max(0, amount - 1);
  // Weakened next hit (round 38): spent on the first damaging hit the
  // weakened side deals, even if the cut swallows it whole.
  if (attacker.weak > 0 && amount > 0) {
    const cut = Math.min(3, amount);
    amount -= cut;
    attacker.weak -= 1;
    events.push({ type: 'weakened', sourceKind, amount: cut, weakLeft: attacker.weak });
  }
  if (amount <= 0) return;
  const blocked = Math.min(defender.shield, amount);
  defender.shield -= blocked;
  const hpDamage = amount - blocked;
  defender.hp -= hpDamage;
  if (hpDamage > 0) defender.wasHitByFoe = true;
  attacker.stats.damageDealt += amount;
  events.push({
    type: 'damage',
    sourceKind,
    amount,
    blocked,
    hpDamage,
    targetHp: Math.max(0, defender.hp),
  });
  // Thornwick bite: a defender who took HP damage answers once, through
  // any shield, straight back at the attacker. Direct HP loss here (no
  // recursion); checkDuelEnd later in playCard/useHeroPower scores it.
  if (hpDamage > 0 && defender.thorns > 0) {
    // Gravemound (round 58): thorn bites land +1 at this seat.
    // Thorn Tithe (round 67): the defender's own bites land 1 softer.
    const bite = Math.max(0, defender.thorns + (hasRelic(defender, 'briarHeart') ? 2 : 0) + (state && state.location && state.location.kind === 'gravemound' ? 1 : 0) - (hasRelic(defender, 'thornTithe') ? 1 : 0));
    defender.thorns = 0;
    attacker.hp -= bite;
    events.push({ type: 'thorns', sourceKind: 'thorns', amount: bite });
  }
}

function healSide(side, amount, events, sourceKind, upBonus, state) {
  if (hasRelic(side, 'tidePearl')) amount += 2;
  // Tideheart (round 82): boss-relic Tide heal +1, after Pearl,
  // before Ferryman — the HEALS preview wrapper mirrors it.
  if (CARD_LIBRARY[sourceKind] && CARD_LIBRARY[sourceKind].element === 'tide' && hasRelic(side, 'tideheart')) amount += 1;
  // Ferryman's Rest (round 47): +2 while HP ≤15, after Pearl and
  // before the upgrade/Glass steps, like the preview wrapper.
  if (state && state.location && state.location.kind === 'ferryman-rest' && side.hp <= 15) amount += 2;
  // Ferryheart (round 71): the Ferryman seat as a boss relic, at the
  // same position (after Pearl/Ferryman, before upgrade/Mend Tithe).
  if (hasRelic(side, 'ferryheart') && side.hp <= 15) amount += 2;
  // Round-43 upgrade bonus sits after Pearl and before Glass halving,
  // exactly like the preview wrapper.
  if (upBonus) amount += upBonus;
  // Mend Tithe (round 69): heals 1 less, after the upgrade bonus
  // and before Glass halving — the wrapper mirrors this order.
  if (hasRelic(side, 'mendTithe')) amount = Math.max(0, amount - 1);
  if (hasRelic(side, 'glassTable')) amount = Math.floor(amount / 2);
  const healed = Math.min(amount, side.maxHp - side.hp);
  side.hp += healed;
  if (healed > 0) side.stats.healsUsed += 1;
  events.push({ type: 'heal', sourceKind, amount: healed, targetHp: side.hp });
  // Ember Orchard (round 58): a played heal that lands grows 1 Thorn
  // (secondary, unbadged — the heal number itself is unchanged).
  if (healed > 0 && state && state.location && state.location.kind === 'ember-orchard') {
    side.thorns = Math.min(4, side.thorns + 1 - (hasRelic(side, 'briarTithe') ? 1 : 0));
    events.push({ type: 'thorns-set', sourceKind: 'emberOrchard', amount: side.thorns });
  }
}

function gainShield(side, amount, events, sourceKind, state, upBonus) {
  if (hasRelic(side, 'stoneHeart')) amount += 2;
  // Bulwark Heart (round 65): +1 at the Stone Heart position, so the
  // preview bases (shieldRelicBonus) and this central gain agree
  // before Rune/Thornforge bonuses and the Tithe cuts below.
  if (hasRelic(side, 'bulwarkHeart')) amount += 1;
  // Central shield modifiers (rounds 39/43), in preview-wrapper order:
  // Rune Circle stone bonus, Iron Tithe cut, upgrade ◆ bonus LAST.
  const sourceElement = CARD_LIBRARY[sourceKind] ? CARD_LIBRARY[sourceKind].element : null;
  if (state && state.location && state.location.kind === 'rune-circle' && sourceElement === 'stone') amount += 1;
  // Thornforge (round 47): +1 Stone shield while Thorns stand, after
  // Rune Circle and before the Iron Tithe cut, like the wrapper.
  if (state && state.location && state.location.kind === 'thornforge' && sourceElement === 'stone' && side.thorns > 0) amount += 1;
  // Deepforge (round 69): +1 Stone shield after Thornforge, before
  // the Tithe cuts — the wrapper mirrors this exact position.
  if (state && state.location && state.location.kind === 'deepforge' && sourceElement === 'stone') amount += 1;
  if (hasRelic(side, 'ironTithe')) amount = Math.max(0, amount - 2);
  // Pale Tithe (round 53): after Iron Tithe, before the upgrade bonus.
  if (hasRelic(side, 'paleTithe')) amount = Math.max(0, amount - 1);
  if (upBonus) amount += upBonus;
  side.shield += amount;
  events.push({ type: 'shield', sourceKind, amount, shieldTotal: side.shield });
}

function grantSunCharge(side, events, sourceKind, amount) {
  // Sunheart (round 68): every charge gain +1 hotter (chains,
  // Soul Spark) — unbadged, so preview stays exact by construction.
  side.charge = Math.min(3, side.charge + (amount || 1) + (hasRelic(side, 'sunheart') ? 1 : 0));
  events.push({ type: 'charge', sourceKind, chargeTotal: side.charge });
  if (side.charge >= 3 && !side.hand.some((held) => held.kind === 'sunfallSigil')) {
    side.hand.push(makeCard('sunfallSigil'));
    events.push({ type: 'sunfall-ready', sourceKind });
  }
}

function checkDuelEnd(state, attacker, defender) {
  if (state.over) return;
  if (defender.hp <= 0) {
    state.over = true;
    state.winner = attacker;
    state.loseReason = defender === state.player ? 'rival' : 'player';
  } else if (attacker.hp <= 0) {
    state.over = true;
    state.winner = defender;
    state.loseReason = attacker === state.player ? 'rival' : 'player';
  }
}

export function playCard(state, side, cardUid, discardUid) {
  const foe = opponentOf(state, side);
  const events = [];
  const handIndex = side.hand.findIndex((card) => card.uid === cardUid);
  if (handIndex === -1) return { ok: false, reason: 'not-in-hand', events };
  const card = side.hand[handIndex];
  const cost = effectiveCost(state, side, card);
  if (side.energy < cost) return { ok: false, reason: 'not-enough-energy', events };
  if (card.kind === 'ashenPact' && side.hp <= 3) return { ok: false, reason: 'too-weak', events };
  // Ember Cut (round 44): a distinct other hand card must be named
  // as the discard cost before any energy is spent or card moved.
  if ((card.kind === 'emberCut' || card.kind === 'titheCut') && (!discardUid || discardUid === cardUid || !side.hand.some((held) => held.uid === discardUid))) {
    return { ok: false, reason: 'needs-discard', events };
  }

  const playedBeforeThisTurn = side.ctx.played.length;
  const chainCount = elementChainCount(side, card.element);
  const kindledBonus = card.element === 'flame' && side.ctx.kindled;
  if (kindledBonus) side.ctx.kindled = false;
  const veiledBonus = card.element === 'flame' && side.ctx.veil && card.kind !== 'kindling' && card.kind !== 'cinderVeil';
  if (veiledBonus) side.ctx.veil = false;
  // Attune (round 79): consumed by the next non-Attune card —
  // unless that play was already free (Kindle waiver above or
  // Crown of Embers), so the attunement is never wasted on a
  // 0-cost play. Cost was read before this clear (mirrors Kindle).
  const attunedBonus = !!(side.ctx && side.ctx.attuned && card.kind !== 'attune' && !kindledBonus && !(hasRelic(side, 'crownOfEmbers') && side.stats.cardsPlayed === 0));
  if (attunedBonus) side.ctx.attuned = false;
  const hasAdvantage = elementDef(card.element).strongVs === foe.lastPlayedElement;
  side.lastPlayedElement = card.element;
  const advantageApplies = hasAdvantage && card.kind !== 'kindling' && card.kind !== 'rekindle';

  side.hand.splice(handIndex, 1);
  // Hand size including the played card, captured before anything
  // (notably a generated Sunfall Sigil) joins the hand during
  // resolution — previews read the hand as it was before the play.
  const handSizeBeforePlay = side.hand.length + 1;
  // Same freeze for discard/thorn counts fused scalers read (round 32):
  // captured before the splice/push/charge mutations below.
  const discardSizeBeforePlay = side.discard.length;
  const thornsBeforePlay = side.thorns;
  // Same freeze for the live shield (round 76): Rampart reads the
  // shield as it stood before this play (Ward Lens lands later).
  const shieldSizeBeforePlay = side.shield;
  // Same freeze for the exhaust pile (round 72): captured before
  // the played card joins its pile, so Gravebloom/Cairn Mend read
  // the count the preview showed.
  const exhaustSizeBeforePlay = Array.isArray(side.exhaust) ? side.exhaust.length : 0;
  // Same freeze for Sun charge (round 83): captured before the
  // chain Sun grant below, so Sunward gains the previewed charge.
  const chargeBeforePlay = side.charge;
  side.energy -= cost;
  const playedRecord = { ...card, chainCount, kindledBonus, veiledBonus, playedBeforeThisTurn, advantage: advantageApplies, costPaid: cost };
  side.ctx.played.push(playedRecord);
  side.stats.cardsPlayed += 1;
  if (advantageApplies) side.stats.advantages += 1;
  side.stats.bestTurnCards = Math.max(side.stats.bestTurnCards, side.ctx.played.length);
  // Exhaust pile (round 66): exhaust cards go to their own pile
  // (Rootcall can reclaim the newest); all others to the discard.
  if (!Array.isArray(side.exhaust)) side.exhaust = [];
  if (CARD_LIBRARY[card.kind].exhaust) side.exhaust.push(card);
  else side.discard.push(card);
  if (chainCount > 0 && card.kind !== 'sunfallSigil') {
    // Ember Vault (round 69): chain charges +1 hotter at this seat.
    grantSunCharge(side, events, card.kind, (hasRelic(side, 'dawnFlask') ? 2 : 1) + (atLocationOf(state, 'ember-vault') ? 1 : 0));
    // Chainheart (round 75): chain plays shield +1 at the Ward Lens
    // position — unbadged, mirrored by construction (no preview).
    if (hasRelic(side, 'chainheart')) {
      gainShield(side, 1, events, 'chainheart', state);
    }
  }
  events.push({ type: 'played', card: playedRecord, costPaid: cost });
  if (advantageApplies) {
    events.push({ type: 'advantage', sourceKind: card.kind, element: card.element, vs: foe.lastPlayedElement });
    if (hasRelic(side, 'wardLens')) {
      gainShield(side, 1, events, 'wardLens', state);
    }
  }

  switch (card.kind) {
    case 'kindling':
      side.ctx.kindled = true;
      events.push({ type: 'kindled', sourceKind: card.kind });
      break;
    case 'emberSnap': {
      const amount = 3 + (chainCount > 0 ? 2 : 0) + (kindledBonus ? kindlePower(side) : 0) + (veiledBonus ? 2 : 0) + (hasAdvantage ? 2 : 0);
      dealDamage(side, foe, amount, events, card.kind, state, upBonusOf(card));
      foe.burn += 2;
      events.push({ type: 'burn-applied', sourceKind: card.kind, amount: 2, burnTotal: foe.burn });
      break;
    }
    case 'phoenixSigil': {
      const amount = 6 + (chainCount > 0 ? 2 : 0) + (kindledBonus ? kindlePower(side) : 0) + (veiledBonus ? 2 : 0) + (hasAdvantage ? 2 : 0);
      dealDamage(side, foe, amount, events, card.kind, state, upBonusOf(card));
      foe.burn += 3;
      events.push({ type: 'burn-applied', sourceKind: card.kind, amount: 3, burnTotal: foe.burn });
      break;
    }
    case 'ashenArchive': {
      // This card is already on the discard pile by now; preview read
      // the pile before the play, so subtract it back out.
      const discardedBefore = Math.max(0, side.discard.length - 1);
      const amount = 2 + Math.min(6, discardedBefore) + (hasRelic(side, 'ashenLedger') ? Math.floor(discardedBefore / 3) : 0) + (hasRelic(side, 'ashLens') ? 2 : 0) + (kindledBonus ? kindlePower(side) : 0) + (veiledBonus ? 2 : 0) + (hasAdvantage ? 2 : 0);
      dealDamage(side, foe, amount, events, card.kind, state, upBonusOf(card));
      break;
    }
    case 'burstbloom': {
      const amount = 5 + 2 * playedBeforeThisTurn + (chainCount > 0 ? 1 : 0) + (hasAdvantage ? 2 : 0) + (state.location && state.location.kind === 'grove-hollow' ? 2 : 0);
      dealDamage(side, foe, amount, events, card.kind, state, upBonusOf(card));
      break;
    }
    case 'cinderWaltz': {
      const amount = 2 + (playedBeforeThisTurn >= 2 ? 4 : 0) + (kindledBonus ? kindlePower(side) : 0) + (veiledBonus ? 2 : 0) + (hasAdvantage ? 2 : 0);
      dealDamage(side, foe, amount, events, card.kind, state, upBonusOf(card));
      if (playedBeforeThisTurn >= 2) {
        foe.burn += 2;
        events.push({ type: 'burn-applied', sourceKind: card.kind, amount: 2, burnTotal: foe.burn });
      }
      break;
    }
    case 'groveBloom': {
      // Starpool (round 69): Grove Bloom draws +1 deeper here.
      const drawn = drawCards(side, 2 + (hasAdvantage ? 1 : 0) + (state.location && state.location.kind === 'grove-hollow' ? 1 : 0) + (atLocationOf(state, 'starpool') ? 1 : 0));
      events.push({ type: 'draw', sourceKind: card.kind, amount: drawn.length });
      break;
    }
    case 'stoneGuard':
      gainShield(side, 6 + (chainCount > 0 ? 2 : 0) + (hasAdvantage ? 2 : 0) + (state.location && state.location.kind === 'stone-shrine' ? 3 : 0) + (atLocationOf(state, 'guarddeep') ? 1 : 0), events, card.kind, state, upBonusOf(card));
      break;
    case 'tideMend': {
      const wasBurning = side.burn > 0;
      if (wasBurning) {
        side.burn = 0;
        events.push({ type: 'cleansed', sourceKind: card.kind });
      }
      healSide(side, 4 + (wasBurning ? 3 : 0) + (hasAdvantage ? 2 : 0) + (state.location && state.location.kind === 'tide-pool' ? 3 : 0), events, card.kind, upBonusOf(card), state);
      gainShield(side, 2, events, card.kind, state);
      break;
    }
    case 'counterwave': {
      gainShield(side, 3 + (hasAdvantage ? 2 : 0), events, card.kind, state);
      if (side.wasHitByFoe) {
        const reflectAmount = 5 + (atLocationOf(state, 'moonlit-tide') ? 3 : 0) + (hasRelic(side, 'mirrorCharm') ? 2 : 0);
        dealDamage(side, foe, reflectAmount, events, card.kind, state, upBonusOf(card));
        events.push({ type: 'reflected', sourceKind: card.kind, amount: reflectAmount });
      }
      break;
    }
    case 'secondWind': {
      healSide(side, 7 + (hasAdvantage ? 2 : 0) + (state.location && state.location.kind === 'tide-pool' ? 3 : 0), events, card.kind, upBonusOf(card), state);
      const drawn = drawCards(side, 1);
      events.push({ type: 'draw', sourceKind: card.kind, amount: drawn.length });
      break;
    }
    case 'ashenPact': {
      side.hp -= 3;
      side.energy += 2 + (hasAdvantage ? 1 : 0);
      events.push({ type: 'pact', sourceKind: card.kind, amount: 3 });
      const drawn = drawCards(side, 1);
      events.push({ type: 'draw', sourceKind: card.kind, amount: drawn.length });
      break;
    }
    case 'wardbreaker': {
      const stripped = foe.shield;
      foe.shield = 0;
      events.push({ type: 'shield-stripped', sourceKind: card.kind, amount: stripped });
      dealDamage(side, foe, 2 + (hasAdvantage ? 2 : 0), events, card.kind, state, upBonusOf(card));
      break;
    }
    case 'highwater': {
      dealDamage(side, foe, Math.min(8, handSizeBeforePlay) + (hasAdvantage ? 2 : 0), events, card.kind, state, upBonusOf(card));
      break;
    }
    case 'emberTide': {
      const bonus = foe.burn > 0 ? 2 : 0;
      dealDamage(side, foe, 2 + bonus + (hasAdvantage ? 2 : 0), events, card.kind, state, upBonusOf(card));
      gainShield(side, 2, events, card.kind, state);
      break;
    }
    case 'soulSpark': {
      gainShield(side, 3 + (hasAdvantage ? 2 : 0), events, card.kind, state, upBonusOf(card));
      grantSunCharge(side, events, card.kind);
      break;
    }
    case 'thornwick':
      gainShield(side, 3 + (hasAdvantage ? 2 : 0), events, card.kind, state, upBonusOf(card));
      side.thorns = Math.min(4, side.thorns + 2 - (hasRelic(side, 'briarTithe') ? 1 : 0) + (hasRelic(side, 'thornCrown') ? 1 : 0) + (atLocationOf(state, 'thorn-garden') ? 1 : 0) + (atLocationOf(state, 'bramble-court') && side.shield > 0 ? 1 : 0));
      events.push({ type: 'thorns-set', sourceKind: card.kind, amount: side.thorns });
      break;
    case 'witherBloom': {
      const amount = 3 + Math.min(4, foe.burn) + (hasAdvantage ? 2 : 0) + (atLocationOf(state, 'grove-hollow') ? 2 : 0);
      dealDamage(side, foe, amount, events, card.kind, state, upBonusOf(card));
      break;
    }
    case 'thornbloom': {
      const amount = 3 + side.thorns + (hasAdvantage ? 2 : 0) + (atLocationOf(state, 'grove-hollow') ? 2 : 0) + (hasRelic(side, 'briarLens') ? 2 : 0);
      dealDamage(side, foe, amount, events, card.kind, state, upBonusOf(card));
      break;
    }
    case 'heartthorn': {
      const amount = 2 + 2 * side.thorns + (hasAdvantage ? 2 : 0) + (atLocationOf(state, 'grove-hollow') ? 2 : 0) + (hasRelic(side, 'briarLens') ? 2 : 0);
      dealDamage(side, foe, amount, events, card.kind, state, upBonusOf(card));
      break;
    }
    case 'moltenCore':
      gainShield(side, 4 + (hasAdvantage ? 2 : 0), events, card.kind, state, upBonusOf(card));
      side.thorns = Math.min(4, side.thorns + 2 - (hasRelic(side, 'briarTithe') ? 1 : 0) + (hasRelic(side, 'thornCrown') ? 1 : 0) + (atLocationOf(state, 'thorn-garden') ? 1 : 0) + (atLocationOf(state, 'bramble-court') && side.shield > 0 ? 1 : 0));
      events.push({ type: 'thorns-set', sourceKind: card.kind, amount: side.thorns });
      break;
    case 'galeStep':
      side.energy += 1;
      events.push({ type: 'gale', sourceKind: card.kind });
      if (chainCount > 0) {
        const drawn = drawCards(side, 1);
        events.push({ type: 'draw', sourceKind: card.kind, amount: drawn.length });
      }
      break;
    case 'briarPatch': {
      const hadThorns = side.thorns > 0;
      side.thorns = Math.min(4, side.thorns + 2 - (hasRelic(side, 'briarTithe') ? 1 : 0) + (hasRelic(side, 'thornCrown') ? 1 : 0) + (atLocationOf(state, 'thorn-garden') ? 1 : 0) + (atLocationOf(state, 'bramble-court') && side.shield > 0 ? 1 : 0));
      events.push({ type: 'thorns-set', sourceKind: card.kind, amount: side.thorns });
      if (hadThorns) {
        const drawn = drawCards(side, 1);
        events.push({ type: 'draw', sourceKind: card.kind, amount: drawn.length });
      }
      break;
    }
    case 'cinderVeil':
      gainShield(side, 3 + (hasAdvantage ? 2 : 0), events, card.kind, state, upBonusOf(card));
      side.ctx.veil = true;
      events.push({ type: 'veiled', sourceKind: card.kind });
      break;
    case 'glassDagger': {
      const amount = 2 + (playedBeforeThisTurn === 0 ? 3 : 0) + (hasAdvantage ? 2 : 0);
      dealDamage(side, foe, amount, events, card.kind, state, upBonusOf(card));
      break;
    }
    case 'anchorstone':
      gainShield(side, 2 + (side.thorns > 0 ? 2 : 0) + (hasAdvantage ? 2 : 0), events, card.kind, state, upBonusOf(card));
      break;
    case 'runeWard':
      gainShield(side, 4 + (hasAdvantage ? 2 : 0), events, card.kind, state);
      if (foe.shield > 0) dealDamage(side, foe, 2 + (hasAdvantage ? 2 : 0), events, card.kind, state, upBonusOf(card));
      break;
    case 'runeAnchor':
      // Round 70: shield 5 first (Rune Ward order), then the ward
      // hit when the foe still holds shield — mirrored in preview.
      gainShield(side, 5 + (hasAdvantage ? 2 : 0), events, card.kind, state);
      if (foe.shield > 0) dealDamage(side, foe, 3 + (hasAdvantage ? 2 : 0), events, card.kind, state, upBonusOf(card));
      break;
    case 'emberMoss':
      healSide(side, 5 + (hasAdvantage ? 2 : 0) + (atLocationOf(state, 'mossdeep') ? 1 : 0), events, card.kind, upBonusOf(card), state);
      if (side.burn === 0) {
        const drawn = drawCards(side, 1);
        events.push({ type: 'draw', sourceKind: card.kind, amount: drawn.length });
      }
      break;
    case 'galeBloom': {
      const stoneFirst = side.ctx.played.some((played) => played.element === 'stone');
      const amount = 3 + (stoneFirst ? 3 : 0) + (hasAdvantage ? 2 : 0) + (state.location && state.location.kind === 'grove-hollow' ? 2 : 0);
      dealDamage(side, foe, amount, events, card.kind, state, upBonusOf(card));
      break;
    }
    case 'frostSnare':
      if (foe.burn > 0) {
        foe.burn -= 1;
        events.push({ type: 'snuffed', sourceKind: card.kind, amount: 1, burnTotal: foe.burn });
        dealDamage(side, foe, 2 + (hasAdvantage ? 2 : 0), events, card.kind, state, upBonusOf(card));
      } else {
        gainShield(side, 3 + (hasAdvantage ? 2 : 0), events, card.kind, state);
      }
      break;
    case 'syphon': {
      const stolen = Math.min(2, foe.shield);
      foe.shield -= stolen;
      side.shield += stolen;
      events.push({ type: 'syphon', sourceKind: card.kind, amount: stolen });
      if (stolen === 0) {
        const drawn = drawCards(side, 1);
        events.push({ type: 'draw', sourceKind: card.kind, amount: drawn.length });
      }
      break;
    }
    case 'rootanchor': {
      // Round 68: arm the retain for this side's next beginTurn.
      side.retainNext = Math.max(side.retainNext || 0, 2);
      events.push({ type: 'retain-set', sourceKind: card.kind, amount: 2 });
      break;
    }
    case 'reweave': {
      // Round 71: the newest discard card EXCEPT this card itself
      // (it joined the pile above) goes back on the deck top —
      // drawCards pops the deck end, so push = drawn next. Empty
      // pile (only Reweave itself) falls back to a draw.
      let reweaveIndex = -1;
      for (let i = side.discard.length - 1; i >= 0; i--) {
        if (side.discard[i].uid !== card.uid) { reweaveIndex = i; break; }
      }
      const rewoven = reweaveIndex >= 0 ? side.discard.splice(reweaveIndex, 1)[0] : null;
      if (rewoven) {
        side.deck.push(rewoven);
        events.push({ type: 'rewoven', sourceKind: card.kind, cardName: rewoven.name });
      } else {
        const drawn = drawCards(side, 1);
        events.push({ type: 'draw', sourceKind: card.kind, amount: drawn.length });
      }
      break;
    }
    case 'attune': {
      side.ctx.attuned = true;
      events.push({ type: 'attuned', sourceKind: card.kind, amount: 1 });
      break;
    }
    case 'undertow': {
      // Round 77: the deck top sinks to the bottom (drawCards pops
      // the end), then 1 draws — the card under it. Empty deck:
      // the draw reshuffles the discard as usual. No badge.
      let sank = false;
      if (side.deck.length > 0) {
        side.deck.unshift(side.deck.pop());
        sank = true;
      }
      const drawn = drawCards(side, 1);
      events.push({ type: 'draw', sourceKind: card.kind, amount: drawn.length });
      if (sank) events.push({ type: 'undertow', sourceKind: card.kind, amount: 1 });
      break;
    }
    case 'dredge': {
      // Round 75: the OLDEST discard card except this one (it sits
      // newest on the pile) returns to hand; else draw 1 (Reweave
      // fallback shape). Physical card, flags intact.
      let dredgeIndex = -1;
      for (let i = 0; i < side.discard.length; i++) {
        if (side.discard[i].uid !== card.uid) { dredgeIndex = i; break; }
      }
      const dredged = dredgeIndex >= 0 ? side.discard.splice(dredgeIndex, 1)[0] : null;
      if (dredged) {
        side.hand.push(dredged);
        events.push({ type: 'dredged', sourceKind: card.kind, cardName: dredged.name });
      } else {
        const drawn = drawCards(side, 1);
        events.push({ type: 'draw', sourceKind: card.kind, amount: drawn.length });
      }
      break;
    }
    case 'rootcall': {
      // Round 66: the physical newest exhausted card (uid, foil and
      // upgrade flags intact) returns to hand; empty pile → draw 1
      // (Rekindle's fallback, so the card never whiffs).
      if (!Array.isArray(side.exhaust)) side.exhaust = [];
      const reclaimed = side.exhaust.pop();
      if (reclaimed) {
        side.hand.push(reclaimed);
        events.push({ type: 'exhaust-returned', sourceKind: card.kind, cardName: reclaimed.name });
      } else {
        const drawn = drawCards(side, 1);
        events.push({ type: 'draw', sourceKind: card.kind, amount: drawn.length });
      }
      break;
    }
    case 'rekindle': {
      const previous = side.ctx.played.length >= 2 ? side.ctx.played[side.ctx.played.length - 2] : null;
      if (previous && previous.kind !== 'sunfallSigil') {
        const returned = makeCard(previous.kind);
        if (previous.up) returned.up = true;
        if (previous.up2) returned.up2 = true;
        side.hand.push(returned);
        events.push({ type: 'returned', sourceKind: card.kind, cardName: previous.name });
      } else {
        const drawn = drawCards(side, 1);
        events.push({ type: 'draw', sourceKind: card.kind, amount: drawn.length });
      }
      break;
    }
    case 'sunfallSigil': {
      const amount = 9 + (kindledBonus ? kindlePower(side) : 0) + (veiledBonus ? 2 : 0) + (hasAdvantage ? 2 : 0);
      side.charge = 0;
      dealDamage(side, foe, amount, events, card.kind, state, upBonusOf(card));
      break;
    }
    case 'kindledEmber': {
      const amount = 4 + (chainCount > 0 ? 2 : 0) + (kindledBonus ? kindlePower(side) : 0) + (veiledBonus ? 2 : 0) + (hasAdvantage ? 2 : 0);
      dealDamage(side, foe, amount, events, card.kind, state, upBonusOf(card));
      foe.burn += 2;
      events.push({ type: 'burn-applied', sourceKind: card.kind, amount: 2, burnTotal: foe.burn });
      side.ctx.kindled = true;
      events.push({ type: 'kindled', sourceKind: card.kind });
      break;
    }
    case 'ashPhoenix': {
      const amount = 4 + Math.min(6, discardSizeBeforePlay) + (hasRelic(side, 'ashenLedger') ? Math.floor(discardSizeBeforePlay / 3) : 0) + (hasRelic(side, 'ashLens') ? 2 : 0) + (chainCount > 0 ? 2 : 0) + (kindledBonus ? kindlePower(side) : 0) + (veiledBonus ? 2 : 0) + (hasAdvantage ? 2 : 0);
      dealDamage(side, foe, amount, events, card.kind, state, upBonusOf(card));
      foe.burn += 3;
      events.push({ type: 'burn-applied', sourceKind: card.kind, amount: 3, burnTotal: foe.burn });
      break;
    }
    case 'tidalRequital': {
      const wasBurning = side.burn > 0;
      if (wasBurning) {
        side.burn = 0;
        events.push({ type: 'cleansed', sourceKind: card.kind });
      }
      healSide(side, 4 + (wasBurning ? 3 : 0) + (hasAdvantage ? 2 : 0) + (state.location && state.location.kind === 'tide-pool' ? 3 : 0), events, card.kind, 0, state);
      gainShield(side, 5 + (hasAdvantage ? 2 : 0), events, card.kind, state);
      if (side.wasHitByFoe) {
        const reflectAmount = 5 + (atLocationOf(state, 'moonlit-tide') ? 3 : 0) + (hasRelic(side, 'mirrorCharm') ? 2 : 0);
        dealDamage(side, foe, reflectAmount, events, card.kind, state, upBonusOf(card));
        events.push({ type: 'reflected', sourceKind: card.kind, amount: reflectAmount });
      }
      break;
    }
    case 'stonewallAnchor':
      gainShield(side, 8 + (chainCount > 0 ? 2 : 0) + (thornsBeforePlay > 0 ? 2 : 0) + (hasAdvantage ? 2 : 0) + (state.location && state.location.kind === 'stone-shrine' ? 3 : 0), events, card.kind, state, upBonusOf(card));
      break;
    case 'moltenWall': {
      gainShield(side, 7 + (chainCount > 0 ? 2 : 0) + (hasAdvantage ? 2 : 0) + (state.location && state.location.kind === 'stone-shrine' ? 3 : 0), events, card.kind, state, upBonusOf(card));
      side.thorns = Math.min(4, side.thorns + 2 - (hasRelic(side, 'briarTithe') ? 1 : 0) + (hasRelic(side, 'thornCrown') ? 1 : 0) + (atLocationOf(state, 'thorn-garden') ? 1 : 0) + (atLocationOf(state, 'bramble-court') && side.shield > 0 ? 1 : 0));
      events.push({ type: 'thorns-set', sourceKind: card.kind, amount: side.thorns });
      break;
    }
    case 'tidalSyphon': {
      const wasBurning = side.burn > 0;
      if (wasBurning) {
        side.burn = 0;
        events.push({ type: 'cleansed', sourceKind: card.kind });
      }
      healSide(side, 4 + (wasBurning ? 3 : 0) + (hasAdvantage ? 2 : 0) + (state.location && state.location.kind === 'tide-pool' ? 3 : 0), events, card.kind, 0, state);
      const stolen = Math.min(2, foe.shield);
      foe.shield -= stolen;
      side.shield += stolen;
      events.push({ type: 'syphon', sourceKind: card.kind, amount: stolen });
      break;
    }
    case 'briarwick': {
      gainShield(side, 4 + (hasAdvantage ? 2 : 0), events, card.kind, state, upBonusOf(card));
      side.thorns = Math.min(4, side.thorns + 3 - (hasRelic(side, 'briarTithe') ? 1 : 0) + (hasRelic(side, 'thornCrown') ? 1 : 0) + (atLocationOf(state, 'thorn-garden') ? 1 : 0) + (atLocationOf(state, 'bramble-court') && side.shield > 0 ? 1 : 0));
      events.push({ type: 'thorns-set', sourceKind: card.kind, amount: side.thorns });
      if (thornsBeforePlay > 0) {
        const drawn = drawCards(side, 1);
        events.push({ type: 'draw', sourceKind: card.kind, amount: drawn.length });
      }
      break;
    }
    case 'frostDagger': {
      const amount = 2 + (playedBeforeThisTurn === 0 ? 3 : 0) + (hasAdvantage ? 2 : 0);
      if (foe.burn > 0) {
        foe.burn -= 1;
        events.push({ type: 'snuffed', sourceKind: card.kind, amount: 1, burnTotal: foe.burn });
      } else {
        gainShield(side, 3 + (hasAdvantage ? 2 : 0), events, card.kind, state);
      }
      dealDamage(side, foe, amount, events, card.kind, state, upBonusOf(card));
      break;
    }
    case 'dullmist': {
      dealDamage(side, foe, 1 + (hasAdvantage ? 2 : 0), events, card.kind, state, upBonusOf(card));
      foe.weak = Math.min(2, (foe.weak || 0) + 1);
      events.push({ type: 'weak-applied', sourceKind: card.kind, amount: foe.weak });
      break;
    }
    case 'emberTithe': {
      const amount = 3 + 2 * Math.min(3, side.burn) + (chainCount > 0 ? 2 : 0) + (kindledBonus ? kindlePower(side) : 0) + (veiledBonus ? 2 : 0) + (hasAdvantage ? 2 : 0);
      dealDamage(side, foe, amount, events, card.kind, state, upBonusOf(card));
      side.burn += 2;
      events.push({ type: 'self-burned', sourceKind: card.kind, amount: 2, burnTotal: side.burn });
      break;
    }
    case 'rainbowPrism': {
      const distinct = new Set(side.ctx.played.slice(0, playedBeforeThisTurn).map((played) => played.element)).size;
      const amount = 2 + 2 * Math.min(3, distinct) + (hasAdvantage ? 2 : 0) + (atLocationOf(state, 'grove-hollow') ? 2 : 0);
      dealDamage(side, foe, amount, events, card.kind, state, upBonusOf(card));
      break;
    }
    case 'cairnDraw': {
      // Round 86: frozen exhaust count (before this play),
      // mirroring the DRAWS preview exactly.
      const drawn = drawCards(side, 1 + Math.min(3, exhaustSizeBeforePlay));
      events.push({ type: 'draw', sourceKind: card.kind, amount: drawn.length });
      break;
    }
    case 'pyreWard': {
      // Round 85: foe burn read live (nothing removes it first);
      // shield modifiers sit in gainShield/wrapper as usual.
      const pyreBonus = Math.min(4, foe.burn);
      gainShield(side, 2 + pyreBonus + (hasAdvantage ? 2 : 0), events, card.kind, state, upBonusOf(card));
      if (pyreBonus > 0) events.push({ type: 'pyre-ward', sourceKind: card.kind, amount: pyreBonus });
      break;
    }
    case 'wardmend': {
      // Round 84: frozen shield count (before this play), pairing
      // the preview exactly; bonus event feeds story/fx.
      const mendBonus = Math.min(6, Math.floor(shieldSizeBeforePlay / 2));
      healSide(side, 2 + mendBonus + (hasAdvantage ? 2 : 0) + (atLocationOf(state, 'grove-hollow') ? 2 : 0), events, card.kind, upBonusOf(card), state);
      if (mendBonus > 0) events.push({ type: 'shield-mend', sourceKind: card.kind, amount: mendBonus });
      break;
    }
    case 'sunward': {
      // Round 83: frozen Sun charge (before the chain grant),
      // mirroring the preview exactly; bonus event feeds fx.
      const sunBonus = 2 * chargeBeforePlay;
      gainShield(side, 2 + sunBonus + (hasAdvantage ? 2 : 0), events, card.kind, state, upBonusOf(card));
      if (sunBonus > 0) events.push({ type: 'sun-ward', sourceKind: card.kind, amount: sunBonus });
      break;
    }
    case 'ashenWard': {
      // Round 82: frozen discard count (before this play),
      // mirroring the Ashen Mend preview exactly; bonus event
      // feeds story/fx narration.
      const wardBonus = Math.min(6, discardSizeBeforePlay);
      gainShield(side, 2 + wardBonus + (hasAdvantage ? 2 : 0), events, card.kind, state, upBonusOf(card));
      if (wardBonus > 0) events.push({ type: 'ashen-ward', sourceKind: card.kind, amount: wardBonus });
      break;
    }
    case 'bulwarkBloom': {
      // Round 81: frozen Thorn count (before this play), pairing
      // the preview exactly; bonus event feeds story/fx.
      const wallBonus = Math.min(4, thornsBeforePlay);
      gainShield(side, 2 + wallBonus + (hasAdvantage ? 2 : 0), events, card.kind, state, upBonusOf(card));
      if (wallBonus > 0) events.push({ type: 'thorn-bloom', sourceKind: card.kind, amount: wallBonus });
      break;
    }
    case 'feastbloom': {
      // Round 80: foe burn read live (nothing removes it first);
      // Pearl/Ferryman/upgrade/Glass sit inside healSide/wrapper.
      const feastBonus = Math.min(4, foe.burn);
      healSide(side, 2 + feastBonus + (hasAdvantage ? 2 : 0) + (atLocationOf(state, 'grove-hollow') ? 2 : 0), events, card.kind, upBonusOf(card), state);
      if (feastBonus > 0) events.push({ type: 'feast-bloom', sourceKind: card.kind, amount: feastBonus });
      break;
    }
    case 'prismward': {
      // Round 78: frozen distinct count (this card excluded by the
      // slice), mirroring the preview exactly.
      const distinct = new Set(side.ctx.played.slice(0, playedBeforeThisTurn).map((played) => played.element)).size;
      const prismBonus = 2 * Math.min(3, distinct);
      gainShield(side, 2 + prismBonus + (hasAdvantage ? 2 : 0), events, card.kind, state, upBonusOf(card));
      if (prismBonus > 0) events.push({ type: 'prism-bloom', sourceKind: card.kind, amount: prismBonus });
      break;
    }
    case 'emberCut': {
      // Validated above: discardUid names another hand card. It moves
      // to the discard pile (counts it read were frozen before play).
      const fodderIndex = side.hand.findIndex((held) => held.uid === discardUid);
      const [fodder] = side.hand.splice(fodderIndex, 1);
      side.discard.push(fodder);
      events.push({ type: 'discard-cost', sourceKind: card.kind, amount: fodder.cost, cardName: fodder.name });
      dealDamage(side, foe, 3 + fodder.cost, events, card.kind, state, upBonusOf(card));
      break;
    }
    case 'titheCut': {
      const fodderIndex = side.hand.findIndex((held) => held.uid === discardUid);
      const [fodder] = side.hand.splice(fodderIndex, 1);
      side.discard.push(fodder);
      events.push({ type: 'discard-cost', sourceKind: card.kind, amount: fodder.cost, cardName: fodder.name });
      healSide(side, 3 + fodder.cost + (hasAdvantage ? 2 : 0) + (state.location && state.location.kind === 'tide-pool' ? 3 : 0), events, card.kind, upBonusOf(card), state);
      break;
    }
    case 'lastEmber': {
      const desperate = isDesperate(side);
      dealDamage(side, foe, 3 + (desperate ? 4 : 0) + (chainCount > 0 ? 2 : 0) + (kindledBonus ? kindlePower(side) : 0) + (veiledBonus ? 2 : 0) + (hasAdvantage ? 2 : 0), events, card.kind, state, upBonusOf(card));
      if (desperate) {
        foe.burn += 3;
        events.push({ type: 'burn-applied', sourceKind: card.kind, amount: 3, burnTotal: foe.burn });
      }
      break;
    }
    case 'lastTide': {
      const desperate = isDesperate(side);
      healSide(side, 4 + (desperate ? 3 : 0) + (hasAdvantage ? 2 : 0) + (state.location && state.location.kind === 'tide-pool' ? 3 : 0) + (atLocationOf(state, 'lastdeep') ? 1 : 0), events, card.kind, upBonusOf(card), state);
      gainShield(side, 2, events, card.kind, state);
      break;
    }
    case 'dawnseed': {
      // Frozen post-modifier amount, mirroring preview+wrapper above;
      // beginTurn applies it raw (no re-evaluation at resolution).
      let amount = 5 + (hasAdvantage ? 2 : 0) + (hasRelic(side, 'tidePearl') ? 2 : 0);
      if (card.up) amount += upBonusOf(card);
      if (hasRelic(side, 'mendTithe')) amount = Math.max(0, amount - 1);
      if (hasRelic(side, 'glassTable')) amount = Math.floor(amount / 2);
      side.pendingNext.push({ kind: 'heal', amount, sourceKind: card.kind });
      events.push({ type: 'delayed-set', sourceKind: card.kind, amount });
      break;
    }
    case 'dawnward': {
      let amount = 5 + shieldRelicBonus(side);
      if (atLocationOf(state, 'rune-circle')) amount += 1;
      if (atLocationOf(state, 'deepforge')) amount += 1;
      if (atLocationOf(state, 'dawndeep')) amount += 1;
      if (hasRelic(side, 'ironTithe')) amount = Math.max(0, amount - 2);
      if (hasRelic(side, 'paleTithe')) amount = Math.max(0, amount - 1);
      if (card.up) amount += upBonusOf(card);
      side.pendingNext.push({ kind: 'shield', amount, sourceKind: card.kind });
      events.push({ type: 'delayed-set', sourceKind: card.kind, amount });
      break;
    }
    case 'groveTithe': {
      gainShield(side, 4 + 2 * Math.min(3, side.burn) + (chainCount > 0 ? 2 : 0) + (hasAdvantage ? 2 : 0), events, card.kind, state, upBonusOf(card));
      side.burn += 2;
      events.push({ type: 'self-burned', sourceKind: card.kind, amount: 2, burnTotal: side.burn });
      break;
    }
    case 'slowEmber': {
      // Frozen NEXT damage, mirroring preview+wrapper above (weakness
      // is spent now, at scheduling, like an immediate first hit).
      let amount = 6 + (chainCount > 0 ? 2 : 0) + (kindledBonus ? kindlePower(side) : 0) + (veiledBonus ? 2 : 0) + (hasAdvantage ? 2 : 0);
      if (card.up) amount += upBonusOf(card);
      if (atLocationOf(state, 'cinder-stage')) amount += 1;
      if (atLocationOf(state, 'ashen-court') && side.ctx.played.length >= 2) amount += 1;
      if (card.element === 'flame' && hasRelic(side, 'flamheart')) amount += 1;
      if (hasRelic(side, 'glassTable')) amount += 1;
      if (hasRelic(side, 'dimTithe')) amount = Math.max(0, amount - 1);
      if (side.weak > 0 && amount > 0) {
        const cut = Math.min(3, amount);
        amount -= cut;
        side.weak -= 1;
        events.push({ type: 'weakened', sourceKind: card.kind, amount: cut, weakLeft: side.weak });
      }
      side.pendingNext.push({ kind: 'damage', amount, sourceKind: card.kind });
      events.push({ type: 'delayed-set', sourceKind: card.kind, amount });
      break;
    }
    case 'veiledKindle': {
      dealDamage(side, foe, 4 + (chainCount > 0 ? 2 : 0) + (kindledBonus ? kindlePower(side) : 0) + (veiledBonus ? 2 : 0) + (hasAdvantage ? 2 : 0), events, card.kind, state, upBonusOf(card));
      side.ctx.kindled = true;
      events.push({ type: 'kindled', sourceKind: card.kind });
      side.ctx.veil = true;
      events.push({ type: 'veiled', sourceKind: card.kind });
      break;
    }
    case 'heartwick': {
      dealDamage(side, foe, 4 + 2 * thornsBeforePlay + (hasAdvantage ? 2 : 0) + (state.location && state.location.kind === 'grove-hollow' ? 2 : 0), events, card.kind, state, upBonusOf(card));
      gainShield(side, 3, events, card.kind, state);
      side.thorns = Math.min(4, side.thorns + 2 - (hasRelic(side, 'briarTithe') ? 1 : 0) + (hasRelic(side, 'thornCrown') ? 1 : 0) + (atLocationOf(state, 'thorn-garden') ? 1 : 0) + (atLocationOf(state, 'bramble-court') && side.shield > 0 ? 1 : 0));
      events.push({ type: 'thorns-set', sourceKind: card.kind, amount: side.thorns });
      break;
    }
    case 'emberWaltz': {
      const amount = 3 + (playedBeforeThisTurn >= 2 ? 4 : 0) + (chainCount > 0 ? 2 : 0) + (kindledBonus ? kindlePower(side) : 0) + (veiledBonus ? 2 : 0) + (hasAdvantage ? 2 : 0);
      dealDamage(side, foe, amount, events, card.kind, state, upBonusOf(card));
      if (playedBeforeThisTurn >= 2) {
        foe.burn += 2;
        events.push({ type: 'burn-applied', sourceKind: card.kind, amount: 2, burnTotal: foe.burn });
      }
      break;
    }
    case 'slowfireSigil': {
      const amount = 3 + (chainCount > 0 ? 2 : 0) + (kindledBonus ? kindlePower(side) : 0) + (veiledBonus ? 2 : 0) + (hasAdvantage ? 2 : 0);
      dealDamage(side, foe, amount, events, card.kind, state, upBonusOf(card));
      // Slowdeep (round 86): +1 queued Burning at that seat
      // (unbadged secondary — the HITS badge above is unchanged).
      const burnAmount = 2 + (atLocationOf(state, 'slowdeep') ? 1 : 0);
      side.pendingNext.push({ kind: 'burn', amount: burnAmount, sourceKind: card.kind });
      events.push({ type: 'delayed-set', sourceKind: card.kind, amount: burnAmount });
      break;
    }
    case 'echoSigil': {
      const first = side.ctx.played[0];
      const amount = first && first !== playedRecord ? Math.floor((first.damageDealt || 0) / 2) : 0;
      applyRawDamage(state, side, foe, amount, events, card.kind);
      break;
    }
    case 'tideTithe': {
      healSide(side, 3 + 2 * Math.min(3, side.burn) + (hasAdvantage ? 2 : 0) + (state.location && state.location.kind === 'tide-pool' ? 3 : 0), events, card.kind, upBonusOf(card), state);
      side.burn += 2;
      events.push({ type: 'self-burned', sourceKind: card.kind, amount: 2, burnTotal: side.burn });
      break;
    }
    case 'slowStudy': {
      const amount = 2 + (atLocationOf(state, 'moonwell') ? 1 : 0);
      side.pendingNext.push({ kind: 'draw', amount, sourceKind: card.kind });
      events.push({ type: 'delayed-set', sourceKind: card.kind, amount });
      break;
    }
    case 'bankedSpark': {
      // Delayed energy (round 53): frozen at +1 (Sparkdeep round
      // 84: +1 hotter at that seat), lands at the next beginTurn
      // after energy refill.
      const sparkAmount = 1 + (atLocationOf(state, 'sparkdeep') ? 1 : 0);
      side.pendingNext.push({ kind: 'energy', amount: sparkAmount, sourceKind: card.kind });
      events.push({ type: 'delayed-set', sourceKind: card.kind, amount: sparkAmount });
      break;
    }
    case 'slowChill': {
      side.pendingNext.push({ kind: 'weak', amount: 1, sourceKind: card.kind });
      events.push({ type: 'delayed-set', sourceKind: card.kind, amount: 1 });
      break;
    }
    case 'slowThorns': {
      const amount = 2 + thornGainBonus(state, side);
      side.pendingNext.push({ kind: 'thorns', amount, sourceKind: card.kind });
      events.push({ type: 'delayed-set', sourceKind: card.kind, amount });
      break;
    }
    case 'chillMend': {
      healSide(side, 4 + (hasAdvantage ? 2 : 0) + (state.location && state.location.kind === 'tide-pool' ? 3 : 0), events, card.kind, 0, state);
      // Chilldeep (round 85): the weakened ward +1 at this seat
      // (unbadged secondary — the HEALS badge is unchanged).
      if (foe.weak > 0) gainShield(side, 2 + (atLocationOf(state, 'chilldeep') ? 1 : 0), events, card.kind, state);
      break;
    }
    case 'slowBurn': {
      side.pendingNext.push({ kind: 'burn', amount: 2, sourceKind: card.kind });
      events.push({ type: 'delayed-set', sourceKind: card.kind, amount: 2 });
      break;
    }
    case 'ashenMend': {
      // Frozen discard count (captured before this card joins the
      // pile), mirroring the Ashen Archive preview exactly.
      healSide(side, 2 + Math.min(6, discardSizeBeforePlay) + (hasAdvantage ? 2 : 0), events, card.kind, upBonusOf(card), state);
      break;
    }
    case 'gravebloom': {
      // Round 72: frozen exhaust count (before this play), mirroring
      // the preview exactly; bonus event feeds story/fx narration.
      const bloomBonus = Math.min(6, exhaustSizeBeforePlay);
      dealDamage(side, foe, 2 + bloomBonus + (hasAdvantage ? 2 : 0), events, card.kind, state, upBonusOf(card));
      if (bloomBonus > 0) events.push({ type: 'exhaust-bloom', sourceKind: card.kind, amount: bloomBonus });
      break;
    }
    case 'cairnMend': {
      const bloomBonus = Math.min(6, exhaustSizeBeforePlay);
      healSide(side, 2 + bloomBonus + (hasAdvantage ? 2 : 0) + (atLocationOf(state, 'cairndeep') ? 1 : 0), events, card.kind, upBonusOf(card), state);
      if (bloomBonus > 0) events.push({ type: 'exhaust-bloom', sourceKind: card.kind, amount: bloomBonus });
      break;
    }
    case 'rampart': {
      const rampartBonus = Math.min(6, Math.floor(shieldSizeBeforePlay / 2));
      dealDamage(side, foe, 2 + rampartBonus + (hasAdvantage ? 2 : 0), events, card.kind, state, upBonusOf(card));
      if (rampartBonus > 0) events.push({ type: 'shield-bloom', sourceKind: card.kind, amount: rampartBonus });
      break;
    }
    case 'galebreaker': {
      // Round 73: Wardbreaker order (strip, then hit like its parent)
      // plus Gale Step's chain draw; strip/draw are unbadged.
      const stripped = foe.shield;
      foe.shield = 0;
      events.push({ type: 'shield-stripped', sourceKind: card.kind, amount: stripped });
      dealDamage(side, foe, 3 + (hasAdvantage ? 2 : 0), events, card.kind, state, upBonusOf(card));
      if (chainCount > 0) {
        const drawn = drawCards(side, 1);
        events.push({ type: 'draw', sourceKind: card.kind, amount: drawn.length });
      }
      break;
    }
    case 'soulCairn': {
      // Round 73: Soul Spark order (shield, Sun), then Cairn Mend's
      // frozen-count heal; only the shield is badged (preview above).
      gainShield(side, 3 + (hasAdvantage ? 2 : 0), events, card.kind, state);
      grantSunCharge(side, events, card.kind);
      healSide(side, 2 + Math.min(6, exhaustSizeBeforePlay) + (hasAdvantage ? 2 : 0), events, card.kind, 0, state);
      break;
    }
    case 'dawnbriar': {
      // Round 64: Dawnseed's frozen heal (advance/Pearl/✚/Glass in
      // preview-wrapper order) plus one immediate draw.
      let amount = 5 + (hasAdvantage ? 2 : 0) + (hasRelic(side, 'tidePearl') ? 2 : 0);
      if (card.up) amount += upBonusOf(card);
      if (hasRelic(side, 'mendTithe')) amount = Math.max(0, amount - 1);
      if (hasRelic(side, 'glassTable')) amount = Math.floor(amount / 2);
      side.pendingNext.push({ kind: 'heal', amount, sourceKind: card.kind });
      events.push({ type: 'delayed-set', sourceKind: card.kind, amount });
      const drawn = drawCards(side, 1 + (atLocationOf(state, 'ebbwell') ? 1 : 0));
      events.push({ type: 'draw', sourceKind: card.kind, amount: drawn.length });
      break;
    }
    case 'thornwake': {
      // Round 64: immediate thorn gain (Briar Patch formula via the
      // shared bonus helper) and Slow Thorns' frozen gain scheduled.
      // Briardeep (round 85): +1 at that seat, mirroring preview.
      const gain = 2 + thornGainBonus(state, side) + (atLocationOf(state, 'briardeep') ? 1 : 0);
      side.thorns = Math.min(4, side.thorns + gain);
      events.push({ type: 'thorns-set', sourceKind: card.kind, amount: side.thorns });
      side.pendingNext.push({ kind: 'thorns', amount: gain, sourceKind: card.kind });
      events.push({ type: 'delayed-set', sourceKind: card.kind, amount: gain });
      break;
    }
    default:
      break;
  }

  // Echo source (round 49): the total damage this card dealt is
  // stored on its played record for a later Echo Sigil to copy.
  playedRecord.damageDealt = events.filter((e) => e.type === 'damage').reduce((sum, e) => sum + e.amount, 0);
  checkDuelEnd(state, side, foe);
  return { ok: true, events, playedRecord };
}

export function rollLocation(state) {
  const others = LOCATIONS.filter((loc) => !state.location || loc.kind !== state.location.kind);
  state.location = others[Math.floor(state.rng() * others.length)];
  return state.location;
}

export function useHeroPower(state, side) {
  const events = [];
  if (state.over || side.powerUsed || side.energy < 2) return { ok: false, events };
  const foe = opponentOf(state, side);
  side.powerUsed = true;
  side.energy -= 2;
  events.push({ type: 'hero-power', sourceKind: 'heroPower' });
  dealDamage(side, foe, 3, events, 'heroPower', state);
  checkDuelEnd(state, side, foe);
  return { ok: true, events };
}

const REWARD_KINDS = ['kindling', 'emberSnap', 'burstbloom', 'cinderWaltz', 'groveBloom', 'stoneGuard', 'tideMend', 'counterwave', 'secondWind', 'rekindle', 'thornwick', 'syphon', 'witherBloom', 'moltenCore', 'galeStep', 'briarPatch', 'cinderVeil', 'glassDagger', 'anchorstone', 'runeWard', 'emberMoss', 'galeBloom', 'frostSnare', 'thornbloom', 'phoenixSigil', 'ashenArchive', 'highwater', 'heartthorn', 'emberTide', 'soulSpark', 'dullmist', 'emberTithe', 'rainbowPrism', 'emberCut', 'titheCut', 'lastEmber', 'lastTide', 'dawnseed', 'dawnward', 'groveTithe', 'slowEmber', 'echoSigil', 'tideTithe', 'slowStudy', 'bankedSpark', 'slowChill', 'slowThorns', 'chillMend', 'slowBurn', 'ashenMend', 'rootcall', 'rootanchor', 'reweave', 'gravebloom', 'cairnMend', 'dredge', 'rampart', 'undertow', 'prismward', 'attune', 'feastbloom', 'bulwarkBloom', 'ashenWard', 'sunward', 'wardmend', 'pyreWard', 'cairnDraw'];

export function draftChoices(state, excludeKinds) {
  const excluded = new Set(excludeKinds || []);
  const pool = REWARD_KINDS.filter((kind) => !excluded.has(kind));
  const choices = [];
  for (let i = 0; i < 3; i++) {
    const index = Math.floor(state.rng() * pool.length);
    choices.push(pool.splice(index, 1)[0]);
  }
  return choices;
}

export function applyDraftChoice(side, kind) {
  const card = makeCard(kind);
  card.foil = true;
  side.deck.push(card);
  return card;
}

export function pickRelicChoices(state, side) {
  // Boss relics (round 33) never enter the normal draft, shop or rival
  // picks — only loop-boss victories draft them (pickBossRelicChoices).
  const pool = Object.keys(RELIC_LIBRARY).filter((id) => !side.relics.includes(id) && !BOSS_RELIC_IDS.includes(id) && !MUTATOR_IDS.includes(id));
  const choices = [];
  while (choices.length < 2 && pool.length > 0) {
    const index = Math.floor(state.rng() * pool.length);
    choices.push(pool.splice(index, 1)[0]);
  }
  return choices;
}

// Up to three unowned boss relics for the post-boss draft (round 33).
export function pickBossRelicChoices(state, side) {
  const pool = BOSS_RELIC_IDS.filter((id) => RELIC_LIBRARY[id] && !side.relics.includes(id));
  const choices = [];
  while (choices.length < 3 && pool.length > 0) {
    const index = Math.floor(state.rng() * pool.length);
    choices.push(pool.splice(index, 1)[0]);
  }
  return choices;
}

// Up to three unowned loop mutators for the post-boss draft (round 39).
export function pickMutatorChoices(state, side) {
  const pool = MUTATOR_IDS.filter((id) => RELIC_LIBRARY[id] && !side.relics.includes(id));
  const choices = [];
  while (choices.length < 3 && pool.length > 0) {
    const index = Math.floor(state.rng() * pool.length);
    choices.push(pool.splice(index, 1)[0]);
  }
  return choices;
}

export function applyRelic(side, relicId) {
  if (!RELIC_LIBRARY[relicId] || side.relics.includes(relicId)) return null;
  side.relics.push(relicId);
  return RELIC_LIBRARY[relicId];
}

export function beginTurn(state, side) {
  const events = [];
  if (side.burn > 0) {
    const foe = opponentOf(state, side);
    // Wyrmrest (round 58): burning ticks +1 harder at this seat.
    // Burn Tithe (round 87): your own Burning ticks +1 harder.
    const burnDamage = side.burn + (hasRelic(foe, 'ashVial') ? 1 : 0) + (state.location && state.location.kind === 'wyrmrest' ? 1 : 0) + (side === state.player && hasRelic(side, 'burnTithe') ? 1 : 0);
    side.hp -= burnDamage;
    side.burn = Math.max(0, side.burn - 1);
    events.push({
      type: 'burn-tick',
      sourceKind: 'burn',
      amount: burnDamage,
      targetHp: Math.max(0, side.hp),
    });
    checkDuelEnd(state, foe, side);
  }
  side.shield = 0;
  side.thorns = 0;
  // Rival personas hold their trait through the round reset: the Thorn
  // Knight re-grows a thorn, the Tide Oracle re-wards herself.
  // Bramble phase (round 79): below half HP his briar thickens —
  // thorns 2 at turn start instead of 1 (bite reads live, exact).
  if (side === state.rival && state.rivalTrait === 'thorns') {
    side.thorns = (side.maxHp > 0 && side.hp * 2 <= side.maxHp) ? 2 : 1;
  }
  // Odile phase (round 81): below half HP her ward re-forms
  // +3 instead of +2 (future shield — no badge reads it).
  if (side === state.rival && state.rivalTrait === 'warded') {
    side.shield += (side.maxHp > 0 && side.hp * 2 <= side.maxHp) ? 3 : 2;
  }
  // Ivo phase (round 85): below half HP his gears grind out
  // +2 shield at turn start (future shield — preview-safe).
  if (side === state.rival && state.rivalTrait === 'greedy' && side.maxHp > 0 && side.hp * 2 <= side.maxHp) {
    side.shield += 2;
    events.push({ type: 'greedy-ward', sourceKind: 'greedy', amount: 2 });
  }
  // Ossa's Mantle (round 67): +4 shield re-forms at her turn start
  // (after the reset above) — preview-safe (no badge reads her
  // future shield), intent-warned, event for sound/log.
  if (side === state.rival && state.rivalTrait === 'mantle') {
    side.shield += 4;
    events.push({ type: 'mantle', sourceKind: 'mantle', amount: 4 });
  }
  // Sef's Drainward (round 77): up to 3 of your standing shield
  // drains across to her at her turn start — preview-safe like
  // Hush (no badge reads future shield), intent-warned.
  if (side === state.rival && state.rivalTrait === 'drainward') {
    const foe = opponentOf(state, side);
    const drained = Math.min(3, foe.shield);
    if (drained > 0) {
      foe.shield -= drained;
      side.shield += drained;
      events.push({ type: 'drainward', sourceKind: 'drainward', amount: drained });
    }
  }
  // Sable phase (round 82): below half HP her smolder lays
  // +2 Burning instead of +1 (read live at your turn start).
  if (side === state.rival && state.rivalTrait === 'smolder') {
    const smolderAmount = (side.maxHp > 0 && side.hp * 2 <= side.maxHp) ? 2 : 1;
    opponentOf(state, side).burn += smolderAmount;
    events.push({ type: 'smolder', sourceKind: 'smolder', amount: smolderAmount });
  }
  // Kettil's Ashen Bell (round 51): each toll discards one of the
  // player's hand cards at random (through the duel rng).
  // Kettil phase (round 83): below half HP the bell tolls twice.
  if (side === state.rival && state.rivalTrait === 'bell' && state.rng) {
    const tolls = (side.maxHp > 0 && side.hp * 2 <= side.maxHp) ? 2 : 1;
    for (let toll = 0; toll < tolls && state.player.hand.length > 0; toll++) {
      const lostIndex = Math.floor(state.rng() * state.player.hand.length);
      const [lost] = state.player.hand.splice(lostIndex, 1);
      state.player.discard.push(lost);
      events.push({ type: 'bell', sourceKind: 'bell', amount: 1, cardName: lost.name });
    }
  }
  // Ysolt's Hush (round 53): her turn starts by silencing your standing
  // guard — shield built on your turn does not soak her turn. Central
  // and preview-safe (no badge reads future shield), intent-warned.
  // Ysolt phase (round 87): below half HP the hush also bites
  // 2 HP after the shield falls (intent warns; event.bonus).
  if (side === state.rival && state.rivalTrait === 'hush') {
    const foe = opponentOf(state, side);
    if (foe.shield > 0) {
      const lost = foe.shield;
      foe.shield = 0;
      const hushBonus = (side.maxHp > 0 && side.hp * 2 <= side.maxHp) ? 2 : 0;
      if (hushBonus > 0) {
        foe.hp -= hushBonus;
        checkDuelEnd(state, side, foe);
      }
      events.push({ type: 'hush', sourceKind: 'hush', amount: lost, bonus: hushBonus });
    }
  }
  // Maren's Tithe (round 60): 2 HP straight from the player at her
  // turn start (bypasses shield, like the bell bypasses the hand).
  // Preview-safe: no card badge reads future HP loss; intent warns.
  // Maren phase (round 87): below half HP the tithe collects 3.
  if (side === state.rival && state.rivalTrait === 'tithe') {
    const foe = opponentOf(state, side);
    const titheAmount = (side.maxHp > 0 && side.hp * 2 <= side.maxHp) ? 3 : 2;
    foe.hp -= titheAmount;
    events.push({ type: 'tithe', sourceKind: 'tithe', amount: titheAmount });
    checkDuelEnd(state, side, foe);
  }
  // Rhea's Echo (round 63): half the damage the player dealt on
  // their last turn comes back raw through shield at her turn start.
  // Rhea phase (round 86): below half HP the echo bites +1 harder.
  if (side === state.rival && state.rivalTrait === 'echo') {
    const foe = opponentOf(state, side);
    const echoAmount = Math.floor((foe.lastTurnDamage || 0) / 2) + ((side.maxHp > 0 && side.hp * 2 <= side.maxHp) ? 1 : 0);
    if (echoAmount > 0) {
      applyRawDamage(state, side, foe, echoAmount, events, 'rhea', 'boss-echo');
      checkDuelEnd(state, side, foe);
    }
  }
  side.ctx = { played: [], kindled: false, veil: false, attuned: false };
  side.powerUsed = false;
  side.energy = energyForRound(state.round);
  // Kael phase (round 83): below half HP the surge doubles.
  if (side === state.rival && state.rivalTrait === 'surge') {
    const surgeAmount = (side.maxHp > 0 && side.hp * 2 <= side.maxHp) ? 2 : 1;
    side.energy += surgeAmount;
    events.push({ type: 'surge', sourceKind: 'surge', amount: surgeAmount });
  }
  const feasting = side === state.rival && state.rivalTrait === 'feast';
  // Mira phase (round 84): below half HP the feast doubles —
  // +2 energy and +2 cards (draw step below reads feastAmount).
  const feastAmount = (side.maxHp > 0 && side.hp * 2 <= side.maxHp) ? 2 : 1;
  if (feasting) side.energy += feastAmount;
  // Loop mutators (round 39) are player-run traits from the relic list.
  if (side === state.player && hasRelic(side, 'emberDebt')) {
    side.burn += 1;
    side.energy += 1;
    events.push({ type: 'ember-debt', sourceKind: 'emberDebt', amount: 1 });
  }
  if (side === state.player && hasRelic(side, 'ironTithe')) {
    side.energy += 1;
    events.push({ type: 'iron-tithe', sourceKind: 'ironTithe', amount: 1 });
  }
  if (side === state.player && hasRelic(side, 'paleTithe')) {
    side.energy += 1;
    events.push({ type: 'pale-tithe', sourceKind: 'paleTithe', amount: 1 });
  }
  // Thorn Tithe (round 67): +1 energy like its kin; the drawback
  // lives in the thorn-bite calc (dealDamage), preview-safe because
  // bites are unbadged secondaries.
  if (side === state.player && hasRelic(side, 'thornTithe')) {
    side.energy += 1;
    events.push({ type: 'thorn-tithe', sourceKind: 'thornTithe', amount: 1 });
  }
  // Mend Tithe (round 69): +1 energy; the −1 lives in healSide and
  // the frozen NEXT heals (preview order documented there).
  if (side === state.player && hasRelic(side, 'mendTithe')) {
    side.energy += 1;
    events.push({ type: 'mend-tithe', sourceKind: 'mendTithe', amount: 1 });
  }
  // Iron Discard (round 71): +1 energy; the thinner opening draw
  // is applied in the draw step below.
  if (side === state.player && hasRelic(side, 'ironDiscard')) {
    side.energy += 1;
    events.push({ type: 'iron-discard', sourceKind: 'ironDiscard', amount: 1 });
  }
  // Dim Tithe (round 74): +1 energy; the hit cut lives in dealDamage.
  if (side === state.player && hasRelic(side, 'dimTithe')) {
    side.energy += 1;
    events.push({ type: 'dim-tithe', sourceKind: 'dimTithe', amount: 1 });
  }
  // Briar Tithe (round 79): +1 energy; the growth cut lives at
  // every thorn-growth site and in thornGainBonus.
  if (side === state.player && hasRelic(side, 'briarTithe')) {
    side.energy += 1;
    events.push({ type: 'briar-tithe', sourceKind: 'briarTithe', amount: 1 });
  }
  // Slow Tithe (round 83): +1 energy; the opener tax lives in
  // effectiveCost.
  if (side === state.player && hasRelic(side, 'slowTithe')) {
    side.energy += 1;
    events.push({ type: 'slow-tithe', sourceKind: 'slowTithe', amount: 1 });
  }
  // Burn Tithe (round 87): +1 energy; the hotter tick lives in
  // the burn-tick step above.
  if (side === state.player && hasRelic(side, 'burnTithe')) {
    side.energy += 1;
    events.push({ type: 'burn-tithe', sourceKind: 'burnTithe', amount: 1 });
  }
  // Sun Tithe (round 47): +1 energy, but banked Sun Charge fades 1.
  if (side === state.player && hasRelic(side, 'sunTithe')) {
    side.energy += 1;
    if (side.charge > 0) side.charge -= 1;
    events.push({ type: 'sun-tithe', sourceKind: 'sunTithe', amount: 1 });
  }
  // Fenna's Frostbite (round 56): the player's turn starts 1 energy
  // colder (floor 1). Applied before delayed gifts resolve, so a
  // Banked Spark can earn the lost energy back the same turn.
  if (side === state.player && state.rivalTrait === 'frostbite') {
    const before = side.energy;
    side.energy = Math.max(1, side.energy - 1);
    events.push({ type: 'frostbite', sourceKind: 'frostbite', amount: before - side.energy });
  }
  if (side === state.rival && state.rivalTrait === 'enrage' && side.maxHp > 0 && side.hp * 2 <= side.maxHp) {
    side.energy += 1;
    events.push({ type: 'enrage', sourceKind: 'enrage', amount: 1 });
  }
  if (side === state.rival && state.rivalTrait === 'mirror'
    && side.lastPlayedElement && side.lastPlayedElement === opponentOf(state, side).lastPlayedElement) {
    side.energy += 1;
    // Mirren phase (round 86): below half HP the mirror ward
    // re-forms at +4 shield instead of +2.
    side.shield += (side.maxHp > 0 && side.hp * 2 <= side.maxHp) ? 4 : 2;
    events.push({ type: 'mirror', sourceKind: 'mirror', amount: 1, element: side.lastPlayedElement });
  }
  if (!state.over) {
    // Retain (round 68): the first retainNext hand cards (draw
    // order) survive the discard step; the fresh draw lands behind
    // them. Consumed on use — a second Rootanchor re-arms it.
    const keepCount = Math.min(Number.isFinite(side.retainNext) ? Math.max(0, Math.floor(side.retainNext)) : 0, side.hand.length);
    const keptCards = keepCount > 0 ? side.hand.slice(0, keepCount) : [];
    const keptCountFinal = keptCards.length;
    side.retainNext = 0;
    side.discard.push(...side.hand.slice(keepCount));
    side.hand = keptCards;
    // Deep Well (round 67): +1 opening draw - badges stay exact
    // because every preview reads the live hand (Highwater incl.).
    // Drowned Bell (round 69): the seat itself deepens the draw.
    // Iron Discard (round 71): the mutator thins the opening draw.
    drawCards(side, Math.max(1, 4 + (hasRelic(side, 'deepWell') ? 1 : 0) + (atLocationOf(state, 'drowned-bell') ? 1 : 0) + (atLocationOf(state, 'canopy-deep') ? 1 : 0) + (atLocationOf(state, 'ember-deep') ? 1 : 0) - (side === state.player && hasRelic(side, 'ironDiscard') ? 1 : 0)));
    if (keptCountFinal > 0) {
      events.push({ type: 'retained', sourceKind: 'rootanchor', amount: keptCountFinal });
    }
    if (side.charge >= 3 && !side.hand.some((held) => held.kind === 'sunfallSigil')) {
      side.hand.push(makeCard('sunfallSigil'));
      events.push({ type: 'sunfall-ready', sourceKind: 'turn-start' });
    }
    if (feasting) {
      drawCards(side, feastAmount);
      events.push({ type: 'feast', sourceKind: 'feast', amount: feastAmount });
    }
  }
  // Delayed gifts (rounds 46-50): scheduled last turn, resolved
  // after upkeep (burn tick, shield fade, hand discard, turn
  // draw) at their play-time frozen amounts — delayed draws are
  // kept, delayed shield stands. If upkeep ended the duel, the
  // !state.over guard in the block leaves gifts unresolved.
  // If the burn tick ended the duel, nothing resolves.
  if (!state.over && Array.isArray(side.pendingNext) && side.pendingNext.length > 0) {
    const pending = side.pendingNext;
    side.pendingNext = [];
    for (const entry of pending) {
      if (entry.kind === 'heal') {
        const healed = Math.min(entry.amount, side.maxHp - side.hp);
        side.hp += healed;
        if (healed > 0) side.stats.healsUsed += 1;
        events.push({ type: 'delayed-heal', sourceKind: entry.sourceKind, amount: healed, targetHp: side.hp });
      } else if (entry.kind === 'shield') {
        side.shield += entry.amount;
        events.push({ type: 'delayed-shield', sourceKind: entry.sourceKind, amount: entry.amount, shieldTotal: side.shield });
      } else if (entry.kind === 'draw') {
        const drawn = drawCards(side, entry.amount);
        events.push({ type: 'delayed-draw', sourceKind: entry.sourceKind, amount: drawn.length });
      } else if (entry.kind === 'energy') {
        // Banked Spark (round 53): on top of the refilled turn energy.
        side.energy += entry.amount;
        events.push({ type: 'delayed-energy', sourceKind: entry.sourceKind, amount: entry.amount });
      } else if (entry.kind === 'weak') {
        // Slow Chill (round 55): the foe's next hit weakens (cap 2,
        // same ceiling as Dulling Mist stacks).
        const foe = opponentOf(state, side);
        foe.weak = Math.min(2, (foe.weak || 0) + entry.amount);
        events.push({ type: 'delayed-weak', sourceKind: entry.sourceKind, amount: entry.amount, weakTotal: foe.weak });
      } else if (entry.kind === 'thorns') {
        // Slow Thorns (round 55): frozen gain (Crown/location bonus
        // included at play), capped like every thorn gain.
        side.thorns = Math.min(4, side.thorns + entry.amount);
        events.push({ type: 'delayed-thorns', sourceKind: entry.sourceKind, amount: entry.amount, thornsTotal: side.thorns });
      } else if (entry.kind === 'burn') {
        // Slow Burn (round 57): the foe catches fire at turn start;
        // the tick itself resolves on the foe's own beginTurn.
        const foe = opponentOf(state, side);
        foe.burn += entry.amount;
        events.push({ type: 'delayed-burn', sourceKind: entry.sourceKind, amount: entry.amount, burnTotal: foe.burn });
      } else if (entry.kind === 'damage') {
        // Slow Ember (rounds 48/49): frozen hit lands through shield
        // at turn start like upkeep — no Thorns bite (documented).
        const foe = opponentOf(state, side);
        applyRawDamage(state, side, foe, entry.amount, events, entry.sourceKind, 'delayed-damage');
        checkDuelEnd(state, side, foe);
      }
    }
  }
  return events;
}

export function endTurn(side) {
  if (side.ctx.played.length > 0) {
    side.stats.bestTurnCards = Math.max(side.stats.bestTurnCards, side.ctx.played.length);
  }
  // Round 63: bank this turn's dealt damage for Rhea's echo (and
  // any future last-turn reads) before the played row resets.
  side.lastTurnDamage = side.ctx.played.reduce((sum, played) => sum + (played.damageDealt || 0), 0);
  side.ctx = { played: [], kindled: false, veil: false, attuned: false };
  side.wasHitByFoe = false;
  // The unplayed hand stays on the table: it is discarded at the start
  // of this side's next turn (beginTurn), so the rival's remaining hand
  // and intent stay readable through the opponent's turn.
}

export function addLog(state, text, tone) {
  state.log.push({ text, tone: tone || 'plain' });
  if (state.log.length > 40) state.log.splice(0, state.log.length - 40);
}
