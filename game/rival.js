// Vesper, the rival duelist: she reads the table the way the player does.
// previewIntent tells the player what she is leaning toward (shown as a
// banner, so her choices can be read and countered), and
// pickNextRivalCard chooses one card at a time with the live chain,
// kindling and counter state, so her turns build combos instead of
// playing cards in deck order.

import { canPlayCard, elementChainCount, energyForRound, previewCardImpact } from './engine.js';

function strikeBreakdown(hand, energy, charge) {
  let power = 0;
  let spent = 0;
  const playedElements = [];
  const ordered = [...hand].sort((a, b) => a.cost - b.cost);
  for (const card of ordered) {
    const cost = card.element === 'flame' && playedElements.includes('kindling') ? 0 : card.cost;
    if (spent + cost > energy) continue;
    if (card.kind === 'emberSnap') {
      power += 3 + (playedElements.includes('flame') ? 2 : 0);
      spent += cost;
    } else if (card.kind === 'burstbloom') {
      power += 5 + 2 * playedElements.length;
      spent += cost;
    } else if (card.kind === 'cinderWaltz') {
      power += playedElements.length >= 2 ? 6 : 2;
      spent += cost;
    } else if (card.kind === 'counterwave') {
      power += 2;
      spent += cost;
    } else if (card.kind === 'sunfallSigil' && charge >= 3) {
      power += 9;
      spent += cost;
    }
    playedElements.push(card.kind === 'kindling' ? 'flame' : card.element);
    if (card.kind === 'kindling') spent += cost;
  }
  return { power, spent };
}

export function roughStrikePower(hand, energy, charge) {
  return strikeBreakdown(hand, energy, charge || 0).power;
}

export function rivalLethalPower(state) {
  const rival = state.rival;
  const energy = energyForRound(state.round);
  const breakdown = strikeBreakdown(rival.hand, energy, rival.charge);
  const spark = energy - breakdown.spent >= 2 ? 3 : 0;
  return breakdown.power + spark;
}

export function previewIntent(state) {
  const rival = state.rival;
  const player = state.player;
  const rivalKinds = rival.hand.map((card) => card.kind);
  // Her hand is read with next turn's refreshed energy: during the
  // player's turn her spent energy says nothing about her coming turn.
  const rivalStrike = rivalLethalPower(state);
  const playerStrike = roughStrikePower(player.hand, player.energy, player.charge);

  if (rivalStrike >= player.hp + player.shield && rivalStrike > 0) {
    return {
      kind: 'lethal',
      text: 'Vesper can finish you this turn — guard or counter now!',
    };
  }
  if (rival.hp <= 12 && (rivalKinds.includes('tideMend') || rivalKinds.includes('secondWind'))) {
    return {
      kind: 'mend',
      text: 'Vesper is hurt and eyeing a mend. Press her!',
    };
  }
  if (rival.wasHitByFoe && rivalKinds.includes('counterwave')) {
    return {
      kind: 'counter',
      text: 'Your hit stung her — Counterwave is ready to bite back.',
    };
  }
  if (playerStrike >= rival.hp + rival.shield - 3 && (rivalKinds.includes('stoneGuard') || rivalKinds.includes('counterwave'))) {
    return {
      kind: 'guard',
      text: 'You hit hard — Vesper braces behind Stone.',
    };
  }
  if (rivalKinds.includes('kindling') && rivalKinds.includes('emberSnap')) {
    return {
      kind: 'gather',
      text: 'Vesper is kindling a Flame chain. It will hurt.',
    };
  }
  if (rival.burn >= 3) {
    return {
      kind: 'burning',
      text: 'Vesper is burning — a Tide Mend would save her.',
    };
  }
  if (rivalStrike > 0) {
    return {
      kind: 'strike',
      text: 'Vesper weighs a strike for about ' + rivalStrike + '.',
    };
  }
  return { kind: 'waiting', text: 'Vesper watches and waits.' };
}

function scoreRivalCard(state, card) {
  const rival = state.rival;
  const player = state.player;
  const kinds = rival.hand.map((held) => held.kind);
  const chain = elementChainCount(rival, card.element);
  const bias = state.rivalAggression || 0;
  // Damage cards are scored by the exact previewed number (chain, kindle,
  // advantage and location already inside it), so Vesper sequences the
  // same way a player reading the badges would.
  const preview = previewCardImpact(state, rival, card);
  const previewAmount = preview ? preview.amount : 0;
  // Sequencing: a setup already in hand (Kindling before its Flame payoff,
  // cheap plays before Burstbloom) goes first, so the payoff scores its
  // full preview when its turn comes — unless it finishes the duel now.
  let sequencingPenalty = 0;
  const lethalNow = rivalLethalPower(state) >= player.hp + player.shield;
  if (!lethalNow && !rival.ctx.kindled && kinds.includes('kindling') && card.element === 'flame' && card.kind !== 'kindling') {
    sequencingPenalty += 12;
  }
  if (
    !lethalNow &&
    card.kind === 'burstbloom' &&
    rival.ctx.played.length < 2 &&
    rival.hand.some((held) => held.uid !== card.uid && held.cost <= 1 && canPlayCard(state, rival, held))
  ) {
    sequencingPenalty += 8;
  }
  switch (card.kind) {
    case 'kindling':
      return kinds.includes('emberSnap') || kinds.includes('cinderWaltz') ? 34 : 8;
    case 'emberSnap':
      return 16 + previewAmount * 3 + bias - sequencingPenalty;
    case 'burstbloom':
      return 10 + previewAmount * 3 + bias - sequencingPenalty;
    case 'cinderWaltz':
      return 12 + previewAmount * 4 + bias - sequencingPenalty;
    case 'thornwick':
      return roughStrikePower(player.hand, player.energy) >= 8 ? 26 : 10;
    case 'syphon':
      return player.shield >= 2 ? 24 : 8;
    case 'counterwave':
      return rival.wasHitByFoe ? 33 : 7;
    case 'groveBloom':
      return rival.hand.length <= 2 ? 20 : 9;
    case 'stoneGuard': {
      const threat = roughStrikePower(player.hand, player.energy);
      return threat >= rival.hp + rival.shield - 4 ? 32 : 10;
    }
    case 'tideMend':
      if (rival.burn > 0) return 30;
      return rival.hp <= 18 ? 22 - bias : 6 - bias;
    case 'secondWind':
      return rival.hp <= 16 ? 28 - bias : 7 - bias;
    case 'ashenPact':
      return rival.hp > 14 && rival.hand.some((held) => held.cost >= 2) ? 26 : 8;
    case 'wardbreaker':
      return player.shield >= 4 ? 30 : 8;
    case 'rekindle':
      return rival.ctx.played.length >= 1 ? 17 : 5;
    case 'sunfallSigil':
      return 30 + previewAmount * 2 - sequencingPenalty;
    default:
      return 5;
  }
}

export function pickNextRivalCard(state) {
  const rival = state.rival;
  let bestCard = null;
  let bestScore = -1;
  for (const card of rival.hand) {
    if (!canPlayCard(state, rival, card)) continue;
    const score = scoreRivalCard(state, card);
    if (score > bestScore) {
      bestScore = score;
      bestCard = card;
    }
  }
  return bestCard;
}

export function rivalTaunt(state) {
  const rival = state.rival;
  if (rival.hp <= 8) return 'Vesper: "Finally, a spark worth fearing."';
  if (rival.burn >= 3) return 'Vesper: "You burn bright — and briefly."';
  if (rival.hp >= rival.maxHp) return 'Vesper: "Another challenger to kindle."';
  const lines = [
    'Vesper: "Pretty sparks. They will gutter soon."',
    'Vesper: "The table remembers every coward."',
    'Vesper: "Shall I show you the deep ash?"',
    'Vesper: "Your hand trembles, challenger."',
  ];
  return lines[state.round % lines.length];
}
