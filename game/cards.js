// Card definitions for Emberfall Duel: the ten card kinds, the four
// elements (each told apart by colour AND shape), the rotating table
// locations, and the 24-card deck both duelists draw from. Pure data
// plus small builders — the engine resolves what each kind does.

export const ELEMENTS = {
  flame: {
    key: 'flame',
    name: 'Flame',
    color: '#e4572e',
    deep: '#9c2b12',
    soft: '#ffe3d3',
    strongVs: 'grove',
    icon: '<path d="M24 3c3 8 13 12 13 23a13 13 0 1 1-26 0c0-8 5-12 8-16 1 5 3 7 6 8-1-5 0-10-1-15z"/>',
  },
  tide: {
    key: 'tide',
    name: 'Tide',
    color: '#2e7fd1',
    deep: '#144a7d',
    soft: '#d7ecff',
    strongVs: 'flame',
    icon: '<path d="M24 4c6 10 15 16 15 26a15 15 0 1 1-30 0c0-10 9-16 15-26z"/><path d="M15 35c3-3 6-3 9 0s6 3 9 0" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/>',
  },
  grove: {
    key: 'grove',
    name: 'Grove',
    color: '#3d9b4f',
    deep: '#1c5c2a',
    soft: '#dcf3df',
    strongVs: 'stone',
    icon: '<path d="M44 3C18 5 6 20 7 36c0 4 2 7 5 8 2-15 11-30 32-41z"/><path d="M12 41c5-12 14-23 26-30" fill="none" stroke="#ffffff" stroke-width="4" stroke-linecap="round"/>',
  },
  stone: {
    key: 'stone',
    name: 'Stone',
    color: '#7b6fd0',
    deep: '#41357e',
    soft: '#e4e0ff',
    strongVs: 'tide',
    icon: '<path d="M24 5l17 10v18L24 43 7 33V15z"/><path d="M24 15l8 5v9l-8 5-8-5v-9z" fill="#ffffff" opacity="0.55"/>',
  },
};

export const LOCATIONS = [
  { kind: 'ember-spring', name: 'Ember Spring', element: 'flame', text: 'Flame cards cost 1 less this round.' },
  { kind: 'grove-hollow', name: 'Grove Hollow', element: 'grove', text: 'Grove Bloom draws +1 extra; Burstbloom hits +2.' },
  { kind: 'stone-shrine', name: 'Stone Shrine', element: 'stone', text: 'Stone Guard gains +3 shield.' },
  { kind: 'tide-pool', name: 'Tide Pool', element: 'tide', text: 'Tide healing restores +3 more.' },
];

export const CARD_LIBRARY = {
  kindling: {
    kind: 'kindling',
    name: 'Kindling',
    element: 'flame',
    cost: 0,
    text: 'The next Flame card you play this turn costs 0 and hits +3 harder.',
  },
  emberSnap: {
    kind: 'emberSnap',
    name: 'Ember Snap',
    element: 'flame',
    cost: 1,
    text: 'Deal 3 and set Burning 2. Chain: +2 if a Flame card came first.',
  },
  burstbloom: {
    kind: 'burstbloom',
    name: 'Burstbloom',
    element: 'grove',
    cost: 2,
    text: 'Deal 5, plus 2 for each card you already played this turn.',
  },
  cinderWaltz: {
    kind: 'cinderWaltz',
    name: 'Cinder Waltz',
    element: 'flame',
    cost: 1,
    text: 'Deal 2. If you already played 2+ cards this turn, deal 4 more and set Burning 2.',
  },
  groveBloom: {
    kind: 'groveBloom',
    name: 'Grove Bloom',
    element: 'grove',
    cost: 1,
    text: 'Draw 2 cards. A breather that reloads your hand.',
  },
  stoneGuard: {
    kind: 'stoneGuard',
    name: 'Stone Guard',
    element: 'stone',
    cost: 1,
    text: 'Gain 6 shield. Chain: +2 shield if a Stone card came first.',
  },
  tideMend: {
    kind: 'tideMend',
    name: 'Tide Mend',
    element: 'tide',
    cost: 1,
    text: 'Heal 4 and gain 2 shield. Clears Burning; +3 more if you were Burning.',
  },
  counterwave: {
    kind: 'counterwave',
    name: 'Counterwave',
    element: 'tide',
    cost: 2,
    text: 'Gain 3 shield. If they hit you last turn, reflect 5 back.',
  },
  secondWind: {
    kind: 'secondWind',
    name: 'Second Wind',
    element: 'tide',
    cost: 2,
    text: 'Heal 7 and draw 1 card. The tide turns.',
  },
  rekindle: {
    kind: 'rekindle',
    name: 'Rekindle',
    element: 'grove',
    cost: 1,
    text: 'Return the last card you played to your hand. Sunfall Sigil cannot return — draw a card instead. If none, draw a card.',
  },
  ashenPact: {
    kind: 'ashenPact',
    name: 'Ashen Pact',
    element: 'stone',
    cost: 0,
    text: 'Lose 3 HP. Gain 2 energy and draw a card. Needs more than 3 HP.',
  },
  wardbreaker: {
    kind: 'wardbreaker',
    name: 'Wardbreaker',
    element: 'tide',
    cost: 2,
    text: 'Strip all shield from the enemy duelist, then deal 2.',
  },
  sunfallSigil: {
    kind: 'sunfallSigil',
    name: 'Sunfall Sigil',
    element: 'flame',
    cost: 3,
    text: 'Deal 9. Only at full Sun Charge — chain cards of one element to charge it.',
  },
};

const DECK_COUNTS = {
  kindling: 2,
  emberSnap: 4,
  burstbloom: 2,
  cinderWaltz: 2,
  groveBloom: 2,
  rekindle: 2,
  stoneGuard: 4,
  tideMend: 2,
  counterwave: 2,
  ashenPact: 2,
  wardbreaker: 2,
};

let nextCardUid = 1;

export function makeCard(kind) {
  const def = CARD_LIBRARY[kind];
  return {
    uid: 'card-' + nextCardUid++,
    kind: def.kind,
    name: def.name,
    element: def.element,
    cost: def.cost,
    text: def.text,
  };
}

export function shuffleWithRng(items, rng) {
  const deck = [...items];
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = deck[i];
    deck[i] = deck[j];
    deck[j] = tmp;
  }
  return deck;
}

export function buildDeck(rng) {
  const kinds = [];
  for (const [kind, count] of Object.entries(DECK_COUNTS)) {
    for (let i = 0; i < count; i++) kinds.push(kind);
  }
  return shuffleWithRng(kinds.map((kind) => makeCard(kind)), rng);
}

export function elementDef(elementKey) {
  return ELEMENTS[elementKey];
}
