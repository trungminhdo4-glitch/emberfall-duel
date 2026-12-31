// Card definitions for Emberfall Duel: the card kinds, the four
// elements (each told apart by colour AND shape), the rotating table
// locations, and the 52-card deck both duelists draw from. Pure data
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

// The four table spirits (round 37): one small character per element,
// watching the location and the last element played. Their glyph is
// the element icon itself; the spirit face (render.js spiritArtSvg)
// tells them apart at a glance, so the table reads by symbol, not prose.
export const ELEMENT_SPIRITS = {
  flame: { name: 'Kindra', title: 'Ember Sprite' },
  tide: { name: 'Ondine', title: 'Tide Sprite' },
  grove: { name: 'Brael', title: 'Thorn Sprite' },
  stone: { name: 'Petra', title: 'Stone Sprite' },
};

export function spiritForElement(elementKey) {
  return ELEMENT_SPIRITS[elementKey] || ELEMENT_SPIRITS.flame;
}

export const LOCATIONS = [
  { kind: 'ember-spring', name: 'Ember Spring', element: 'flame', text: 'Flame cost −1.' },
  { kind: 'grove-hollow', name: 'Grove Hollow', element: 'grove', text: 'Grove Bloom draw +1 · Burst +2.' },
  { kind: 'stone-shrine', name: 'Stone Shrine', element: 'stone', text: 'Stone Guard shield +3.' },
  { kind: 'tide-pool', name: 'Tide Pool', element: 'tide', text: 'Tide heals +3.' },
  // Second seats per element (round 39): central effects wired through
  // dealDamage/gainShield and mirrored in the preview wrapper.
  { kind: 'cinder-stage', name: 'Cinder Stage', element: 'flame', text: 'Flame hits +1.' },
  { kind: 'moonlit-tide', name: 'Moonlit Tide', element: 'tide', text: 'Reflections +3.' },
  { kind: 'thorn-garden', name: 'Thorn Garden', element: 'grove', text: 'Thorns grow +1.' },
  { kind: 'rune-circle', name: 'Rune Circle', element: 'stone', text: 'Stone shield +1.' },
  // Third seats per element (round 47): central effects only, mirrored
  // in the preview wrapper at documented positions.
  { kind: 'ashen-court', name: 'Ashen Court', element: 'flame', text: 'Late Flame hits +1.' },
  { kind: 'ferryman-rest', name: "Ferryman's Rest", element: 'tide', text: 'Heals +2 at HP ≤15.' },
  { kind: 'bramble-court', name: 'Bramble Court', element: 'grove', text: 'Thorns +1 with shield.' },
  { kind: 'thornforge', name: 'Thornforge', element: 'stone', text: 'Stone shield +1 with Thorns.' },
  // Fourth seats per element (round 58): central effects only —
  // burn tick, slow-study freeze, healSide thorn, thorn bite —
  // none of which moves a card badge number.
  { kind: 'wyrmrest', name: 'Wyrmrest', element: 'flame', text: 'Burning ticks +1.' },
  { kind: 'moonwell', name: 'Moonwell', element: 'tide', text: 'Slow Study draws +1.' },
  { kind: 'ember-orchard', name: 'Ember Orchard', element: 'grove', text: 'Heals grow 1 Thorn.' },
  { kind: 'gravemound', name: 'Gravemound', element: 'stone', text: 'Thorn bites +1.' },
  // Fifth seats per element (round 69): charge/draw/deep-shield seats
  // on proven slots — chain charge (unbadged), opening draw
  // (Deep Well pattern), Grove Bloom draw (unbadged), Stone shield
  // (wrapper-mirrored after Thornforge, before the Tithe cuts).
  { kind: 'ember-vault', name: 'Ember Vault', element: 'flame', text: 'Chain Sun Charge +1.' },
  { kind: 'drowned-bell', name: 'Drowned Bell', element: 'tide', text: 'Opening draw +1.' },
  { kind: 'starpool', name: 'Starpool', element: 'grove', text: 'Grove Bloom draws +1.' },
  { kind: 'deepforge', name: 'Deepforge', element: 'stone', text: 'Stone shield +1.' },
  // Sixth grove seat (round 79): the Deep Well draw slot under a
  // grove banner — badges read the live hand, so it stays exact.
  { kind: 'canopy-deep', name: 'Canopy Deep', element: 'grove', text: 'Opening draw +1.' },
  // Sixth tide seat (round 80): Dawnbriar's immediate draw deepens
  // here — an unbadged secondary (its NEXT heal badge is frozen
  // exactly at the Dawnseed formula, Moonwell pattern).
  { kind: 'ebbwell', name: 'Ebbwell', element: 'tide', text: 'Dawnbriar draws +1.' },
  // Sixth flame seat (round 81): the Deep Well draw slot under a
  // flame banner — badges read the live hand, so it stays exact.
  { kind: 'ember-deep', name: 'Ember Deep', element: 'flame', text: 'Opening draw +1.' },
  // Sixth stone seat (round 82): Dawnward's frozen ward deepens
  // here — mirrored in the NEXT-shield wrapper and the play
  // freeze at the same position (after Deepforge, before Tithe).
  { kind: 'dawndeep', name: 'Dawndeep', element: 'stone', text: 'Dawnward shield +1.' },
  // Seventh flame seat (round 84): Banked Spark banks +1◆ more —
  // the NEXT amount deepens in preview and play freeze alike.
  { kind: 'sparkdeep', name: 'Sparkdeep', element: 'flame', text: 'Banked Spark +1◆.' },
  // Seventh seats (round 85): proven card-specific slots — the
  // Thornwake gain (preview + freeze), the Cairn Mend heal
  // (preview + play), the Chill Mend ward (unbadged secondary).
  { kind: 'briardeep', name: 'Briardeep', element: 'grove', text: 'Thornwake Thorns +1.' },
  { kind: 'cairndeep', name: 'Cairndeep', element: 'stone', text: 'Cairn Mend heals +1.' },
  { kind: 'chilldeep', name: 'Chilldeep', element: 'tide', text: 'Chill Mend shield +1.' },
  // Eighth flame seat (round 86): Slowfire's queued Burning
  // deepens here — an unbadged secondary (its HITS badge is
  // frozen exactly, Ebbwell pattern).
  { kind: 'slowdeep', name: 'Slowdeep', element: 'flame', text: 'Slowfire Burn +1.' },
  // Eighth seats (round 87): primary-effect deepening on proven
  // slots — Ember Moss heal, Stone Guard ward, Last Tide heal,
  // each badged in preview and frozen in play.
  { kind: 'mossdeep', name: 'Mossdeep', element: 'grove', text: 'Ember Moss heals +1.' },
  { kind: 'guarddeep', name: 'Guarddeep', element: 'stone', text: 'Stone Guard shield +1.' },
  { kind: 'lastdeep', name: 'Lastdeep', element: 'tide', text: 'Last Tide heals +1.' },
];

export const CARD_LIBRARY = {
  kindling: {
    kind: 'kindling',
    name: 'Kindling',
    element: 'flame',
    cost: 0,
    text: 'Next Flame: free, +3 hit.',
  },
  emberSnap: {
    kind: 'emberSnap',
    name: 'Ember Snap',
    element: 'flame',
    cost: 1,
    text: 'Hit 3 · Burn 2. Chain +2.',
  },
  burstbloom: {
    kind: 'burstbloom',
    name: 'Burstbloom',
    element: 'grove',
    cost: 2,
    text: 'Hit 5 +2 per card played.',
  },
  cinderWaltz: {
    kind: 'cinderWaltz',
    name: 'Cinder Waltz',
    element: 'flame',
    cost: 1,
    text: 'Hit 2. Late (+2 played): +4, Burn 2.',
  },
  groveBloom: {
    kind: 'groveBloom',
    name: 'Grove Bloom',
    element: 'grove',
    cost: 1,
    text: 'Draw 2.',
  },
  stoneGuard: {
    kind: 'stoneGuard',
    name: 'Stone Guard',
    element: 'stone',
    cost: 1,
    text: 'Shield 6. Chain +2.',
  },
  tideMend: {
    kind: 'tideMend',
    name: 'Tide Mend',
    element: 'tide',
    cost: 1,
    text: 'Heal 4 · Shield 2. Cleanse Burn (+3).',
  },
  counterwave: {
    kind: 'counterwave',
    name: 'Counterwave',
    element: 'tide',
    cost: 2,
    text: 'Shield 3. Foe hit you? Reflect 5.',
  },
  secondWind: {
    kind: 'secondWind',
    name: 'Second Wind',
    element: 'tide',
    cost: 2,
    text: 'Heal 7 · Draw 1.',
  },
  rekindle: {
    kind: 'rekindle',
    name: 'Rekindle',
    element: 'grove',
    cost: 1,
    text: 'Last played returns. Sigil → draw.',
  },
  ashenPact: {
    kind: 'ashenPact',
    name: 'Ashen Pact',
    element: 'stone',
    cost: 0,
    text: 'Lose 3 HP: +2 energy, draw 1.',
  },
  wardbreaker: {
    kind: 'wardbreaker',
    name: 'Wardbreaker',
    element: 'tide',
    cost: 2,
    text: 'Strip foe shield. Hit 2.',
  },
  thornwick: {
    kind: 'thornwick',
    name: 'Thornwick',
    element: 'grove',
    cost: 2,
    text: 'Shield 3 · Thorns 2 bite back.',
  },
  syphon: {
    kind: 'syphon',
    name: 'Shield Syphon',
    element: 'stone',
    cost: 0,
    text: 'Steal 2 shield — or draw 1.',
  },
  witherBloom: {
    kind: 'witherBloom',
    name: 'Witherbloom',
    element: 'grove',
    cost: 1,
    text: 'Hit 3 +1 per foe Burn (max +4).',
  },
  moltenCore: {
    kind: 'moltenCore',
    name: 'Molten Core',
    element: 'stone',
    cost: 2,
    text: 'Shield 4 · Thorns +2.',
  },
  galeStep: {
    kind: 'galeStep',
    name: 'Gale Step',
    element: 'tide',
    cost: 0,
    text: 'Energy +1. After Tide: draw 1.',
  },
  briarPatch: {
    kind: 'briarPatch',
    name: 'Briar Patch',
    element: 'grove',
    cost: 0,
    text: 'Thorns +2. Had Thorns? Draw 1.',
  },
  cinderVeil: {
    kind: 'cinderVeil',
    name: 'Cinder Veil',
    element: 'flame',
    cost: 1,
    text: 'Shield 3. Next Flame hit +2.',
  },
  glassDagger: {
    kind: 'glassDagger',
    name: 'Glass Dagger',
    element: 'tide',
    cost: 1,
    text: 'Hit 2. Opener: +3.',
  },
  anchorstone: {
    kind: 'anchorstone',
    name: 'Anchorstone',
    element: 'stone',
    cost: 0,
    text: 'Shield 2. With Thorns: +2.',
  },
  runeWard: {
    kind: 'runeWard',
    name: 'Rune Ward',
    element: 'stone',
    cost: 1,
    text: 'Shield 4. Foe shielded? Hit 2.',
  },
  emberMoss: {
    kind: 'emberMoss',
    name: 'Ember Moss',
    element: 'grove',
    cost: 1,
    text: 'Heal 5. Clean? Draw 1.',
  },
  galeBloom: {
    kind: 'galeBloom',
    name: 'Gale Bloom',
    element: 'grove',
    cost: 1,
    text: 'Hit 3. Stone first: +3.',
  },
  frostSnare: {
    kind: 'frostSnare',
    name: 'Frost Snare',
    element: 'tide',
    cost: 0,
    text: 'Foe Burn? Snuff 1, hit 2. Else shield.',
  },
  thornbloom: {
    kind: 'thornbloom',
    name: 'Thornbloom',
    element: 'grove',
    cost: 1,
    text: 'Hit 3 +1 per own Thorn (max +4).',
  },
  phoenixSigil: {
    kind: 'phoenixSigil',
    name: 'Phoenix Sigil',
    element: 'flame',
    cost: 2,
    text: 'Hit 6 · Burn 3. Chain +2. Exhaust.',
    exhaust: true,
  },
  ashenArchive: {
    kind: 'ashenArchive',
    name: 'Ashen Archive',
    element: 'flame',
    cost: 2,
    text: 'Hit 2 +1 per discard (max +6).',
  },
  highwater: {
    kind: 'highwater',
    name: 'Highwater',
    element: 'tide',
    cost: 2,
    text: 'Hit 1 per hand card (max 8).',
  },
  heartthorn: {
    kind: 'heartthorn',
    name: 'Heartthorn',
    element: 'grove',
    cost: 2,
    text: 'Hit 2 per own Thorn (max +8). Exhaust.',
    exhaust: true,
  },
  emberTide: {
    kind: 'emberTide',
    name: 'Ember Tide',
    element: 'tide',
    cost: 1,
    text: 'Hit 2 · Shield 2. Foe Burn? +2.',
  },
  soulSpark: {
    kind: 'soulSpark',
    name: 'Soul Spark',
    element: 'stone',
    cost: 1,
    text: 'Shield 3 · Sun +1. Exhaust.',
    exhaust: true,
  },
  sunfallSigil: {
    kind: 'sunfallSigil',
    name: 'Sunfall Sigil',
    element: 'flame',
    cost: 3,
    text: 'Hit 9. Needs full Sun Charge.',
  },
  // Fused cards (round 32): shop-only results of two same-element
  // ingredients (see `components`). They are never in any random pool
  // (draft, recruit) and never in the base 52 — the player's deck
  // shrinks by one per fusion, on purpose (concentration over breadth).
  kindledEmber: {
    kind: 'kindledEmber',
    name: 'Kindled Ember',
    element: 'flame',
    cost: 2,
    text: 'Hit 4 · Burn 2. Chain +2. Kindles next.',
    fused: true,
    components: ['kindling', 'emberSnap'],
  },
  ashPhoenix: {
    kind: 'ashPhoenix',
    name: 'Ash Phoenix',
    element: 'flame',
    cost: 2,
    text: 'Hit 4 +1/discard (max +6) · Burn 3. Exhaust.',
    exhaust: true,
    fused: true,
    components: ['ashenArchive', 'phoenixSigil'],
  },
  tidalRequital: {
    kind: 'tidalRequital',
    name: 'Tidal Requital',
    element: 'tide',
    cost: 2,
    text: 'Heal 4 · Shield 5. Cleanse. Hit? Reflect 5.',
    fused: true,
    components: ['tideMend', 'counterwave'],
  },
  stonewallAnchor: {
    kind: 'stonewallAnchor',
    name: 'Stonewall Anchor',
    element: 'stone',
    cost: 2,
    text: 'Shield 8. Thorns? +2. Chain +2.',
    fused: true,
    components: ['stoneGuard', 'anchorstone'],
  },
  briarwick: {
    kind: 'briarwick',
    name: 'Briarwick',
    element: 'grove',
    cost: 1,
    text: 'Shield 4 · Thorns +3. Had Thorns? Draw.',
    fused: true,
    components: ['thornwick', 'briarPatch'],
  },
  frostDagger: {
    kind: 'frostDagger',
    name: 'Frost Dagger',
    element: 'tide',
    cost: 1,
    text: 'Hit 2, opener +3. Burn? Snuff. Else shield.',
    fused: true,
    components: ['glassDagger', 'frostSnare'],
  },
  // New verbs (round 38): draft-only kinds (in REWARD_KINDS, never in
  // the base 52). Dulling Mist is player-only in v1 — the rival draft
  // excludes it (main.js), like fusion — so no rival scoring branch.
  dullmist: {
    kind: 'dullmist',
    name: 'Dulling Mist',
    element: 'tide',
    cost: 1,
    text: 'Hit 1. Weaken: next hit −3. Max 2 stacks.',
  },
  emberTithe: {
    kind: 'emberTithe',
    name: 'Ember Tithe',
    element: 'flame',
    cost: 1,
    text: 'Hit 3 +2/self-Burn (max +6). You Burn 2.',
  },
  rainbowPrism: {
    kind: 'rainbowPrism',
    name: 'Rainbow Prism',
    element: 'grove',
    cost: 1,
    text: 'Hit 2 +2/element played (max +6).',
  },
  // Discard-as-cost (round 44): draft-only like the round-38 verbs.
  // Playing it discards another hand card; the hit is 3 + that card's
  // cost. The rival draft excludes it (main.js), so no rival scoring.
  emberCut: {
    kind: 'emberCut',
    name: 'Ember Cut',
    element: 'flame',
    cost: 1,
    text: 'Discard 1: hit 3 + its cost.',
  },
  // Discard-as-cost heal (round 62): the heal-axis mirror of Ember
  // Cut — armed like it, previewed per candidate as HEALS, never
  // guessed. Rival draft excludes it like Ember Cut (main.js).
  titheCut: {
    kind: 'titheCut',
    name: 'Tithe Cut',
    element: 'stone',
    cost: 1,
    text: 'Discard 1: heal 3 + its cost.',
  },
  // Desperate verb (round 45): draft-only kinds that empower at
  // HP ≤ 10 (isDesperate in engine.js, mirrored in preview). Rival
  // may draft and play them — preview carries the bonus openly.
  lastEmber: {
    kind: 'lastEmber',
    name: 'Last Ember',
    element: 'flame',
    cost: 1,
    text: 'Hit 3. Desperate: +4, Burn 3.',
  },
  lastTide: {
    kind: 'lastTide',
    name: 'Last Tide',
    element: 'tide',
    cost: 1,
    text: 'Heal 4, shield 2. Desperate: +3.',
  },
  // Delayed gifts (round 46): draft-only kinds whose amount freezes
  // at play time and lands at the start of your next turn, after the
  // burn tick and shield fade (beginTurn). Preview label NEXT.
  dawnseed: {
    kind: 'dawnseed',
    name: 'Dawnseed',
    element: 'grove',
    cost: 1,
    text: 'Start next turn: heal 5.',
  },
  dawnward: {
    kind: 'dawnward',
    name: 'Dawnward',
    element: 'stone',
    cost: 1,
    text: 'Start next turn: shield 5.',
  },
  // Round-48 expansions: a grove self-Burn payoff (shield axis) and a
  // delayed-damage gift (damage lands next turn, frozen at play).
  groveTithe: {
    kind: 'groveTithe',
    name: 'Grove Tithe',
    element: 'grove',
    cost: 1,
    text: 'Shield 4 +2/self-Burn (max +6). Burn 2.',
  },
  slowEmber: {
    kind: 'slowEmber',
    name: 'Slow Ember',
    element: 'flame',
    cost: 1,
    text: 'Start next turn: hit 6.',
  },
  // Echo verb (round 49): copies the damage of the first card played
  // this turn at half, applied raw through shield (no further
  // modifiers, no Thorns bite) — the preview reads the stored
  // damageDealt of that first record, so it is exact by construction.
  echoSigil: {
    kind: 'echoSigil',
    name: 'Echo Sigil',
    element: 'tide',
    cost: 1,
    text: 'Copy first played card: half damage.',
  },
  // Round-50 expansions: the tide self-Burn payoff (completes the
  // Tithe family) and a delayed-draw gift (draws land next turn).
  tideTithe: {
    kind: 'tideTithe',
    name: 'Tide Tithe',
    element: 'tide',
    cost: 1,
    text: 'Heal 3 +2/self-Burn (max +6). Burn 2.',
  },
  slowStudy: {
    kind: 'slowStudy',
    name: 'Slow Study',
    element: 'grove',
    cost: 1,
    text: 'Start next turn: draw 2.',
  },
  // Delayed energy (round 53): a 0-cost bank — its +1 energy lands
  // at the start of your next turn (pendingNext 'energy'), unlike
  // Gale Step's immediate energy. Preview label NEXT, exact by
  // construction; not upgradeable (a timing verb, not a payoff).
  bankedSpark: {
    kind: 'bankedSpark',
    name: 'Banked Spark',
    element: 'stone',
    cost: 0,
    text: 'Next turn: +1 energy.',
  },
  // Delayed status gifts (round 55): the pendingNext family gains
  // weak (foe) and thorns (self) — frozen at play, exact NEXT badges.
  slowChill: {
    kind: 'slowChill',
    name: 'Slow Chill',
    element: 'tide',
    cost: 1,
    text: 'Next turn: weaken foe.',
  },
  slowThorns: {
    kind: 'slowThorns',
    name: 'Slow Thorns',
    element: 'grove',
    cost: 1,
    text: 'Next turn: Thorns +2.',
  },
  // Frost-synergy mend (round 56): the tide heal whose shield half
  // only fires against a Weakened foe (secondary, unbadged — the
  // Tide Mend pattern). Not upgradeable (conditional secondary).
  chillMend: {
    kind: 'chillMend',
    name: 'Chill Mend',
    element: 'tide',
    cost: 1,
    text: 'Heal 4. Foe Weakened? Shield 2.',
  },
  // Delayed burn (round 57): completes the status side of the
  // pendingNext family — the foe gains Burning at your next turn.
  slowBurn: {
    kind: 'slowBurn',
    name: 'Slow Burn',
    element: 'flame',
    cost: 1,
    text: 'Next turn: foe Burn 2.',
  },
  // Discard-scaling heal (round 58): the heal-axis counterpart of
  // Ashen Archive — frozen discard count, upgradeable ✚ (pure heal).
  ashenMend: {
    kind: 'ashenMend',
    name: 'Ashen Mend',
    element: 'grove',
    cost: 1,
    text: 'Heal 2 +1/discard (max +6).',
  },
  // Fusion expansion (round 51): two further same-element recipes
  // (shop-only like all fusions; never in draft/recruit pools).
  veiledKindle: {
    kind: 'veiledKindle',
    name: 'Veiled Kindle',
    element: 'flame',
    cost: 1,
    text: 'Hit 4. Kindles next. Veils Flame +2.',
    fused: true,
    components: ['kindling', 'cinderVeil'],
  },
  heartwick: {
    kind: 'heartwick',
    name: 'Heartwick',
    element: 'grove',
    cost: 2,
    text: 'Hit 4 +2/Thorn. Shield 3, Thorns +2.',
    fused: true,
    components: ['thornwick', 'heartthorn'],
  },
  // Ninth fusion (round 54): Ember Snap's chain hit fused with Cinder
  // Waltz's late payoff — early it is a plain 3 (no Burn, so it never
  // strictly dominates Ember Snap), at 2+ played before it: +4, Burn 2.
  emberWaltz: {
    kind: 'emberWaltz',
    name: 'Ember Waltz',
    element: 'flame',
    cost: 1,
    text: 'Hit 3. Late (+2 played): +4, Burn 2.',
    fused: true,
    components: ['emberSnap', 'cinderWaltz'],
  },
  // Tenth fusion (round 60): Ember Snap's immediate hit fused with
  // Slow Burn's delayed gift — hit now, smoulder tomorrow. The burn
  // half is the unbadged secondary (Heartwick pattern).
  slowfireSigil: {
    kind: 'slowfireSigil',
    name: 'Slowfire Sigil',
    element: 'flame',
    cost: 1,
    text: 'Hit 3. Next turn: foe Burn 2.',
    fused: true,
    components: ['emberSnap', 'slowBurn'],
  },
  // Element-balance fusions (round 61): stone and tide each gain a
  // recipe — flame had five, stone had one.
  moltenWall: {
    kind: 'moltenWall',
    name: 'Molten Wall',
    element: 'stone',
    cost: 2,
    text: 'Shield 7 · Thorns +2. Chain +2.',
    fused: true,
    components: ['stoneGuard', 'moltenCore'],
  },
  tidalSyphon: {
    kind: 'tidalSyphon',
    name: 'Tidal Syphon',
    element: 'tide',
    cost: 1,
    text: 'Heal 4 · cleanse. Steal 2 shield.',
    fused: true,
    components: ['tideMend', 'frostSnare'],
  },
  // Grove-balance fusions (round 64): grove had two recipes while flame
  // had five. Dawnbriar freezes Dawnseed's heal exactly (NEXT badge,
  // ✚-upgradeable like it) and draws 1 now as the unbadged secondary
  // (Slowfire pattern reversed); Thornwake mirrors Slow Thorns'
  // frozen NEXT thorns and grows Thorns now. Fusion tax (a consumed
  // ingredient + the shop slot) is the established bargain — neither
  // strictly dominates an ingredient: Dawnbriar draws 1 where Grove
  // Bloom drew 2, Thornwake never draws where Briar Patch could.
  dawnbriar: {
    kind: 'dawnbriar',
    name: 'Dawnbriar',
    element: 'grove',
    cost: 1,
    text: 'Draw 1. Next turn: heal 5.',
    fused: true,
    components: ['groveBloom', 'dawnseed'],
  },
  thornwake: {
    kind: 'thornwake',
    name: 'Thornwake',
    element: 'grove',
    cost: 1,
    text: 'Thorns +2. Next turn: Thorns +2.',
    fused: true,
    components: ['briarPatch', 'slowThorns'],
  },
  // Exhaust-recycle verb (round 66): draft-only like Dulling Mist —
  // the rival draft excludes it (main.js), so no rival scoring.
  // Returns the NEWEST exhausted card (the physical card, upgrades
  // intact) to hand; with an empty exhaust pile it draws 1 instead,
  // so it is always playable and never needs a guessed preview
  // (no badge, like Rekindle). Exhaust semantics (round 66): within
  // a duel exhausted cards leave the deck/discard cycle for good
  // unless Rootcall (or a copy) returns them; between falls they
  // rejoin the collection (collectPlayerCards, main.js) — the run
  // save therefore needs no exhaust field.
  rootcall: {
    kind: 'rootcall',
    name: 'Rootcall',
    element: 'grove',
    cost: 1,
    text: 'Newest exhausted returns to hand. Else draw.',
  },
  // Retain verb (round 68): draft-only — the rival draft excludes
  // it (main.js), so no rival scoring. Playing it arms retainNext=2:
  // at this side's next beginTurn the first 2 hand cards survive
  // the discard step and a fresh draw lands behind them (engine
  // beginTurn). No badge (a timing verb like Banked Spark, never
  // upgradeable); the duel save carries retainNext with an old-save
  // default of 0.
  rootanchor: {
    kind: 'rootanchor',
    name: 'Rootanchor',
    element: 'grove',
    cost: 1,
    text: 'Retain 2 unplayed cards at next turn start.',
  },
  // Stone-balance fusion (round 70): stone had two recipes while
  // flame had five. Rune Anchor mirrors Rune Ward's conditional
  // preview exactly (HITS when the foe is shielded, +SHIELD when
  // not) one point hotter on both branches; not upgradeable like
  // its conditional parent. The fusion tax (the Anchorstone copy)
  // keeps it from strictly dominating either ingredient: against
  // Anchorstone it trades the with-Thorns shield rider for the
  // ward-breaking hit.
  runeAnchor: {
    kind: 'runeAnchor',
    name: 'Rune Anchor',
    element: 'stone',
    cost: 1,
    text: 'Shield 5. Foe shielded? Hit 3.',
    fused: true,
    components: ['runeWard', 'anchorstone'],
  },
  // Deck-top recycle verb (round 71): draft-only — the rival draft
  // excludes it (main.js), so no rival scoring. The NEWEST discard
  // card (physical card, flags intact) goes back on top of the deck
  // (drawCards pops the end, so appending is drawing next); with an
  // empty discard it draws 1 instead — always playable, never a
  // guessed preview (no badge, Rekindle/Rootcall pattern). Deck and
  // discard piles already ride the duel save; no new save field.
  reweave: {
    kind: 'reweave',
    name: 'Reweave',
    element: 'tide',
    cost: 1,
    text: 'Newest discard to your deck top. Else draw.',
  },
  // Exhaust-scaling verbs (round 72): draft-only kinds that cash in
  // the exhaust pile Rootcall can reclaim — the exhaust-axis mirror
  // of Ashen Archive/Ashen Mend (discard axis). The count freezes
  // before any mutation (preview reads the pile as-is; neither card
  // exhausts itself, so its own play never inflates the number).
  // Rival drafts and plays them too — preview carries the bonus
  // openly, so no rival-draft exclusion (unlike Rootcall).
  gravebloom: {
    kind: 'gravebloom',
    name: 'Gravebloom',
    element: 'grove',
    cost: 1,
    text: 'Hit 2 +1/exhausted (max +6).',
  },
  cairnMend: {
    kind: 'cairnMend',
    name: 'Cairn Mend',
    element: 'stone',
    cost: 1,
    text: 'Heal 2 +1/exhausted (max +6).',
  },
  // Deep-discard verb (round 75): draft-only — the rival draft
  // excludes it (main.js), so no rival scoring. Mirrors Reweave on
  // the hand axis: the OLDEST discard card except this one (it sits
  // newest on the pile) returns to hand; with no other discard it
  // draws 1 instead — always playable, never a guessed preview
  // (no badge, Rootcall pattern). Piles ride the duel save already.
  dredge: {
    kind: 'dredge',
    name: 'Dredge',
    element: 'grove',
    cost: 1,
    text: 'Oldest discard returns to hand. Else draw.',
  },
  // Shield-scaling strike (round 76): draft-only like Gravebloom;
  // the shield count freezes before the play (preview reads it
  // as-is, the Ward Lens shield lands after the freeze), so the
  // badge is exact. Rival drafts and plays it too.
  rampart: {
    kind: 'rampart',
    name: 'Rampart',
    element: 'stone',
    cost: 1,
    text: 'Hit 2 +1 per 2 shield (max +6).',
  },
  // Scry-lite verb (round 77): draft-only — the rival draft
  // excludes it (main.js), so no rival scoring. The deck top sinks
  // to the bottom, then 1 draws (the card under it): deck order
  // rides the duel save already, so no new save field. No badge.
  undertow: {
    kind: 'undertow',
    name: 'Undertow',
    element: 'tide',
    cost: 1,
    text: 'Top card sinks to deck bottom. Draw 1.',
  },
  // Variety shield (round 78): Rainbow Prism's shield-axis twin —
  // distinct elements played BEFORE it this turn (itself excluded,
  // slice in engine), frozen exactly like the Prism preview.
  // Rival drafts and plays it too.
  prismward: {
    kind: 'prismward',
    name: 'Prismward',
    element: 'stone',
    cost: 2,
    text: 'Shield 2 +2/element played (max +6).',
  },
  // Cost-attune verb (round 79): draft-only timing verb like
  // Kindling — arms ctx.attuned; the next non-Attune card this
  // turn costs 1 less (effectiveCost reads it live; playCard
  // consumes it unless the play was already free via Kindle or
  // Crown of Embers). No damage badge (costs are shown live on
  // every card). Rival drafts and plays it too.
  attune: {
    kind: 'attune',
    name: 'Attune',
    element: 'stone',
    cost: 0,
    text: 'Next card this turn costs 1 less.',
  },
  // Foe-burn feast (round 80): the heal-axis mirror of Witherbloom
  // — live foe burn read in preview and play alike (nothing here
  // removes foe burn first), upgradeable heal.
  // Thorn-wall shield (round 81): stands behind a grown briar —
  // shield 2 +1 per Thorn (max +4), frozen pre-play count.
  // Discard-axis shield (round 82): Ashen Mend's twin on the
  // shield axis — shield 2 +1 per discard (max +6), frozen
  // pre-play pile count.
  // Sun-axis shield (round 83): banked Sun Charge becomes a
  // wall — shield 2 +2 per charge, frozen pre-play charge.
  // Shield-axis heal (round 84): Rampart's mirror — heal 2 +1
  // per 2 shield (max +6), frozen pre-play shield count.
  // Foe-burn shield (round 85): Feastbloom's twin on the shield
  // axis — shield 2 +1 per foe Burning (max +4), read live
  // (nothing here removes foe Burning first).
  // Exhaust-axis draw (round 86): the pile becomes cards —
  // draw 1 +1 per exhausted (max +3), frozen pre-play count.
  cairnDraw: {
    kind: 'cairnDraw',
    name: 'Cairn Draw',
    element: 'stone',
    cost: 1,
    text: 'Draw 1 +1/exhausted (max +3).',
  },
  pyreWard: {
    kind: 'pyreWard',
    name: 'Pyre Ward',
    element: 'flame',
    cost: 1,
    text: 'Shield 2 +1/foe Burn (max +4).',
  },
  wardmend: {
    kind: 'wardmend',
    name: 'Wardmend',
    element: 'grove',
    cost: 1,
    text: 'Heal 2 +1 per 2 shield (max +6).',
  },
  sunward: {
    kind: 'sunward',
    name: 'Sunward',
    element: 'stone',
    cost: 1,
    text: 'Shield 2 +2/Sun charge.',
  },
  ashenWard: {
    kind: 'ashenWard',
    name: 'Ashen Ward',
    element: 'stone',
    cost: 1,
    text: 'Shield 2 +1/discard (max +6).',
  },
  bulwarkBloom: {
    kind: 'bulwarkBloom',
    name: 'Bulwark Bloom',
    element: 'grove',
    cost: 1,
    text: 'Shield 2 +1/Thorn (max +4).',
  },
  feastbloom: {
    kind: 'feastbloom',
    name: 'Feastbloom',
    element: 'grove',
    cost: 1,
    text: 'Heal 2 +1/foe Burn (max +4).',
  },
  // Element-balance fusions (round 73): tide and stone sat at three
  // recipes while flame had five. Galebreaker mirrors Wardbreaker's
  // preview exactly (the strip and the chain draw are its unbadged
  // secondaries, like Second Wind's draw); Soul Cairn mirrors Soul
  // Spark's shield preview (the exhaust-scaling heal is its unbadged
  // secondary, Tide Mend pattern) and exhausts like its parent. The
  // fusion tax (a consumed ingredient + the shop slot) keeps either
  // from strictly dominating an ingredient.
  galebreaker: {
    kind: 'galebreaker',
    name: 'Galebreaker',
    element: 'tide',
    cost: 2,
    text: 'Strip shield. Hit 3. Chain: draw 1.',
    fused: true,
    components: ['wardbreaker', 'galeStep'],
  },
  soulCairn: {
    kind: 'soulCairn',
    name: 'Soul Cairn',
    element: 'stone',
    cost: 1,
    text: 'Shield 3 · Sun +1. Heal 2 +1 per exhausted.',
    exhaust: true,
    fused: true,
    components: ['soulSpark', 'cairnMend'],
  },
};

// One sigil per card kind, drawn in the element colour: kinds of the same
// element stay told apart by silhouette, never by text alone. Strokes use
// currentColor (render sets the element colour on the svg).
export const CARD_ART = {
  kindling: '<path d="M21 44h6l-1-16h-4z"/><circle cx="24" cy="10" r="6"/><path d="M6 8l5 4M42 8l-5 4M24 1v4" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
  emberSnap: '<path d="M24 1l5 16 9-14-3 16 16-4-11 11 14 6-15 4 6 14-12-8-8 13-3-15-14 6 7-13L2 21l15-1z"/>',
  cinderWaltz: '<path d="M24 25c-1-9 7-15 14-12 8 3 9 13 2 18-6 4-14 1-15-6-1-6 5-10 10-8" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><circle cx="12" cy="12" r="3"/><circle cx="38" cy="36" r="3"/>',
  burstbloom: '<circle cx="24" cy="13" r="8"/><circle cx="13" cy="21" r="8"/><circle cx="35" cy="21" r="8"/><circle cx="17" cy="34" r="8"/><circle cx="31" cy="34" r="8"/><circle cx="24" cy="24" r="6" fill="#ffffff" opacity="0.85"/>',
  groveBloom: '<path d="M22 44h4V26h-4z"/><path d="M24 26C14 26 6 19 5 8c11 1 18 8 19 18z"/><path d="M24 20c9-1 17-8 19-18C33 3 25 10 24 20z"/>',
  rekindle: '<path d="M24 5a19 19 0 1 1-13 32" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"/><path d="M4 20l12 6-8 9z"/>',
  stoneGuard: '<path d="M24 3l16 6v15c0 11-7 17-16 21C17 41 10 35 10 24V9z"/><path d="M24 14l8 5v9l-8 6-8-6v-9z" fill="#ffffff" opacity="0.6"/>',
  tideMend: '<path d="M24 42C9 32 7 19 15 12c5-4 8-1 9 3 1-4 4-7 9-3 8 7 6 20-9 30z"/><path d="M20 23h8M24 19v8" stroke="#ffffff" stroke-width="3" stroke-linecap="round" fill="none"/>',
  counterwave: '<path d="M10 14c8-7 20-7 28 0" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"/><path d="M38 8v10H28z"/><path d="M6 32c6-7 12-7 18 0s12 7 18 0" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"/>',
  secondWind: '<path d="M6 18h22a7 7 0 1 0-7-7M4 30h30a7 7 0 1 1-7 7" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"/>',
  ashenPact: '<circle cx="24" cy="24" r="20"/><path d="M27 5l-6 15 10 5-7 18" fill="none" stroke="#ffffff" stroke-width="3"/>',
  wardbreaker: '<path d="M36 3L13 24l7 7L41 8z"/><path d="M11 29l8 8-4 6-9-7z"/><path d="M6 44l5-5 3 3-5 5z"/>',
  thornwick: '<path d="M8 42C16 30 28 20 42 8" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><path d="M20 30l-3-9 9 4zM30 20l-2-9 9 4zM14 38l-9-2 6 7z"/>',
  syphon: '<path d="M6 6h36l-13 16v14l-9 6V22z"/><circle cx="24" cy="18" r="4" fill="#ffffff"/>',
  witherBloom: '<path d="M24 44C24 32 24 22 30 12" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><circle cx="31" cy="10" r="7"/><path d="M18 34c-6-1-10-6-11-12 7 1 11 5 12 11z"/>',
  moltenCore: '<circle cx="24" cy="24" r="18"/><path d="M13 31c7 4 15 4 22 0M17 20c4 3 10 3 14 0" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/>',
  galeStep: '<path d="M6 20h22a8 8 0 1 0-8-8M8 32h26" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><path d="M34 26l9 6-10 3z"/>',
  briarPatch: '<path d="M6 38C18 28 30 19 42 10" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><path d="M16 30l-2-9 9 4zM27 21l-1-9 9 4zM37 13l0-9 7 6z"/>',
  cinderVeil: '<path d="M31 4a20 20 0 1 0 13 35A16 16 0 1 1 31 4z"/><circle cx="35" cy="10" r="3"/>',
  glassDagger: '<path d="M36 6L14 26l6 4 16-18z"/><path d="M12 28l8 2-4 8z"/><path d="M8 40l4-4 3 3-4 4z"/>',
  anchorstone: '<circle cx="24" cy="10" r="6"/><path d="M24 16v22M10 26h28M12 38c3 5 8 7 12 7s9-2 12-7" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>',
  runeWard: '<path d="M24 3l16 6v15c0 11-7 17-16 21C17 41 10 35 10 24V9z"/><path d="M17 19l5 5 9-9" fill="none" stroke="#ffffff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>',
  emberMoss: '<path d="M8 40c10-4 22-4 32 0" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><circle cx="16" cy="30" r="6"/><circle cx="26" cy="22" r="7"/><circle cx="36" cy="30" r="6"/>',
  galeBloom: '<circle cx="24" cy="18" r="8"/><path d="M24 26v18M24 34c-6-1-10-5-11-10 6 1 10 4 11 10zM24 30c6-1 10-5 11-10-6 1-10 4-11 10z" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/>',
  frostSnare: '<path d="M24 4v40M6 14l36 20M42 14L6 34" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/><circle cx="24" cy="24" r="5"/>',
  thornbloom: '<circle cx="24" cy="15" r="9"/><circle cx="24" cy="15" r="4" fill="#ffffff" opacity="0.7"/><path d="M24 24v20M19 35l-7-4 3 8zM29 31l7-4-3 8z" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>',
  phoenixSigil: '<circle cx="24" cy="39" r="5"/><path d="M24 34c-9-3-15-10-16-20l9 6c1-6 4-11 7-13 1 5 0 8 3 11l5-6c2 8-1 17-8 22z"/>',
  ashenArchive: '<path d="M9 38h28v6H9zM12 27h28v7H12zM15 16h28v7H15z"/><path d="M21 20h14M25 31h10" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" fill="none"/>',
  highwater: '<path d="M6 36c6-6 12-6 18 0s12 6 18 0M6 26c6-6 12-6 18 0s12 6 18 0M6 16c6-6 12-6 18 0s12 6 18 0" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/>',
  heartthorn: '<path d="M24 42C9 32 7 19 15 12c5-4 8-1 9 3 1-4 4-7 9-3 8 7 6 20-9 30z"/><path d="M13 7l6 6M35 7l-6 6M24 2v7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
  emberTide: '<path d="M6 34c6-6 12-6 18 0s12 6 18 0" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><path d="M24 6c3 7 10 10 10 17a10 10 0 1 1-20 0c0-6 4-9 6-12 1 3 2 5 4 6-1-3 0-7 0-11z"/>',
  soulSpark: '<path d="M24 4l16 9v18L24 41 8 31V13z" fill="none" stroke="currentColor" stroke-width="3.5"/><path d="M24 11l3 9 9 3-9 3-3 9-3-9-9-3 9-3z"/>',
  sunfallSigil: '<circle cx="24" cy="24" r="11"/><path d="M22 2h4l-1 11h-2zM22 35h4l-1 11h-2zM2 22h11l-2 4H2zM35 22h11l-2 4H35zM7 8l8 8-3 3-8-8zM33 29l8 8-3 3-8-8zM41 8l-8 8 3 3 8-8zM15 29l-8 8 3 3 8-8z"/>',
  kindledEmber: '<circle cx="24" cy="34" r="9"/><path d="M24 25c-2-9 3-17 11-21 1 7-2 11-6 13M24 25c3-7 9-11 16-11-1 8-6 13-13 14" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/>',
  ashPhoenix: '<path d="M24 40c-11-2-17-9-18-19l10 6c0-8 3-15 8-19 1 6 0 10 3 13l6-7c3 10-1 21-9 26z"/><path d="M8 44h32" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
  tidalRequital: '<path d="M24 6c5 9 13 15 13 24a13 13 0 1 1-26 0c0-9 8-15 13-24z"/><path d="M10 38c5-4 9-4 14 0s9 4 14 0" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/>',
  stonewallAnchor: '<path d="M24 3l16 6v15c0 11-7 17-16 21C17 41 10 35 10 24V9z"/><path d="M15 30h18M24 14v16" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/>',
  briarwick: '<circle cx="24" cy="18" r="9"/><path d="M24 27v15M24 34c-7-1-12-6-13-12 7 1 12 5 13 12zM24 30c7-1 12-6 13-12-7 1-12 5-13 12z" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>',
  frostDagger: '<path d="M38 4L16 24l5 5L38 10z"/><path d="M14 26l8 2-4 8zM6 40l4-4M10 44l4-8" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>',
  dullmist: '<path d="M6 18c6-6 12-6 18 0s12 6 18 0M6 28c6-6 12-6 18 0s12 6 18 0M6 38c6-6 12-6 18 0s12 6 18 0" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/><circle cx="36" cy="10" r="4"/>',
  emberTithe: '<circle cx="24" cy="24" r="15"/><path d="M24 15c2 5 7 7 7 12a7 7 0 1 1-14 0c0-3 2-5 3-6 0 2 1 3 2 4-1-3 0-7 2-10z"/>',
  rainbowPrism: '<path d="M24 6l14 30H10z" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linejoin="round"/><path d="M20 20l14 6M17 28l16 5" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>',
  emberCut: '<path d="M14 10l26 26M40 10L14 36" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/><circle cx="11" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="3"/><circle cx="11" cy="34" r="4" fill="none" stroke="currentColor" stroke-width="3"/>',
  titheCut: '<path d="M24 42C14 35 11 27 16 21c3-4 6-3 8 0 2-3 5-4 8 0 5 6 2 14-8 21z"/><path d="M8 8l8 8M40 8l-8 8" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
  lastEmber: '<path d="M24 42c-7-5-10-11-8-18 4 0 5-3 6-7 4 3 9 8 9 13a8 8 0 0 1-7 12z"/><path d="M10 38c4 5 24 5 28 0" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
  lastTide: '<path d="M24 4c6 10 15 16 15 26a15 15 0 1 1-30 0c0-10 9-16 15-26z"/><path d="M18 20h12M17 28h14" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
  dawnseed: '<path d="M24 42V24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/><path d="M24 26c-8 0-13-5-13-13 8 0 13 5 13 13zM24 20c0-8 5-13 13-13 0 8-5 13-13 13z"/><circle cx="24" cy="10" r="3"/>',
  dawnward: '<path d="M24 3l16 6v15c0 11-7 17-16 21C17 41 10 35 10 24V9z"/><path d="M24 14v14M17 21h14" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
  groveTithe: '<path d="M24 4l5 13 13 5-13 5-5 13-5-13-13-5 13-5z"/><path d="M24 16v16M16 24h16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>',
  slowEmber: '<circle cx="24" cy="24" r="15" fill="none" stroke="currentColor" stroke-width="3.5"/><path d="M24 13v11l8 5" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/>',
  echoSigil: '<circle cx="19" cy="24" r="11" fill="none" stroke="currentColor" stroke-width="3.5"/><circle cx="30" cy="24" r="11" fill="none" stroke="currentColor" stroke-width="3.5"/>',
  tideTithe: '<path d="M24 4c6 10 15 16 15 26a15 15 0 1 1-30 0c0-10 9-16 15-26z"/><path d="M18 26c2 4 4 5 6 5s4-1 6-5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
  slowStudy: '<path d="M12 6h24v30l-6-4-6 4-6-4-6 4z"/><path d="M18 16h12M18 23h12" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
  veiledKindle: '<path d="M24 42c-7-5-10-11-8-18 4 0 5-3 6-7 4 3 9 8 9 13a8 8 0 0 1-7 12z"/><path d="M8 44h32" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
  heartwick: '<circle cx="24" cy="18" r="9"/><path d="M24 27v15M24 34c-7-1-12-6-13-12 7 1 12 5 13 12zM24 30c7-1 12-6 13-12-7 1-12 5-13 12z" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
  bankedSpark: '<circle cx="24" cy="24" r="15" fill="none" stroke="currentColor" stroke-width="3.5"/><path d="M26 11l-6 14h5l-3 12 10-15h-5l3-11z"/>',
  emberWaltz: '<path d="M24 42c-10-2-16-9-16-18 0-7 4-13 10-16-1 5 1 8 4 10 2-4 6-6 10-6-1 5 3 7 6 11 2 4 1 8-1 12-3 5-8 7-13 7z"/>',
  slowChill: '<path d="M24 4v8M24 36v8M4 24h8M36 24h8M10 10l6 6M38 10l-6 6M10 38l6-6M38 38l-6-6" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><circle cx="24" cy="24" r="5"/>',
  slowThorns: '<path d="M8 38C18 28 30 19 42 10" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><path d="M17 29l-2-9 9 4zM28 20l-1-9 9 4z"/><circle cx="36" cy="34" r="6" fill="none" stroke="currentColor" stroke-width="3"/>',
  chillMend: '<path d="M24 42C9 32 7 19 15 12c5-4 8-1 9 3 1-4 4-7 9-3 8 7 6 20-9 30z"/><path d="M14 14l4 4M34 14l-4 4" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/>',
  slowBurn: '<circle cx="24" cy="24" r="15" fill="none" stroke="currentColor" stroke-width="3.5"/><path d="M24 13v11l8 5" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/><path d="M18 31c2 3 4 4 6 4s4-1 6-4" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
  ashenMend: '<path d="M24 40C12 32 9 22 15 15c4-4 7-2 9 2 2-4 5-6 9-2 6 7 3 17-9 25z"/><path d="M8 44h32" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
  slowfireSigil: '<circle cx="24" cy="24" r="16" fill="none" stroke="currentColor" stroke-width="3.5"/><path d="M24 12l3 8 8 1-6 5 2 8-7-4-7 4 2-8-6-5 8-1z"/>',
  moltenWall: '<path d="M24 3l16 6v15c0 11-7 17-16 21C17 41 10 35 10 24V9z"/><path d="M19 31c3-5 4-10 2-15 5 3 7 7 6 12-1 4-4 6-8 3z" fill="#ffffff" opacity="0.7"/>',
  tidalSyphon: '<path d="M24 44C9 34 7 21 15 14c5-4 8-1 9 3 1-4 4-7 9-3 8 7 6 20-9 30z"/><path d="M10 10h28M14 4h20" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/>',
  dawnbriar: '<path d="M24 42V24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/><path d="M24 26C16 26 11 21 11 13c8 0 13 5 13 13zM24 20c0-8 5-13 13-13 0 8-5 13-13 13z"/><path d="M8 44h32" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
  thornwake: '<path d="M8 42C18 32 30 22 42 12" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><path d="M17 33l-2-9 9 4zM28 24l-1-9 9 4z"/><circle cx="24" cy="14" r="5" fill="#ffffff" opacity="0.85"/>',
  rootcall: '<path d="M24 42V20" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/><path d="M24 22c-8-2-12-8-12-16 8 1 12 7 12 16zM24 18c0-8 4-14 12-15-1 8-5 13-12 15z"/><path d="M24 42c-6-1-10-5-11-9M24 42c6-1 10-5 11-9" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
  rootanchor: '<circle cx="24" cy="12" r="6" fill="none" stroke="currentColor" stroke-width="3.5"/><path d="M24 18v14M14 26h20M24 32c-4 4-9 5-13 3M24 32c4 4 9 5 13 3" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/>',
  runeAnchor: '<path d="M24 3l16 6v15c0 11-7 17-16 21C17 41 10 35 10 24V9z"/><circle cx="24" cy="18" r="5" fill="none" stroke="#ffffff" stroke-width="3"/><path d="M24 23v12M15 29h18" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/>',
  reweave: '<path d="M8 30a16 16 0 1 1 5 12" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/><path d="M7 20l2 11 10-5z"/><path d="M16 38c5-4 11-4 16 0" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
  gravebloom: '<circle cx="24" cy="15" r="7" fill="none" stroke="currentColor" stroke-width="3.5"/><path d="M24 22v12M12 42h24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/><path d="M16 34h16M19 28h10" fill="none" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round"/>',
  cairnMend: '<path d="M10 42h28M13 34h22M17 26h14" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/><path d="M24 8v10M19 13h10" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/>',
  galebreaker: '<path d="M6 22h24a8 8 0 1 0-8-8M6 34h18" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/><path d="M36 8l10 12-4 12-8-4z"/>',
  soulCairn: '<circle cx="24" cy="12" r="5" fill="none" stroke="currentColor" stroke-width="3"/><path d="M12 42h24M15 34h18M18 26h12" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/>',
  dredge: '<path d="M8 12h32M14 12v14a10 10 0 0 0 20 0V12" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/><path d="M18 36h12" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/>',
  rampart: '<path d="M6 40h36M10 40V22l3-5 3 5v18M20 40V22l3-5 3 5v18M30 40V22l3-5 3 5v18" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/>',
  undertow: '<path d="M14 8a16 16 0 1 1-5 12" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/><path d="M6 12l2 10 10-4z"/><path d="M20 40h18" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/>',
  prismward: '<path d="M24 6l14 30H10z" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linejoin="round"/><path d="M24 14v14" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/>',
  attune: '<circle cx="24" cy="24" r="10" fill="none" stroke="currentColor" stroke-width="3.5"/><circle cx="24" cy="24" r="3" fill="#ffffff"/><path d="M24 6v6M24 36v6M6 24h6M36 24h6" stroke="currentColor" stroke-width="3" stroke-linecap="round" fill="none"/>',
  feastbloom: '<circle cx="24" cy="17" r="6" fill="none" stroke="currentColor" stroke-width="3.5"/><path d="M24 42c-3-6-8-9-12-9 2-3 6-5 12-4 6-1 10 1 12 4-4 0-9 3-12 9z"/>',
  bulwarkBloom: '<path d="M24 4l15 6v14c0 10-6 16-15 20C15 40 9 34 9 24V10z" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linejoin="round"/><path d="M17 34C22 27 28 21 34 15" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="M22 28l-1-6 6 3zM28 22l0-6 5 3z" fill="#ffffff"/>',
  ashenWard: '<path d="M24 4l15 6v14c0 10-6 16-15 20C15 40 9 34 9 24V10z" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linejoin="round"/><path d="M15 38c3-5 6-7 9-7s6 2 9 7z" fill="currentColor"/><circle cx="20" cy="24" r="2" fill="#ffffff"/><circle cx="28" cy="24" r="2" fill="#ffffff"/><circle cx="24" cy="29" r="2" fill="#ffffff"/>',
  sunward: '<circle cx="24" cy="24" r="8" fill="none" stroke="currentColor" stroke-width="3.5"/><path d="M24 4v8M24 36v8M4 24h8M36 24h8M10 10l6 6M32 32l6 6M38 10l-6 6M16 32l-6 6" stroke="currentColor" stroke-width="3" stroke-linecap="round" fill="none"/><circle cx="24" cy="24" r="3" fill="#ffffff"/>',
  wardmend: '<path d="M24 4l15 6v14c0 10-6 16-15 20C15 40 9 34 9 24V10z" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linejoin="round"/><path d="M24 15v16M16 23h16" stroke="#ffffff" stroke-width="3.5" stroke-linecap="round"/>',
  pyreWard: '<path d="M24 4l15 6v14c0 10-6 16-15 20C15 40 9 34 9 24V10z" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linejoin="round"/><path d="M24 34c-3-3-5-5-5-8 0-2 1-3 2-4 1 1 1 2 2 3 0-2 1-4 2-5 2 2 4 4 4 7 0 3-2 5-5 7z" fill="#ffffff"/>',
  cairnDraw: '<path d="M12 42h24l-3-7H15zM16 34h16l-2-6H18z" fill="currentColor"/><path d="M24 4v10M19 11l5 6 5-6" stroke="currentColor" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M24 20v6M20 23l4 4 4-4" stroke="#ffffff" stroke-width="2.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
};

const DECK_COUNTS = {
  kindling: 2,
  emberSnap: 2,
  burstbloom: 2,
  cinderWaltz: 2,
  groveBloom: 2,
  rekindle: 1,
  stoneGuard: 2,
  tideMend: 2,
  counterwave: 1,
  ashenPact: 1,
  wardbreaker: 1,
  thornwick: 2,
  syphon: 1,
  witherBloom: 2,
  moltenCore: 1,
  galeStep: 2,
  briarPatch: 2,
  cinderVeil: 2,
  glassDagger: 2,
  anchorstone: 2,
  runeWard: 2,
  emberMoss: 2,
  galeBloom: 1,
  frostSnare: 1,
  thornbloom: 2,
  phoenixSigil: 2,
  ashenArchive: 2,
  highwater: 2,
  heartthorn: 2,
  emberTide: 1,
  soulSpark: 1,
};

// Between ladder falls the table offers one service. Render builds the
// buttons; main.js applies the pick to the carry-over.
export const SHOP_SERVICES = {
  mend: {
    id: 'mend',
    name: 'Mend',
    text: 'Heal 12 HP before the next fall (on top of the 60% mend).',
    icon: '<path d="M20 6h8v14h14v8H28v14h-8V28H6v-8h14z"/>',
  },
  recruit: {
    id: 'recruit',
    name: 'Recruit',
    text: 'Add a random foil card to your deck.',
    icon: '<path d="M14 6h20v28H14z"/><path d="M20 34h14v8H20z" opacity="0.65"/><path d="M24 16v10M19 21h10" stroke="#ffffff" stroke-width="3" fill="none" stroke-linecap="round"/>',
  },
  relic: {
    id: 'relic',
    name: 'Relic',
    text: 'Take a random relic you do not yet hold.',
    icon: '<path d="M24 4l14 14-14 26L10 18z"/><path d="M10 18h28M24 4l-6 14 6 26 6-26z" fill="none" stroke="#ffffff" stroke-width="2.5"/>',
  },
  prune: {
    id: 'prune',
    name: 'Prune',
    text: 'Remove one card of your choice from your deck.',
    icon: '<path d="M12 8l16 16M36 8L20 24" fill="none" stroke="#ffffff" stroke-width="4" stroke-linecap="round"/><circle cx="12" cy="34" r="6"/><circle cx="36" cy="34" r="6"/>',
  },
  fuse: {
    id: 'fuse',
    name: 'Fuse',
    text: 'Merge two same-element cards into one stronger fused card. Your deck shrinks by one — concentration over breadth.',
    icon: '<path d="M24 4l5 15 15 5-15 5-5 15-5-15-15-5 15-5z"/><path d="M14 40l3 9M34 40l-3 9M40 14l8-6M8 44l8-6" fill="none" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round"/>',
  },
  upgrade: {
    id: 'upgrade',
    name: 'Upgrade ▲◆✚',
    text: '▲ strike +1 hit · ◆ shield +1 · ✚ heal +1. Foil copies first.',
    icon: '<path d="M24 4l10 16H27v24H21V20H14z"/>',
  },
};

// Upgradeable strike kinds (round 41): the shop marks one copy ▲ and
// its hits gain +1 through the dealDamage upBonus (preview wrapper
// mirrors it).
export const UPGRADEABLE_KINDS = [
  'emberSnap', 'phoenixSigil', 'ashenArchive', 'burstbloom', 'cinderWaltz',
  'wardbreaker', 'highwater', 'emberTide', 'witherBloom', 'thornbloom',
  'heartthorn', 'glassDagger', 'galeBloom', 'dullmist', 'emberTithe',
  'rainbowPrism', 'kindledEmber', 'ashPhoenix', 'frostDagger', 'emberCut', 'lastEmber', 'slowEmber', 'veiledKindle', 'heartwick', 'emberWaltz', 'slowfireSigil', 'gravebloom', 'galebreaker', 'rampart',
];

// Upgradeable shield/heal kinds (round 43): ◆ shield +1 through the
// gainShield upBonus, ✚ heal +1 through the healSide upBonus. Only
// pure primary-effect kinds qualify — conditional cards (counterwave,
// runeWard, frostSnare) and the multi-effect tidalRequital stay out
// so the shown preview number is exactly the upgraded effect.
export const SHIELD_UPGRADEABLE_KINDS = [
  'soulSpark', 'cinderVeil', 'stoneGuard', 'thornwick', 'moltenCore', 'prismward', 'bulwarkBloom', 'ashenWard', 'sunward', 'pyreWard',
  'anchorstone', 'stonewallAnchor', 'briarwick', 'dawnward', 'groveTithe', 'moltenWall',
];

export const HEAL_UPGRADEABLE_KINDS = [
  'tideMend', 'secondWind', 'emberMoss', 'lastTide', 'dawnseed', 'tideTithe', 'ashenMend', 'titheCut', 'dawnbriar', 'cairnMend', 'feastbloom', 'wardmend',
];

export function upgradeSymbolForKind(kind) {
  if (UPGRADEABLE_KINDS.includes(kind)) return '▲';
  if (SHIELD_UPGRADEABLE_KINDS.includes(kind)) return '◆';
  if (HEAL_UPGRADEABLE_KINDS.includes(kind)) return '✚';
  return '';
}

export function isUpgradeableKind(kind) {
  return upgradeSymbolForKind(kind) !== '';
}

// Upgrade picker rows: eligible kinds holding at least one copy not
// yet at the level the shop would grant — plain copies upgrade to
// level 1 (up), level-1 copies to level 2 (up2, round 51). `level`
// is the level a pick would grant (1 when any plain copy exists).
export function upgradeOptionsForDeck(cards) {
  const byKind = new Map();
  for (const card of cards) {
    if (!isUpgradeableKind(card.kind) || (card.up && card.up2)) continue;
    const entry = byKind.get(card.kind) || { kind: card.kind, count: 0, symbol: upgradeSymbolForKind(card.kind), level: 1, hasPlain: false };
    entry.count += 1;
    if (!card.up) entry.hasPlain = true;
    byKind.set(card.kind, entry);
  }
  for (const entry of byKind.values()) entry.level = entry.hasPlain ? 1 : 2;
  return [...byKind.values()].sort((a, b) => (CARD_LIBRARY[a.kind].name < CARD_LIBRARY[b.kind].name ? -1 : 1));
}

// Distinct kinds in a card list with counts, name-sorted: feeds the
// between-falls Prune picker (render shows it, main applies the removal).
export function deckKindCounts(cards) {
  const counts = new Map();
  for (const card of cards) counts.set(card.kind, (counts.get(card.kind) || 0) + 1);
  return [...counts.entries()]
    .map(([kind, count]) => ({ kind, count }))
    .sort((a, b) => (CARD_LIBRARY[a.kind].name < CARD_LIBRARY[b.kind].name ? -1 : 1));
}

// Relics: passive table-sparks drafted every second round (both duelists).
// The engine reads them through hasRelic(); render shows the pick screen.
export const RELIC_LIBRARY = {
  emberCharm: {
    id: 'emberCharm',
    name: 'Ember Charm',
    text: 'Kindled hits land +1 harder.',
    icon: '<path d="M24 4c3 9 14 13 14 24a14 14 0 1 1-28 0c0-9 5-13 9-18 1 5 3 8 6 9-1-6 0-11-1-15z"/>',
  },
  stoneHeart: {
    id: 'stoneHeart',
    name: 'Stone Heart',
    text: 'Every shield gain is +2 stronger.',
    icon: '<path d="M24 3l16 6v15c0 11-7 17-16 21C17 41 10 35 10 24V9z"/>',
  },
  tidePearl: {
    id: 'tidePearl',
    name: 'Tide Pearl',
    text: 'Healing restores +2 more.',
    icon: '<path d="M24 4c6 10 15 16 15 26a15 15 0 1 1-30 0c0-10 9-16 15-26z"/>',
  },
  thornCrown: {
    id: 'thornCrown',
    name: 'Thorn Crown',
    text: 'Your Thorns grow +1 stronger.',
    icon: '<path d="M6 36l3-19 9 9 6-14 6 14 9-9 3 19z"/><path d="M6 40h36v5H6z"/>',
  },
  ashVial: {
    id: 'ashVial',
    name: 'Ash Vial',
    text: 'Burning you inflict deals +1 damage each tick.',
    icon: '<path d="M18 6h12v5l-2 2v6l10 17a5 5 0 0 1-4 7H14a5 5 0 0 1-4-7l10-17v-6l-2-2z"/><path d="M17 33h14" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round"/>',
  },
  wardLens: {
    id: 'wardLens',
    name: 'Ward Lens',
    text: 'Playing a card with element advantage grants +1 shield.',
    icon: '<circle cx="24" cy="24" r="16" fill="none" stroke="currentColor" stroke-width="4"/><path d="M24 12l9 6v12l-9 6-9-6V18z"/>',
  },
  mirrorCharm: {
    id: 'mirrorCharm',
    name: 'Mirror Charm',
    text: 'Your reflections deal +2 more.',
    icon: '<circle cx="24" cy="24" r="15" fill="none" stroke="currentColor" stroke-width="3.5"/><path d="M31 8l6 12M17 8L11 20" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
  },
  // Boss relics (round 33): drafted only after beating a loop boss,
  // never from the normal every-second-round relic draft or the shop.
  dawnFlask: {
    id: 'dawnFlask',
    name: 'Dawn Flask',
    text: 'Chain plays charge Sun Charge +2 instead of +1.',
    icon: '<path d="M18 6h12v5l-2 2v6l10 17a5 5 0 0 1-4 7H14a5 5 0 0 1-4-7l10-17v-6l-2-2z"/><circle cx="24" cy="30" r="5" fill="#ffffff"/>',
  },
  ashenLedger: {
    id: 'ashenLedger',
    name: 'Ledger of Ash',
    text: 'Ashen Archive and Ash Phoenix deal +1 per 3 cards in your discard.',
    icon: '<path d="M10 6h26v6H10zM13 18h26v6H13zM16 30h26v6H16z"/>',
  },
  briarHeart: {
    id: 'briarHeart',
    name: 'Briar Heart',
    text: 'Your Thorns bite +2 harder.',
    icon: '<path d="M24 42C9 32 7 19 15 12c5-4 8-1 9 3 1-4 4-7 9-3 8 7 6 20-9 30z"/><path d="M14 8l5 5M34 8l-5 5M24 4v6" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/>',
  },
  crownOfEmbers: {
    id: 'crownOfEmbers',
    name: 'Crown of Embers',
    text: 'Your first card each duel costs 0.',
    icon: '<path d="M24 6l5 12 12-4-6 12H17l-6-12 12 4z"/><path d="M12 36h24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
  },
  glassTable: {
    id: 'glassTable',
    name: 'Glass Table',
    text: 'Loop mutator: your hits deal +1, but your healing is halved.',
    icon: '<path d="M24 4l14 14-14 26L10 18z"/><path d="M10 18h28M24 4l-6 14 6 26 6-26" fill="none" stroke="#ffffff" stroke-width="2.5"/>',
  },
  emberDebt: {
    id: 'emberDebt',
    name: 'Ember Debt',
    text: 'Loop mutator: +1 energy each turn, but you gain Burning 1 at turn start.',
    icon: '<circle cx="24" cy="24" r="15"/><path d="M24 15c2 5 7 7 7 12a7 7 0 1 1-14 0c0-3 2-5 3-6 0 2 1 3 2 4-1-3 0-7 2-10z"/>',
  },
  ironTithe: {
    id: 'ironTithe',
    name: 'Iron Tithe',
    text: 'Loop mutator: +1 energy each turn, but your shield gains are 2 less.',
    icon: '<path d="M24 3l16 6v15c0 11-7 17-16 21C17 41 10 35 10 24V9z"/><path d="M18 30l12-12M30 30L18 18" stroke="#ffffff" stroke-width="3" stroke-linecap="round" fill="none"/>',
  },
  sunTithe: {
    id: 'sunTithe',
    name: 'Sun Tithe',
    text: 'Loop mutator: +1 energy each turn, but Sun Charge fades 1.',
    icon: '<circle cx="24" cy="24" r="9"/><path d="M24 4v6M24 38v6M4 24h6M38 24h6M10 10l4 4M34 34l4 4M38 10l-4 4M14 34l-4 4" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
  },
  // Normal-pool relic (round 53): a card-specific lens like Ledger of
  // Ash — Thornbloom/Heartthorn previews and plays both add +2.
  briarLens: {
    id: 'briarLens',
    name: 'Briar Lens',
    text: 'Thornbloom and Heartthorn deal +2.',
    icon: '<circle cx="24" cy="24" r="14" fill="none" stroke="currentColor" stroke-width="3.5"/><path d="M24 15v18M15 24h18" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
  },
  // Fifth loop mutator (round 53): the gentle Iron Tithe — shield
  // gains −1 after Iron Tithe's −2, before the upgrade ◆ bonus.
  paleTithe: {
    id: 'paleTithe',
    name: 'Pale Tithe',
    text: 'Loop mutator: +1 energy each turn, but your shield gains are 1 less.',
    icon: '<path d="M24 3l16 6v15c0 11-7 17-16 21C17 41 10 35 10 24V9z"/><path d="M24 12v20" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/>',
  },
  // Fifth boss relic (round 65): the shield-axis counterpart of Stone
  // Heart — every shield gain +1, mirrored in preview at the exact
  // Stone Heart position (shieldRelicBonus in the bases, gainShield
  // centrally, Dawnward's frozen amount) before Rune/Tithe cuts.
  bulwarkHeart: {
    id: 'bulwarkHeart',
    name: 'Bulwark Heart',
    text: 'Every shield gain is +1 stronger.',
    icon: '<path d="M24 3l16 6v15c0 11-7 17-16 21C17 41 10 35 10 24V9z"/><path d="M24 33c-5-4-7-6-7-9 0-2 1-3 3-3 1 0 3 1 4 3 1-2 3-3 4-3 2 0 3 1 3 3 0 3-2 5-7 9z" fill="#ffffff"/>',
  },
  // Normal-pool relic (round 61): the discard-scaling counterpart of
  // Briar Lens — Ashen Archive/Ash Phoenix previews and plays add +2.
  ashLens: {
    id: 'ashLens',
    name: 'Ash Lens',
    text: 'Ashen Archive and Ash Phoenix deal +2.',
    icon: '<path d="M9 38h28v6H9zM12 27h28v7H12zM15 16h28v7H15z"/><circle cx="24" cy="24" r="4" fill="#ffffff"/>',
  },
  // Normal-pool relic (round 67): a deeper opening draw — preview-
  // safe because every badge reads the live hand (beginTurn draws
  // 4 + this bonus for the holder, rival included).
  deepWell: {
    id: 'deepWell',
    name: 'Deep Well',
    text: 'Your opening draw each turn is +1 card.',
    icon: '<circle cx="24" cy="24" r="17" fill="none" stroke="currentColor" stroke-width="3.5"/><circle cx="24" cy="24" r="9" fill="none" stroke="currentColor" stroke-width="3"/><circle cx="24" cy="24" r="3" fill="#ffffff"/>',
  },
  // Normal-pool relic (round 71): first-card discount in
  // effectiveCost (the Crown of Embers position, every turn) —
  // costs are read live everywhere, so previews stay exact.
  openerCharm: {
    id: 'openerCharm',
    name: "Opener's Charm",
    text: 'Your first card each turn costs 1 less.',
    icon: '<path d="M24 4l16 10v20L24 44 8 34V14z" fill="none" stroke="currentColor" stroke-width="3.5"/><path d="M24 14v20M16 24h16" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
  },
  // Sixth boss relic (round 68): charge gains run +1 hotter —
  // applied centrally in grantSunCharge (engine), preview-safe
  // because no badge reads charge gains (only the 3/3 readiness).
  sunheart: {
    id: 'sunheart',
    name: 'Sunheart',
    text: 'Sun Charge gains charge +1 faster.',
    icon: '<circle cx="24" cy="24" r="10"/><path d="M24 4v6M24 38v6M4 24h6M38 24h6M10 10l4 4M34 34l4 4M38 10l-4 4M14 34l-4 4" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><circle cx="24" cy="24" r="4" fill="#ffffff"/>',
  },
  // Seventh boss relic (round 71): the Ferryman's Rest seat as a
  // relic — heals +2 while HP ≤15, at the exact Ferryman position
  // in healSide / preview wrapper (after Pearl, before upgrade).
  // Delayed NEXT heals keep their documented no-seat-bonus rule.
  ferryheart: {
    id: 'ferryheart',
    name: 'Ferryheart',
    text: 'Healing restores +2 more while your HP is 15 or less.',
    icon: '<path d="M24 42C9 32 7 19 15 12c5-4 8-1 9 3 1-4 4-7 9-3 8 7 6 20-9 30z"/><path d="M10 40c5-3 9-3 14 0s9 3 14 0" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/>',
  },
  // Eighth boss relic (round 75): chain plays shield +1 at the
  // Ward Lens position (playCard chain block, gainShield) —
  // unbadged, so previews stay exact by construction.
  chainheart: {
    id: 'chainheart',
    name: 'Chainheart',
    text: 'Chain plays grant +1 shield.',
    icon: '<path d="M15 18a5 5 0 0 1 7-7l2 2a5 5 0 0 1 0 7l-1 1M33 30a5 5 0 0 1-7 7l-2-2a5 5 0 0 1 0-7l1-1" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/><path d="M19 19l10 10" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/>',
  },
  // Ninth boss relic (round 78): opening shield +2, granted by
  // main.js next to Spark Resonance / level shield at duel start
  // — preview-safe (no badge reads starting shield).
  wardheart: {
    id: 'wardheart',
    name: 'Wardheart',
    text: 'Begin each duel with +2 shield.',
    icon: '<path d="M24 3l16 6v15c0 11-7 17-16 21C17 41 10 35 10 24V9z"/><path d="M24 42C9 32 7 19 15 12c5-4 8-1 9 3 1-4 4-7 9-3 8 7 6 20-9 30z" fill="#ffffff" opacity="0.85"/>',
  },
  // Tenth boss relic (round 80): kindled hits +1 harder still —
  // applied centrally in kindlePower (preview bases and plays
  // both read it), stacking with Ember Charm's +1.
  // Eleventh boss relic (round 81): every Flame hit +1 harder —
  // central in dealDamage (preview HITS/NEXT wrappers + the
  // Slow Ember freeze mirror the same position).
  // Twelfth boss relic (round 82): Tide healing +1 more —
  // central in healSide after Pearl (preview HEALS wrapper
  // mirrors it; delayed NEXT heals are grove-only, untouched).
  // Thirteenth boss relic (round 84): Grove hits +1 harder —
  // central in dealDamage (preview HITS wrapper mirrors it;
  // delayed grove damage does not exist, so no freeze site).
  // Fourteenth boss relic (round 85): Stone hits +1 harder —
  // central in dealDamage (preview HITS wrapper mirrors it;
  // delayed stone damage does not exist, so no freeze site).
  runheart: {
    id: 'runheart',
    name: 'Runheart',
    text: 'Stone hits land +1 harder.',
    icon: '<path d="M24 42C9 32 7 19 15 12c5-4 8-1 9 3 1-4 4-7 9-3 8 7 6 20-9 30z"/><path d="M14 12l10-8 10 8-4 6H18z" fill="#ffffff" opacity="0.85"/>',
  },
  groveheart: {
    id: 'groveheart',
    name: 'Groveheart',
    text: 'Grove hits land +1 harder.',
    icon: '<path d="M24 42C9 32 7 19 15 12c5-4 8-1 9 3 1-4 4-7 9-3 8 7 6 20-9 30z"/><path d="M24 40V16M24 22c-4 0-7-2-8-6 4 0 7 2 8 6zM24 28c4 0 7-2 8-6-4 0-7 2-8 6z" fill="#ffffff" opacity="0.85"/>',
  },
  tideheart: {
    id: 'tideheart',
    name: 'Tideheart',
    text: 'Tide healing restores +1 more.',
    icon: '<path d="M24 42C9 32 7 19 15 12c5-4 8-1 9 3 1-4 4-7 9-3 8 7 6 20-9 30z"/><path d="M12 30c4-3 8-3 12 0s8 3 12 0" fill="none" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" opacity="0.85"/>',
  },
  flamheart: {
    id: 'flamheart',
    name: 'Flamheart',
    text: 'Flame hits land +1 harder.',
    icon: '<path d="M24 4c3 9 14 13 14 24a14 14 0 1 1-28 0c0-9 5-13 9-18 1 5 3 8 6 9-1-6 0-11-1-15z"/><path d="M24 44C16 37 13 31 18 25c2-2 4-2 6 0 2-2 4-2 6 0 5 6 2 12-6 19z" fill="#ffffff" opacity="0.85"/>',
  },
  emberheart: {
    id: 'emberheart',
    name: 'Emberheart',
    text: 'Kindled hits land +1 harder still.',
    icon: '<path d="M24 4c3 9 14 13 14 24a14 14 0 1 1-28 0c0-9 5-13 9-18 1 5 3 8 6 9-1-6 0-11-1-15z"/><path d="M24 42C19 38 17 36 17 33c0-2 1-3 3-3 1 0 3 1 4 3 1-2 3-3 4-3 2 0 3 1 3 3 0 3-2 5-7 9z" fill="#ffffff" opacity="0.85"/>',
  },
  // Sixth loop mutator (round 67): +1 energy like its kin; the bite
  // drawback is applied in dealDamage (unbadged secondary).
  thornTithe: {
    id: 'thornTithe',
    name: 'Thorn Tithe',
    text: 'Loop mutator: +1 energy each turn, but your Thorns bite 1 less.',
    icon: '<path d="M8 42C18 32 30 22 42 12" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><path d="M17 33l-2-9 9 4zM28 24l-1-9 9 4z"/><path d="M12 10l24 24" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/>',
  },
  // Seventh loop mutator (round 69): +1 energy; the heal tithe sits
  // in healSide after the upgrade bonus and before Glass halving
  // (preview wrapper + frozen NEXT heals mirror the same order).
  mendTithe: {
    id: 'mendTithe',
    name: 'Mend Tithe',
    text: 'Loop mutator: +1 energy each turn, but your heals are 1 less.',
    icon: '<path d="M24 42C9 32 7 19 15 12c5-4 8-1 9 3 1-4 4-7 9-3 8 7 6 20-9 30z"/><path d="M12 12l24 24" stroke="#ffffff" stroke-width="3" stroke-linecap="round" fill="none"/>',
  },
  // Eighth loop mutator (round 71): +1 energy; the drawback thins
  // the opening draw (beginTurn count, Deep Well seat).
  ironDiscard: {
    id: 'ironDiscard',
    name: 'Iron Discard',
    text: 'Loop mutator: +1 energy each turn, but your opening draw is 1 less.',
    icon: '<path d="M10 10h28M14 6h20" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/><path d="M16 18h16M13 10l11 16 11-16" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  // Ninth loop mutator (round 74): +1 energy; the hit tithe sits in
  // dealDamage after Glass Table and before the Weakness cut
  // (preview wrapper, NEXT-hit branch and the Slow Ember freeze
  // mirror the same order).
  dimTithe: {
    id: 'dimTithe',
    name: 'Dim Tithe',
    text: 'Loop mutator: +1 energy each turn, but your hits deal 1 less.',
    icon: '<path d="M24 4l5 15 15 5-15 5-5 15-5-15-15-5 15-5z" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/><path d="M10 10l28 28" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/>',
  },
  // Tenth loop mutator (round 79): +1 energy; thorn GROWTH -1 at
  // every growth site (instant formulas, the frozen-gift helper,
  // the Ember Orchard secondary, Briar Patch preview mirrored).
  // Eleventh loop mutator (round 83): +1 energy; your first card
  // each turn costs +1 (effectiveCost, after the discounts).
  // Twelfth loop mutator (round 87): +1 energy; your own
  // Burning ticks +1 harder (beginTurn burn tick, player only).
  burnTithe: {
    id: 'burnTithe',
    name: 'Burn Tithe',
    text: 'Loop mutator: +1 energy each turn, but your Burning ticks +1 harder.',
    icon: '<path d="M24 4c3 9 14 13 14 24a14 14 0 1 1-28 0c0-9 5-13 9-18 1 5 3 8 6 9-1-6 0-11-1-15z"/><path d="M14 12l20 20" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/>',
  },
  slowTithe: {
    id: 'slowTithe',
    name: 'Slow Tithe',
    text: 'Loop mutator: +1 energy each turn, but your first card costs +1.',
    icon: '<path d="M14 6h20M14 42h20M16 6v8l8 10 8-10V6M16 42v-8l8-10 8 10v8" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/><path d="M12 12l24 24" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/>',
  },
  briarTithe: {
    id: 'briarTithe',
    name: 'Briar Tithe',
    text: 'Loop mutator: +1 energy each turn, but your Thorns grow 1 less.',
    icon: '<path d="M8 42C18 32 30 22 42 12" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><path d="M17 33l-2-9 9 4zM28 24l-1-9 9 4z"/><path d="M12 10l24 24" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/>',
  },
};

// The boss-relic pool: only loop-boss victories draft from these.
export const BOSS_RELIC_IDS = ['dawnFlask', 'ashenLedger', 'briarHeart', 'crownOfEmbers', 'bulwarkHeart', 'sunheart', 'ferryheart', 'chainheart', 'wardheart', 'emberheart', 'flamheart', 'tideheart', 'groveheart', 'runheart'];

// Loop mutators (round 39): drafted 1-of-3 after each loop boss falls,
// on top of the boss relic. Mechanically relics (hasRelic), but the
// normal draft/shop/rival pools exclude them like boss relics.
export const MUTATOR_IDS = ['glassTable', 'emberDebt', 'ironTithe', 'sunTithe', 'paleTithe', 'thornTithe', 'mendTithe', 'ironDiscard', 'dimTithe', 'briarTithe', 'slowTithe', 'burnTithe'];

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

// Mid-duel save (round 52): restored cards keep their saved uids, so
// the counter is bumped past every restored suffix before any new card
// is minted — a fresh makeCard can never collide with a loaded uid.
export function reserveCardUids(uids) {
  let max = 0;
  for (const uid of uids || []) {
    const match = /^card-(\d+)$/.exec(typeof uid === 'string' ? uid : '');
    if (match) max = Math.max(max, Number(match[1]));
  }
  if (max >= nextCardUid) nextCardUid = max + 1;
  return nextCardUid;
}

// Fused kinds are shop-made only: excluded from every random pool
// (draft uses REWARD_KINDS, recruit uses recruitableKinds()).
export function isFusedKind(kind) {
  return Boolean(CARD_LIBRARY[kind] && CARD_LIBRARY[kind].fused);
}

export function recruitableKinds() {
  return Object.keys(CARD_LIBRARY).filter((kind) => kind !== 'sunfallSigil' && !CARD_LIBRARY[kind].fused);
}

export function findFusionRecipe(kindA, kindB) {
  for (const def of Object.values(CARD_LIBRARY)) {
    if (!def.fused) continue;
    const [a, b] = def.components;
    if ((a === kindA && b === kindB) || (a === kindB && b === kindA)) return def.kind;
    if (CARD_LIBRARY[kindA] && CARD_LIBRARY[kindB] && CARD_LIBRARY[kindA].element !== CARD_LIBRARY[kindB].element) return null;
  }
  return null;
}

// Every recipe with how many copies of each ingredient the deck holds.
export function fusionOptionsForDeck(cards) {
  const counts = new Map();
  for (const card of cards) counts.set(card.kind, (counts.get(card.kind) || 0) + 1);
  return Object.values(CARD_LIBRARY)
    .filter((def) => def.fused)
    .map((def) => {
      const [a, b] = def.components;
      const countA = counts.get(a) || 0;
      const countB = counts.get(b) || 0;
      return { result: def.kind, components: [a, b], element: def.element, countA, countB, available: countA >= 1 && countB >= 1 };
    });
}

// Consume one copy of each ingredient (non-foil copies first, like the
// prune picker) and return a new list with the fused card appended.
// Result is foil when a consumed copy was foil. Deck size drops by one.
export function fuseCardsInDeck(cards, resultKind) {
  const def = CARD_LIBRARY[resultKind];
  if (!def || !def.fused) return { ok: false };
  const remaining = [...cards];
  const consumed = [];
  for (const ingredient of def.components) {
    let index = remaining.findIndex((card) => card.kind === ingredient && !card.foil);
    if (index === -1) index = remaining.findIndex((card) => card.kind === ingredient);
    if (index === -1) return { ok: false };
    consumed.push(remaining.splice(index, 1)[0]);
  }
  const result = makeCard(resultKind);
  if (consumed.some((card) => card.foil)) result.foil = true;
  if (consumed.some((card) => card.up)) result.up = true;
  if (consumed.some((card) => card.up2)) result.up2 = true;
  remaining.push(result);
  return { ok: true, cards: remaining, consumed, result };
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
