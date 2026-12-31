// Vesper, the rival duelist: she reads the table the way the player does.
// previewIntent tells the player what she is leaning toward (shown as a
// banner, so her choices can be read and countered), and
// pickNextRivalCard chooses one card at a time with the live chain,
// kindling and counter state, so her turns build combos instead of
// playing cards in deck order.

import { canPlayCard, effectiveCost, elementChainCount, energyForRound, opponentOf, previewCardImpact } from '../engine/engine.js';

// The three duelists of the roster: same table, three different clocks.
// Bramble the Thorn Knight re-grows a thorn each turn; Odile the Tide
// Oracle re-wards herself. Vesper is the balanced first duel.
export const RIVAL_PERSONAS = [
  {
    id: 'vesper',
    name: 'Vesper',
    title: 'the Ember Witch',
    hp: 30,
    aggression: 0,
    trait: 'emberwitch',
    blurb: 'Flame hits +1 · kindles chains',
    lines: [
      'Vesper: "Pretty sparks. They will gutter soon."',
      'Vesper: "The table remembers every coward."',
      'Vesper: "Shall I show you the deep ash?"',
      'Vesper: "Your hand trembles, challenger."',
    ],
  },
  {
    id: 'bramble',
    name: 'Bramble',
    title: 'the Thorn Knight',
    hp: 36,
    aggression: -3,
    trait: 'thorns',
    blurb: '36 HP · a thorn every turn',
    lines: [
      'Bramble: "Strike me, and the briar answers."',
      'Bramble: "My guard is older than your defiance."',
      'Bramble: "Every rose I keep is drawn in blood."',
      'Bramble: "You swing at thorns. I wait."',
    ],
  },
  {
    id: 'odile',
    name: 'Odile',
    title: 'the Tide Oracle',
    hp: 24,
    aggression: 4,
    trait: 'warded',
    blurb: '24 HP · warded every turn',
    lines: [
      'Odile: "I have already seen your next three turns."',
      'Odile: "The tide keeps what it catches."',
      'Odile: "Your opening spark was in my dream."',
      'Odile: "Count the waves. Then count again."',
    ],
  },
  {
    id: 'sable',
    name: 'Sable',
    title: 'the Ashen Monk',
    hp: 30,
    aggression: 1,
    trait: 'smolder',
    blurb: '30 HP · you burn +1 each turn',
    lines: [
      'Sable: "Sit. Burn a while. Breathe it in."',
      'Sable: "Ash on ash — that is the whole lesson."',
      'Sable: "Your glow only feeds the smolder."',
      'Sable: "Stillness, then the catching spark."',
    ],
  },
  {
    id: 'ivo',
    name: 'Ivo',
    title: 'the Gear King',
    hp: 28,
    aggression: 6,
    trait: 'greedy',
    blurb: '28 HP · starts with a relic',
    lines: [
      'Ivo: "Every duel winds my clock tighter."',
      'Ivo: "I collect relics. And turns. And throats."',
      'Ivo: "Tick. Tock. Your shield is due."',
      'Ivo: "A king never enters empty-handed."',
    ],
  },
  {
    id: 'kael',
    name: 'Kael',
    title: 'the Storm Herald',
    hp: 26,
    aggression: 7,
    trait: 'surge',
    blurb: '26 HP · +1 energy every turn',
    lines: [
      'Kael: "Hear that hum? That is my heraldry."',
      'Kael: "Storms do not wait for permission."',
      'Kael: "Count my turns if you like. I will not."',
      'Kael: "One more spark than you brought."',
    ],
  },
  {
    id: 'mira',
    name: 'Mira',
    title: 'the Hollow Saint',
    hp: 34,
    aggression: 3,
    trait: 'feast',
    blurb: '34 HP · +1 energy & card each turn',
    lines: [
      'Mira: "Bring me your brightest turns. I am hungry."',
      'Mira: "A full hand, a full table — mercy is portioned thin."',
      'Mira: "Saints feast. Chalices break. Begin again."',
      'Mira: "Every spark you spend feeds the hollow."',
    ],
  },
  {
    id: 'fenna',
    name: 'Fenna',
    title: 'the Frost Warden',
    hp: 28,
    aggression: 3,
    trait: 'frostbite',
    blurb: '28 HP · your turns start -1 energy',
    lines: [
      'Fenna: "Cold hands play slow cards. Begin again."',
      'Fenna: "I froze the seventh gate. The eighth is mine."',
      'Fenna: "Feel that? One spark less than you brought."',
      'Fenna: "Winter keeps what little warmth you spare."',
    ],
  },
];

// Fused cards (round 32) never enter a rival hand in v1: they exist only
// as player shop-fusion results, and rival decks stay the base 52. So
// strikeBreakdown / scoreRivalCard deliberately have no fused branches —
// if rivals ever fuse, their previews must be mirrored here in full.

// Loop bosses (round 33): three rotating Gauntlet end-bosses, one per
// loop in turn (loop 1 Maela, loop 2 Mirren, loop 3 Varro, then again).
// They are NOT title personas — no selection, no Sparks — and exist only
// at the closing fall of each gauntlet loop (stageRivalBonus isBoss).
//   Maela (enrage): below half HP she gains +1 energy every turn.
//   Mirren (mirror): when her last played element matches yours, her
//     turn starts with +1 energy and +2 shield.
//   Varro (crowned): starts with 2 relics, and your first card played
//     each turn costs +1 (the Crown tax, in effectiveCost).
export const LOOP_BOSSES = [
  {
    id: 'maela',
    name: 'Maela',
    title: 'the Cinder Tyrant',
    hp: 38,
    aggression: 3,
    trait: 'enrage',
    blurb: '38 HP · enrages below half HP (+1 energy)',
    lines: [
      'Maela: "Halfway down, and just warming up."',
      'Maela: "Wound me and watch the cinders rise."',
      'Maela: "Tyrants do not bend. We ignite."',
      'Maela: "Feed me your best sparks. I am famished."',
    ],
  },
  {
    id: 'mirren',
    name: 'Mirren',
    title: 'the Mirror Duelist',
    hp: 34,
    aggression: 5,
    trait: 'mirror',
    blurb: '34 HP · mirrors your element (+1 energy, +2 shield)',
    lines: [
      'Mirren: "Your last card was mine before you played it."',
      'Mirren: "I do not answer moves. I finish them — mirrored."',
      'Mirren: "Same element, same ending. Watch."',
      'Mirren: "Every habit you show, I wear better."',
    ],
  },
  {
    id: 'varro',
    name: 'Varro',
    title: 'the Crowned Usurper',
    hp: 36,
    aggression: 4,
    trait: 'crowned',
    blurb: '36 HP · 2 relics · your first card costs +1',
    lines: [
      'Varro: "The crown taxes every opening. Pay it."',
      'Varro: "Two relics, one crown, zero mercy."',
      'Varro: "First card costs extra. House rules — my house."',
      'Varro: "Usurpers keep what they take. Including turns."',
    ],
  },
  {
    id: 'kettil',
    name: 'Kettil',
    title: 'the Ashen Bell',
    hp: 36,
    aggression: 4,
    trait: 'bell',
    blurb: '36 HP · bell tolls each turn: you discard a card',
    lines: [
      'Kettil: "Hear the bell. Something of yours falls."',
      'Kettil: "I only ring it once per turn. Twice is greed."',
      'Kettil: "Ashes, ashes. The bell keeps what it takes."',
      'Kettil: "Ring — and watch your hand grow lighter."',
    ],
  },
  {
    id: 'ysolt',
    name: 'Ysolt',
    title: 'the Silent Cantor',
    hp: 34,
    aggression: 4,
    trait: 'hush',
    blurb: '34 HP · hush: your shield falls each turn',
    lines: [
      'Ysolt: "Hush. Your guard sings too loud."',
      'Ysolt: "I collect silences. Yours, next."',
      'Ysolt: "No shield survives its own echo."',
      'Ysolt: "Sing your defense once more. Briefly."',
    ],
  },
  {
    id: 'maren',
    name: 'Maren',
    title: 'the Tithe Collector',
    hp: 32,
    aggression: 4,
    trait: 'tithe',
    blurb: '32 HP · tithe: you lose 2 HP each turn',
    lines: [
      'Maren: "Two hearts per toll. House rate."',
      'Maren: "I collect small debts. Yours is due."',
      'Maren: "Shield? Coin? Both spend the same."',
      'Maren: "Every turn pays its little tax."',
    ],
  },
  {
    id: 'rhea',
    name: 'Rhea',
    title: 'the Echo Duelist',
    hp: 34,
    aggression: 4,
    trait: 'echo',
    blurb: '34 HP · echo: half your last turn damage, returned',
    lines: [
      'Rhea: "Your last turn was lovely. Listen again, halved."',
      'Rhea: "I only repeat what hurts you most."',
      'Rhea: "Sing softer this turn, or hear it twice."',
      'Rhea: "Echoes keep great time. Yours, especially."',
    ],
  },
  // Eighth loop boss (round 67): the defensive wall of the rotation —
  // her mantle re-forms at every turn start (+4 shield), so burst
  // windows and shield answers matter more than steady chip damage.
  {
    id: 'ossa',
    name: 'Ossa',
    title: 'the Iron Mantle',
    hp: 40,
    aggression: 2,
    trait: 'mantle',
    blurb: '40 HP · mantle: +4 shield every turn',
    lines: [
      'Ossa: "Mountains do not dodge. They endure."',
      'Ossa: "My mantle rises again. Yours is showing."',
      'Ossa: "Chip away, little storm. The iron keeps count."',
      'Ossa: "Every turn I am heavier than your last mistake."',
    ],
  },
  // Ninth loop boss (round 77): the undertow keeper — at her turn
  // start up to 3 of your standing shield drains across to her.
  // Preview-safe like Hush (no badge reads future shield), intent
  // warns with the live drain amount.
  {
    id: 'sef',
    name: 'Sef',
    title: 'the Undertow Keeper',
    hp: 36,
    aggression: 3,
    trait: 'drainward',
    blurb: '36 HP · drainward: your shield feeds her (3/turn)',
    lines: [
      'Sef: "Everything you raise, the tide takes its share."',
      'Sef: "Your shield looks warmer over here."',
      'Sef: "I keep what the undertow brings me."',
      'Sef: "Brace all you like. I collect in threes."',
    ],
  },
];

// The boss closing a Gauntlet loop, or null on non-boss stages. Loop
// numbers count from 1 (stage 13 = loop 1 at roster length 7).
export function loopBossForStage(stage, rosterLength) {
  const len = Math.max(1, rosterLength || RIVAL_PERSONAS.length);
  if (!Number.isInteger(stage) || stage < len || stage % len !== len - 1) return null;
  const loop = Math.floor(stage / len);
  return LOOP_BOSSES[(loop - 1) % LOOP_BOSSES.length];
}

function strikeBreakdown(hand, energy, charge, foeBurn) {
  let power = 0;
  let spent = 0;
  const playedElements = [];
  let veiled = false;
  const ordered = [...hand].sort((a, b) => a.cost - b.cost);
  for (const card of ordered) {
    const cost = card.element === 'flame' && playedElements.includes('kindling') ? 0 : card.cost;
    if (spent + cost > energy) continue;
    if (card.kind === 'emberSnap') {
      power += 3 + (playedElements.includes('flame') ? 2 : 0) + (veiled ? 2 : 0);
      if (veiled) veiled = false;
      spent += cost;
    } else if (card.kind === 'phoenixSigil') {
      power += 6 + (playedElements.includes('flame') ? 2 : 0) + (veiled ? 2 : 0);
      if (veiled) veiled = false;
      spent += cost;
    } else if (card.kind === 'burstbloom') {
      power += 5 + 2 * playedElements.length;
      spent += cost;
    } else if (card.kind === 'cinderWaltz') {
      power += (playedElements.length >= 2 ? 6 : 2) + (veiled ? 2 : 0);
      if (veiled) veiled = false;
      spent += cost;
    } else if (card.kind === 'ashenArchive') {
      // No discard-pile read in the breakdown; assume a mid-duel pile.
      power += 6 + (veiled ? 2 : 0);
      if (veiled) veiled = false;
      spent += cost;
    } else if (card.kind === 'galeStep') {
      energy += 1;
      spent += cost;
    } else if (card.kind === 'cinderVeil') {
      veiled = true;
      spent += cost;
    } else if (card.kind === 'witherBloom') {
      power += 3 + Math.min(4, foeBurn || 0);
      spent += cost;
    } else if (card.kind === 'thornbloom') {
      // No own-thorns read in the breakdown; a Grove play already
      // processed is the rough proxy for a thorn setup.
      power += 3 + (playedElements.includes('grove') ? 2 : 0);
      spent += cost;
    } else if (card.kind === 'heartthorn') {
      power += 2 + (playedElements.includes('grove') ? 4 : 0);
      spent += cost;
    } else if (card.kind === 'glassDagger') {
      power += playedElements.length === 0 ? 5 : 2;
      spent += cost;
    } else if (card.kind === 'galeBloom') {
      power += 3 + (playedElements.includes('stone') ? 3 : 0);
      spent += cost;
    } else if (card.kind === 'frostSnare') {
      power += (foeBurn || 0) > 0 ? 2 : 0;
      spent += cost;
    } else if (card.kind === 'runeWard') {
      // Breakdown has no foe-shield read; count the strike half only
      // when it is likely live against a guarded player.
      power += 2;
      spent += cost;
    } else if (card.kind === 'highwater') {
      power += Math.min(8, hand.length);
      spent += cost;
    } else if (card.kind === 'emberTide') {
      power += 2 + ((foeBurn || 0) > 0 ? 2 : 0);
      spent += cost;
    } else if (card.kind === 'counterwave') {
      power += 2;
      spent += cost;
    } else if (card.kind === 'sunfallSigil' && charge >= 3) {
      power += 9 + (veiled ? 2 : 0);
      if (veiled) veiled = false;
      spent += cost;
    } else if (card.kind === 'emberTithe') {
      power += 3 + (playedElements.includes('flame') ? 2 : 0) + (veiled ? 2 : 0);
      if (veiled) veiled = false;
      spent += cost;
    } else if (card.kind === 'rainbowPrism') {
      power += 2 + 2 * Math.min(3, new Set(playedElements).size);
      spent += cost;
    }
    playedElements.push(card.kind === 'kindling' || card.kind === 'cinderVeil' ? 'flame' : card.element);
    if (card.kind === 'kindling') spent += cost;
  }
  return { power, spent };
}

export function roughStrikePower(hand, energy, charge, foeBurn) {
  return strikeBreakdown(hand, energy, charge || 0, foeBurn || 0).power;
}

export function rivalLethalPower(state) {
  const rival = state.rival;
  const energy = energyForRound(state.round);
  const breakdown = strikeBreakdown(rival.hand, energy, rival.charge, state.player.burn);
  const spark = energy - breakdown.spent >= 2 ? 3 : 0;
  // A weakened rival's first hit lands 3 softer (round 38).
  return rival.weak > 0 ? Math.max(0, breakdown.power + spark - 3) : breakdown.power + spark;
}

export function previewIntent(state) {
  const rival = state.rival;
  const player = state.player;
  const rivalKinds = rival.hand.map((card) => card.kind);
  // Her hand is read with next turn's refreshed energy: during the
  // player's turn her spent energy says nothing about her coming turn.
  const rivalStrike = rivalLethalPower(state);
  const playerStrike = roughStrikePower(player.hand, player.energy, player.charge, rival.burn);
  const rivalName = state.rivalName || 'Vesper';

  if (rivalStrike >= player.hp + player.shield && rivalStrike > 0) {
    return {
      kind: 'lethal',
      text: rivalName + ' can finish you - guard now!',
    };
  }
  // Incoming delayed hit (round 65): the player's own Slow Ember is
  // scheduled to land at their next turn start through shield — when
  // it would finish the rival, the banner warns that she braces
  // (the defensive reflex in pickNextRivalCard already plays it).
  const incomingDelayed = (player.pendingNext || [])
    .filter((entry) => entry.kind === 'damage')
    .reduce((sum, entry) => sum + entry.amount, 0);
  if (incomingDelayed > 0 && incomingDelayed >= rival.hp + rival.shield) {
    return {
      kind: 'incoming',
      text: rivalName + ' braces vs ≈' + incomingDelayed + ' at dawn!',
    };
  }
  // Loop-boss traits stay readable in the banner (round 33), below the
  // lethal warning but above the softer reads.
  if (state.rivalTrait === 'enrage' && rival.maxHp > 0 && rival.hp * 2 <= rival.maxHp) {
    return {
      kind: 'enrage',
      text: rivalName + ' ENRAGED (<half HP): +1 energy!',
    };
  }
  if (state.rivalTrait === 'mirror' && rival.lastPlayedElement && rival.lastPlayedElement === player.lastPlayedElement) {
    // Mirren phase (round 86): below half HP the mirror ward
    // re-forms at +4 shield — mirror in beginTurn.
    if (rival.maxHp > 0 && rival.hp * 2 <= rival.maxHp) {
      return {
        kind: 'mirror',
        text: rivalName + ' mirrors deep — change element!',
      };
    }
    const cap = rival.lastPlayedElement.charAt(0).toUpperCase() + rival.lastPlayedElement.slice(1);
    return {
      kind: 'mirror',
      text: rivalName + ' mirrors ' + cap + '! Change element!',
    };
  }
  if (state.rivalTrait === 'crowned') {
    return {
      kind: 'crowned',
      text: rivalName + ': your first card +1◆.',
    };
  }
  if (state.rivalTrait === 'bell' && player.hand.length > 0) {
    // Kettil phase (round 83): below half HP two cards fall.
    if (rival.maxHp > 0 && rival.hp * 2 <= rival.maxHp) {
      return {
        kind: 'bell',
        text: rivalName + "'s bell tolls twice — two fall!",
      };
    }
    return {
      kind: 'bell',
      text: rivalName + ' bell tolls — a card will fall.',
    };
  }
  if (state.rivalTrait === 'hush' && player.shield > 0) {
    // Ysolt phase (round 87): below half HP the hush also bites
    // 2 HP — mirror in beginTurn.
    if (rival.maxHp > 0 && rival.hp * 2 <= rival.maxHp) {
      return {
        kind: 'hush',
        text: rivalName + ' hushes deep — shield falls & 2 HP!',
      };
    }
    return {
      kind: 'hush',
      text: rivalName + ' hushes — your ' + player.shield + ' shield falls!',
    };
  }
  if (state.rivalTrait === 'thorns' && rival.maxHp > 0 && rival.hp * 2 <= rival.maxHp) {
    return {
      kind: 'briar',
      text: rivalName + "'s briar thickens — thorns 2!",
    };
  }
  if (state.rivalTrait === 'frostbite') {
    // Fenna phase (round 78): below half HP the deep frost also
    // taxes your turn opener — mirror in effectiveCost.
    if (rival.maxHp > 0 && rival.hp * 2 <= rival.maxHp) {
      return {
        kind: 'frostbite',
        text: rivalName + ' frostbites deep — first card +1◆!',
      };
    }
    return {
      kind: 'frostbite',
      text: rivalName + ' frostbites — your turn -1 energy!',
    };
  }
  // Odile phase (round 81): below half HP her ward re-forms
  // +3 — mirror in beginTurn.
  if (state.rivalTrait === 'warded' && rival.maxHp > 0 && rival.hp * 2 <= rival.maxHp) {
    return {
      kind: 'warded',
      text: rivalName + ' wards deep — shield 3/turn!',
    };
  }
  // Sable phase (round 82): below half HP her smolder lays
  // +2 Burning — mirror in beginTurn.
  if (state.rivalTrait === 'smolder' && rival.maxHp > 0 && rival.hp * 2 <= rival.maxHp) {
    return {
      kind: 'smolder',
      text: rivalName + ' smolders deep — you burn +2!',
    };
  }
  // Kael phase (round 83): below half HP the surge doubles to
  // +2 energy — mirror in beginTurn.
  if (state.rivalTrait === 'surge' && rival.maxHp > 0 && rival.hp * 2 <= rival.maxHp) {
    return {
      kind: 'surge',
      text: rivalName + ' surges deep — +2 energy!',
    };
  }
  // Mira phase (round 84): below half HP the feast doubles —
  // mirror in beginTurn (energy + draw).
  if (state.rivalTrait === 'feast' && rival.maxHp > 0 && rival.hp * 2 <= rival.maxHp) {
    return {
      kind: 'feast',
      text: rivalName + ' feasts deep — +2 energy & cards!',
    };
  }
  // Ivo phase (round 85): below half HP his gears grind +2
  // shield — mirror in beginTurn.
  if (state.rivalTrait === 'greedy' && rival.maxHp > 0 && rival.hp * 2 <= rival.maxHp) {
    return {
      kind: 'greedy',
      text: rivalName + ' gears up deep — shield 2/turn!',
    };
  }
  if (state.rivalTrait === 'tithe') {
    // Maren phase (round 87): below half HP the tithe collects 3.
    const titheAmount = (rival.maxHp > 0 && rival.hp * 2 <= rival.maxHp) ? 3 : 2;
    return {
      kind: 'tithe',
      text: rivalName + ' tithe — you lose ' + titheAmount + ' HP!',
    };
  }
  if (state.rivalTrait === 'mantle') {
    return {
      kind: 'mantle',
      text: rivalName + ' mantle — shield 4 each turn!',
    };
  }
  if (state.rivalTrait === 'drainward' && player.shield > 0) {
    return {
      kind: 'drainward',
      text: rivalName + ' drains — your ' + Math.min(3, player.shield) + ' shield feeds her!',
    };
  }
  if (state.rivalTrait === 'echo') {
    const echoAmount = Math.floor((player.lastTurnDamage || 0) / 2) + ((rival.maxHp > 0 && rival.hp * 2 <= rival.maxHp) ? 1 : 0);
    if (echoAmount > 0) {
      return {
        kind: 'echo',
        text: rivalName + ' echo ≈' + echoAmount + ' coming!',
      };
    }
  }
  if (rival.thorns >= 2 && (rivalKinds.includes('thornbloom') || rivalKinds.includes('heartthorn'))) {
    return {
      kind: 'briar',
      text: rivalName + ' cashes Thorns in!',
    };
  }
  if (rival.hp <= 12 && (rivalKinds.includes('tideMend') || rivalKinds.includes('secondWind') || rivalKinds.includes('emberMoss'))) {
    return {
      kind: 'mend',
      text: rivalName + ' hurt — eyeing mend. Press!',
    };
  }
  if (rival.wasHitByFoe && rivalKinds.includes('counterwave')) {
    return {
      kind: 'counter',
      text: 'Counterwave ready vs ' + rivalName + '.',
    };
  }
  if (playerStrike >= rival.hp + rival.shield - 3 && (rivalKinds.includes('stoneGuard') || rivalKinds.includes('counterwave'))) {
    return {
      kind: 'guard',
      text: 'You hit hard — ' + rivalName + ' braces.',
    };
  }
  if (rivalKinds.includes('kindling') && (rivalKinds.includes('emberSnap') || rivalKinds.includes('phoenixSigil') || rivalKinds.includes('cinderWaltz') || rivalKinds.includes('ashenArchive'))) {
    return {
      kind: 'gather',
      text: rivalName + ' kindles Flame!',
    };
  }
  if (rival.burn >= 3) {
    return {
      kind: 'burning',
      text: rivalName + ' burning — Mend saves?',
    };
  }
  // Vesper phase (round 80): below half HP her witch-fire hits
  // +2 — mirror in dealDamage / preview wrapper.
  if (state.rivalTrait === 'emberwitch' && rival.maxHp > 0 && rival.hp * 2 <= rival.maxHp) {
    return {
      kind: 'emberwitch',
      text: rivalName + ' blazes — Flame hits +2!',
    };
  }
  if (state.rivalTrait === 'emberwitch' && rival.hand.some((held) => held.element === 'flame')) {
    return {
      kind: 'emberwitch',
      text: rivalName + ' Flame hits +1!',
    };
  }
  if (rivalStrike > 0) {
    return {
      kind: 'strike',
      text: rivalName + ' strike ≈' + rivalStrike + '.',
    };
  }
  return { kind: 'waiting', text: rivalName + ' waits.' };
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
  // Glass Dagger only pays its opener bonus as the first card played:
  // anything else in hand waits one beat instead of eating the bonus.
  if (
    !lethalNow &&
    rival.ctx.played.length === 0 &&
    card.kind !== 'glassDagger' &&
    kinds.includes('glassDagger') &&
    (card.kind === 'emberSnap' || card.kind === 'burstbloom' || card.kind === 'cinderWaltz' || card.kind === 'witherBloom' || card.kind === 'phoenixSigil' || card.kind === 'ashenArchive' || card.kind === 'highwater' || card.kind === 'heartthorn' || card.kind === 'emberTide')
  ) {
    sequencingPenalty += 6;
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
      return kinds.some((kind) => kind === 'emberSnap' || kind === 'cinderWaltz' || kind === 'phoenixSigil' || kind === 'ashenArchive' || kind === 'sunfallSigil') ? 34 : 8;
    case 'emberSnap':
      return 16 + previewAmount * 3 + bias - sequencingPenalty;
    case 'phoenixSigil':
      return 18 + previewAmount * 3 + bias - sequencingPenalty;
    case 'ashenArchive':
      return 14 + previewAmount * 3 + bias - sequencingPenalty;
    case 'highwater':
      return 12 + previewAmount * 3 + bias - sequencingPenalty;
    case 'emberTide':
      return 14 + previewAmount * 3 + bias - sequencingPenalty;
    case 'soulSpark':
      return rival.charge < 3 ? 21 : 10;
    case 'burstbloom':
      return 10 + previewAmount * 3 + bias - sequencingPenalty;
    case 'cinderWaltz':
      return 12 + previewAmount * 4 + bias - sequencingPenalty;
    case 'thornwick':
      return roughStrikePower(player.hand, player.energy, player.charge, rival.burn) >= 8 ? 26 : 10;
    case 'witherBloom':
      return 12 + previewAmount * 3 + bias;
    case 'thornbloom': {
      const thornWaiting = rival.thorns === 0 && rival.hand.some((held) => held.uid !== card.uid && (held.kind === 'thornwick' || held.kind === 'moltenCore' || held.kind === 'briarPatch') && canPlayCard(state, rival, held));
      return 12 + previewAmount * 3 + bias - (!lethalNow && thornWaiting ? 6 : 0);
    }
    case 'heartthorn': {
      const thornWaiting = rival.thorns === 0 && rival.hand.some((held) => held.uid !== card.uid && (held.kind === 'thornwick' || held.kind === 'moltenCore' || held.kind === 'briarPatch') && canPlayCard(state, rival, held));
      return 14 + previewAmount * 3 + bias - (!lethalNow && thornWaiting ? 6 : 0);
    }
    case 'moltenCore':
      return (roughStrikePower(player.hand, player.energy, player.charge, rival.burn) >= 8 || rival.thorns > 0 ? 24 : 10) + bias;
    case 'galeStep':
      return chain > 0 ? 24 : 13;
    case 'briarPatch':
      return rival.thorns > 0 ? 22 : 10;
    case 'cinderVeil':
      return kinds.some((kind) => kind === 'emberSnap' || kind === 'cinderWaltz' || kind === 'phoenixSigil' || kind === 'ashenArchive' || kind === 'sunfallSigil') ? 20 : 9;
    case 'glassDagger':
      return 12 + previewAmount * 3 + bias;
    case 'anchorstone':
      return rival.thorns > 0 ? 20 : 9;
    case 'runeWard':
      return player.shield >= 3 ? 26 : 10;
    case 'emberMoss':
      return rival.burn === 0 ? (rival.hp <= 16 ? 24 : 16) : (rival.hp <= 10 ? 20 : 7);
    case 'galeBloom': {
      const stonePlayed = rival.ctx.played.some((played) => played.element === 'stone');
      const stoneWaiting = !stonePlayed && rival.hand.some((held) => held.uid !== card.uid && held.element === 'stone' && canPlayCard(state, rival, held));
      return 12 + previewAmount * 3 + bias - (!lethalNow && stoneWaiting ? 6 : 0);
    }
    case 'frostSnare':
      return player.burn > 0 ? 22 : 7;
    case 'syphon':
      return player.shield >= 2 ? 24 : 8;
    case 'counterwave':
      return rival.wasHitByFoe ? 33 : 7;
    case 'groveBloom':
      return rival.hand.length <= 2 ? 20 : 9;
    case 'stoneGuard': {
      const threat = roughStrikePower(player.hand, player.energy, player.charge, rival.burn);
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
    case 'emberTithe':
      return 14 + previewAmount * 3 + bias - sequencingPenalty;
    case 'rainbowPrism': {
      const prismWaiting = rival.ctx.played.length < 2
        && rival.hand.some((held) => held.uid !== card.uid && held.cost <= 1 && canPlayCard(state, rival, held));
      return 12 + previewAmount * 3 + bias - (!lethalNow && prismWaiting ? 8 : 0);
    }
    case 'bankedSpark':
      return 9;
    case 'slowChill':
      return player.weak >= 2 ? 4 : 11;
    case 'slowThorns':
      return rival.thorns > 0 ? 12 : 9;
    case 'chillMend':
      return rival.hp <= 16 ? 22 : 9;
    case 'slowBurn':
      return 10;
    case 'ashenMend':
      return previewAmount >= 5 ? 22 : 9;
    case 'ashenWard':
      return previewAmount >= 6 ? 19 : 9;
    case 'sunward':
      return previewAmount >= 6 ? 19 : 9;
    case 'wardmend':
      return previewAmount >= 6 ? 20 : 9;
    case 'pyreWard':
      return previewAmount >= 6 ? 19 : 9;
    case 'cairnDraw':
      return previewAmount >= 3 ? 18 : 10;
    case 'gravebloom':
      // Round 72: exhaust scaler — cash it once the pile feeds it.
      return previewAmount >= 5 ? 20 : 8;
    case 'cairnMend':
      return previewAmount >= 5 ? 22 : 9;
    case 'rampart':
      // Round 76: shield scaler — cash it behind a real wall.
      return previewAmount >= 6 ? 18 : 9;
    case 'prismward':
      return previewAmount >= 6 ? 19 : 9;
    case 'feastbloom':
      return previewAmount >= 5 ? 20 : 9;
    case 'bulwarkBloom': {
      const thornWaiting = rival.thorns === 0 && rival.hand.some((held) => held.uid !== card.uid && (held.kind === 'thornwick' || held.kind === 'moltenCore' || held.kind === 'briarPatch' || held.kind === 'briarwick' || held.kind === 'moltenWall') && canPlayCard(state, rival, held));
      return (previewAmount >= 5 ? 19 : 10) + bias - (!lethalNow && thornWaiting ? 6 : 0);
    }
    case 'attune':
      return rival.hand.some((held) => held.uid !== card.uid && held.cost >= 2 && canPlayCard(state, rival, held)) ? 11 : 6;
    // dullmist/emberCut/titheCut/rootcall/rootanchor/reweave/dredge/undertow have no
    // rival branch: the rival draft excludes all eight (player-only
    // weakening / discard-cost / recycle / retain cards like fusion).
    default:
      return 5;
  }
}

export function pickNextRivalCard(state) {
  const rival = state.rival;
  // Defensive reflex (round 50): a lethal delayed hit is coming at
  // the player's next turn start (Slow Ember) — and this turn's
  // shield is still standing then, so guard first with the biggest
  // playable shield/heal instead of the usual aggression order.
  const incoming = (state.player.pendingNext || [])
    .filter((entry) => entry.kind === 'damage')
    .reduce((sum, entry) => sum + entry.amount, 0);
  if (incoming > 0 && incoming >= rival.hp + rival.shield) {
    let guard = null;
    let guardAmount = -1;
    for (const card of rival.hand) {
      if (!canPlayCard(state, rival, card)) continue;
      const pv = previewCardImpact(state, rival, card);
      if (pv && (pv.label === '+SHIELD' || pv.label === 'HEALS') && pv.amount > guardAmount) {
        guardAmount = pv.amount;
        guard = card;
      }
    }
    if (guard) return guard;
  }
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

// The Rite: every Warden guards one Spark of the Emberfall. Winning a
// Ladder fall claims that rival's Spark (persisted in the career stats).
export const PERSONA_SPARKS = {
  vesper: 'Ember Spark',
  bramble: 'Thorn Spark',
  odile: 'Tide Spark',
  sable: 'Ash Spark',
  ivo: 'Gear Spark',
  kael: 'Storm Spark',
  mira: 'Hollow Spark',
  fenna: 'Frost Spark',
};

export function sparkForPersona(personaId) {
  return PERSONA_SPARKS[personaId] || 'Spark';
}

// Spark resonance: claimed Sparks (career collection, distinct ids)
// resonate at the table — +1 starting shield per 3 claimed, capped at
// +3. Pure: main.js reads the career and applies the shield at duel
// start; this only maps a count to the bonus.
export function resonanceShield(sparkCount) {
  const claimed = Number.isFinite(sparkCount) ? Math.max(0, Math.floor(sparkCount)) : 0;
  return Math.min(3, Math.floor(claimed / 3));
}

// First-duel coaching: one contextual tip for the player's idle turn,
// the same reads a longer tutorial would teach. Pure — main.js decides
// when tips are active (first duel or ?coach=1).
export function pickTip(state) {
  const p = state.player;
  const kinds = p.hand.map((card) => card.kind);
  if (p.charge >= 3 && kinds.includes('sunfallSigil')) {
    return 'Sun Charge is full — unleash the Sunfall Sigil!';
  }
  if (!p.ctx.kindled && kinds.includes('kindling') && kinds.some((k) => k === 'emberSnap' || k === 'cinderWaltz' || k === 'sunfallSigil')) {
    return 'Tip: play Kindling first — your next Flame strike is free and hits harder.';
  }
  if (p.hp <= 12 && kinds.some((k) => k === 'tideMend' || k === 'secondWind' || k === 'emberMoss')) {
    return 'Tip: you are hurt — a mend card would steady you.';
  }
  if (state.round === 1 && p.ctx.played.length === 0) {
    return 'Tip: click a card (or press 1–5), then Space to end your turn. Chain the same element for bonuses.';
  }
  if (p.ctx.played.length >= 2 && !p.powerUsed && p.energy >= 2) {
    return 'Tip: Spark Lance (Q) spends 2 energy to deal 3 — once per turn.';
  }
  return null;
}

// Elite falls (round 57): every roster loop has one hardened fall a
// few seats before its boss — stage % len === len-3 (roster 8: stages
// 5, 13, 21, …). Elite rivals fight +8 HP harder and their victory
// spoils a relic (main.js finishDuel), preview-safe: a pure HP/reward
// modifier, no trait or badge formula changes.
export function isEliteStage(stage, rosterLength) {
  const len = Math.max(1, rosterLength || RIVAL_PERSONAS.length);
  if (!Number.isInteger(stage) || stage < 0) return false;
  return stage % len === len - 3;
}

// Ladder/gauntlet stage scaling: +4 HP per stage, and the last rival of
// every gauntlet loop (stages 9, 14, …) fights as a loop boss with +8 HP.
export function stageRivalBonus(stage, rosterLength) {
  const len = Math.max(1, rosterLength || RIVAL_PERSONAS.length);
  const isBoss = stage >= len && stage % len === len - 1;
  const isElite = isEliteStage(stage, len);
  return { hpBonus: stage * 4 + (isBoss ? 8 : 0) + (isElite ? 8 : 0), isBoss, isElite };
}

// Deployment read for the hover/focus bar (round 35): one line per
// hand card — its live preview and cost, or the sequencing catch that
// matters before committing it (kindle first, openers, thorn setups,
// the Crown tax). Pure: reads state, never mutates.
const FLAME_PAYOFFS = ['emberSnap', 'phoenixSigil', 'ashPhoenix', 'kindledEmber', 'cinderWaltz', 'ashenArchive', 'sunfallSigil', 'lastEmber', 'emberWaltz', 'slowfireSigil'];

export function deploymentHint(state, side, card) {
  if (!state || !side || !card) return '';
  const kinds = side.hand.map((held) => held.kind);
  const cost = effectiveCost(state, side, card);
  if (!canPlayCard(state, side, card)) {
    if (card.kind === 'sunfallSigil') return card.name + ' - Sun ' + side.charge + '/3 needed.';
    if (card.kind === 'echoSigil') return card.name + ' - play a card first (copy at half).';
    if (card.kind === 'ashenPact' && side.hp <= 3) return card.name + ' - needs >3 HP.';
    return card.name + ' - needs ' + cost + '◆ (have ' + side.energy + ').';
  }
  if (FLAME_PAYOFFS.includes(card.kind) && !side.ctx.kindled && kinds.includes('kindling') && card.kind !== 'kindling') {
    return card.name + ' - Kindle first!';
  }
  if (card.kind === 'burstbloom' && side.ctx.played.length < 2 && side.hand.some((held) => held.uid !== card.uid && held.cost <= 1 && canPlayCard(state, side, held))) {
    return card.name + ' - cheap plays first (+2 each)!';
  }
  if ((card.kind === 'glassDagger' || card.kind === 'frostDagger') && side.ctx.played.length > 0) {
    return card.name + ' - opener bonus gone.';
  }
  if ((card.kind === 'thornbloom' || card.kind === 'heartthorn') && side.thorns === 0
    && side.hand.some((held) => held.uid !== card.uid && (held.kind === 'thornwick' || held.kind === 'moltenCore' || held.kind === 'briarPatch' || held.kind === 'briarwick' || held.kind === 'moltenWall'))) {
    return card.name + ' - grow Thorns first!';
  }
  if (card.kind === 'counterwave' && !side.wasHitByFoe) {
    return card.name + ' - no reflect yet (shield).';
  }
  if (card.kind === 'highwater' && side.hand.length < 4) {
    return card.name + ' - fuller hand = harder (' + side.hand.length + ').';
  }
  if (card.kind === 'dullmist') {
    const foe = opponentOf(state, side);
    if (foe && foe.weak >= 2) return card.name + ' - weakened ×2 (cap at 2).';
    return card.name + ' - next foe hit −3.';
  }
  if (card.kind === 'emberTithe' && side.burn === 0) {
    return card.name + ' - no self-Burning yet (plain hit).';
  }
  if (card.kind === 'emberCut') {
    return card.name + ' - discard 1 first: hit 3 + its cost.';
  }
  if (card.kind === 'titheCut') {
    return card.name + ' - discard 1 first: heal 3 + its cost.';
  }
  if (card.kind === 'lastEmber' && side.hp > 10) {
    return card.name + ' - desperate at HP ≤10 (+4, Burn 3).';
  }
  if (card.kind === 'lastTide' && side.hp > 10) {
    return card.name + ' - desperate at HP ≤10 (heal +3).';
  }
  if (card.kind === 'dawnseed' || card.kind === 'dawnward') {
    return card.name + ' - lands at your next turn start.';
  }
  if (card.kind === 'bankedSpark') {
    return card.name + ' - +1 energy at your next turn start.';
  }
  if (card.kind === 'slowChill') {
    return card.name + ' - weakens the foe at your next turn start.';
  }
  if (card.kind === 'slowThorns') {
    return card.name + ' - grows Thorns at your next turn start.';
  }
  if (card.kind === 'chillMend') {
    const foe = opponentOf(state, side);
    return card.name + ' - heals 4' + (foe && foe.weak > 0 ? '; shield 2.' : '.');
  }
  if (card.kind === 'slowBurn') {
    return card.name + ' - burns the foe at your next turn start.';
  }
  if (card.kind === 'dawnbriar') {
    return card.name + ' - draw 1 now; heal lands at your next turn start.';
  }
  if (card.kind === 'thornwake') {
    return card.name + ' - Thorns now and at your next turn start.';
  }
  if (card.kind === 'rootcall') {
    return card.name + ' - returns your newest exhausted card (else draw 1).';
  }
  if (card.kind === 'rootanchor') {
    return card.name + ' - retains 2 unplayed cards into your next turn.';
  }
  if (card.kind === 'reweave') {
    return card.name + ' - newest discard to your deck top (draws next).';
  }
  if (card.kind === 'dredge') {
    return card.name + ' - oldest discard returns to hand (else draw).';
  }
  if (card.kind === 'undertow') {
    return card.name + ' - top card sinks; draw the next one.';
  }
  if (card.kind === 'galebreaker') {
    const foe = opponentOf(state, side);
    return card.name + ' - strips ' + (foe ? foe.shield : 0) + ' shield; chain draws.';
  }
  if (card.kind === 'soulCairn') {
    const exhausted = Array.isArray(side.exhaust) ? side.exhaust.length : 0;
    return card.name + ' - shield + Sun; heals ' + (2 + Math.min(6, exhausted)) + '. Exhausts.';
  }
  if (card.kind === 'cairnDraw') {
    const exhausted = Array.isArray(side.exhaust) ? side.exhaust.length : 0;
    return card.name + ' - +' + Math.min(3, exhausted) + ' from ' + exhausted + ' exhausted.';
  }
  if (card.kind === 'pyreWard') {
    const foe = opponentOf(state, side);
    return card.name + ' - +' + Math.min(4, foe ? foe.burn : 0) + ' from foe Burning (' + (foe ? foe.burn : 0) + ').';
  }
  if (card.kind === 'wardmend') {
    return card.name + ' - +' + Math.min(6, Math.floor(side.shield / 2)) + ' from your shield (' + side.shield + ').';
  }
  if (card.kind === 'sunward') {
    return card.name + ' - +' + 2 * side.charge + ' from Sun charge (' + side.charge + '/3).';
  }
  if (card.kind === 'ashenWard') {
    return card.name + ' - +' + Math.min(6, side.discard.length) + ' from ' + side.discard.length + ' discards.';
  }
  if (card.kind === 'bulwarkBloom') {
    return card.name + ' - +' + Math.min(4, side.thorns) + ' from ' + side.thorns + ' Thorns.';
  }
  if (card.kind === 'feastbloom') {
    const foe = opponentOf(state, side);
    return card.name + ' - +' + Math.min(4, foe ? foe.burn : 0) + ' from foe Burning (' + (foe ? foe.burn : 0) + ').';
  }
  if (card.kind === 'attune') {
    return card.name + ' - next card this turn costs 1 less.';
  }
  if (card.kind === 'prismward') {
    const distinct = new Set(side.ctx.played.map((played) => played.element)).size;
    return card.name + ' - +' + 2 * Math.min(3, distinct) + ' from ' + distinct + ' elements played.';
  }
  if (card.kind === 'rampart') {
    return card.name + ' - +' + Math.min(6, Math.floor(side.shield / 2)) + ' from your shield (' + side.shield + ').';
  }
  if (card.kind === 'gravebloom' || card.kind === 'cairnMend') {
    const exhausted = Array.isArray(side.exhaust) ? side.exhaust.length : 0;
    return card.name + ' - +' + Math.min(6, exhausted) + ' from ' + exhausted + ' exhausted.';
  }
  if (card.kind === 'echoSigil') {
    return card.name + ' - copies first card at half.';
  }
  if (card.kind === 'rainbowPrism' && side.ctx.played.length === 0) {
    return card.name + ' - play it late (variety feeds it).';
  }
  const preview = previewCardImpact(state, side, card);
  const read = preview ? ' · ' + preview.label + ' ' + preview.amount : '';
  return card.name + ' - ◆' + cost + read + '.';
}

export function rivalTaunt(state) {
  const rival = state.rival;
  const rivalName = state.rivalName || 'Vesper';
  if (rival.hp <= 8) return rivalName + ': "Finally, a spark worth fearing."';
  if (Array.isArray(state.player.pendingNext) && state.player.pendingNext.length > 0) {
    return rivalName + ': "I see tomorrow coming for you. It will not save you."';
  }
  if (rival.burn >= 3) return rivalName + ': "You burn bright — and briefly."';
  if (rival.hp >= rival.maxHp) return rivalName + ': "Another challenger to kindle."';
  const persona = RIVAL_PERSONAS.find((entry) => entry.id === state.rivalPersonaId)
    || LOOP_BOSSES.find((entry) => entry.id === state.rivalPersonaId);
  const lines = persona ? persona.lines : RIVAL_PERSONAS[0].lines;
  return lines[state.round % lines.length];
}
