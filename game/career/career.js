// Emberfall Duel — career record normalization and derived honours (round 42).
// Pure data only: achievements are derived from the existing career fields
// (duels, wins, ladderClears, bestLadder, bestAscensionClear, sparks, daily)
// plus one additive counter, bossWins. Old saves without bossWins (or any
// other field) normalize to 0 instead of breaking.

function nonNegInt(value) {
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

export function normalizeCareer(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const sparks = [];
  if (Array.isArray(src.sparks)) {
    for (const id of src.sparks) {
      if (typeof id === 'string' && id && !sparks.includes(id)) sparks.push(id);
    }
  }
  const daily = {};
  if (src.daily && typeof src.daily === 'object' && !Array.isArray(src.daily)) {
    for (const [day, done] of Object.entries(src.daily)) {
      if (done === true && typeof day === 'string' && day) daily[day] = true;
    }
  }
  // Per-warden ladder wins (round 59): additive map, persona id ->
  // win count. Old saves normalize to {} — display-only, no honours
  // are derived from it yet, and malformed entries drop silently.
  const wardenWins = {};
  if (src.wardenWins && typeof src.wardenWins === 'object' && !Array.isArray(src.wardenWins)) {
    for (const [id, count] of Object.entries(src.wardenWins)) {
      const wins = nonNegInt(count);
      if (typeof id === 'string' && id && id.length <= 40 && wins > 0) wardenWins[id] = wins;
    }
  }
  // Per-boss wins (round 62): same additive-map pattern as
  // wardenWins, keyed by loop-boss id, old saves normalize to {}.
  const bossWinsById = {};
  if (src.bossWinsById && typeof src.bossWinsById === 'object' && !Array.isArray(src.bossWinsById)) {
    for (const [id, count] of Object.entries(src.bossWinsById)) {
      const wins = nonNegInt(count);
      if (typeof id === 'string' && id && id.length <= 40 && wins > 0) bossWinsById[id] = wins;
    }
  }
  return {
    duels: nonNegInt(src.duels),
    wins: nonNegInt(src.wins),
    ladderClears: nonNegInt(src.ladderClears),
    bestLadder: nonNegInt(src.bestLadder),
    bestAscensionClear: nonNegInt(src.bestAscensionClear),
    bossWins: nonNegInt(src.bossWins),
    // Challenge-seed wins (round 64): additive counter like bossWins —
    // old saves normalize to 0. main.js increments it only for wins
    // at a ?seed= table; the seeded-win honour below derives from it.
    seededWins: nonNegInt(src.seededWins),
    sparks,
    daily,
    wardenWins,
    bossWinsById,
  };
}

// Player level (round 51): derived from career wins (5 wins per
// level), purely from the normalized record — no new stored fields.
// Every 4th level grants +1 opening shield (cap +2), applied by
// main.js next to Spark Resonance at duel start.
export function careerLevel(careerInput) {
  const career = normalizeCareer(careerInput);
  return 1 + Math.floor(career.wins / 5);
}

export function levelShieldBonus(careerInput) {
  return Math.min(2, Math.floor(careerLevel(careerInput) / 4));
}

// Longest run of consecutive YYYY-MM-DD days marked true in the daily map.
export function longestDailyStreak(daily) {
  if (!daily || typeof daily !== 'object') return 0;
  const days = Object.keys(daily)
    .filter((key) => daily[key] === true && /^\d{4}-\d{2}-\d{2}$/.test(key))
    .map((key) => Date.parse(key + 'T00:00:00Z'))
    .filter((ms) => Number.isFinite(ms))
    .sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  let prev = null;
  for (const ms of days) {
    run = prev !== null && ms - prev === 86400000 ? run + 1 : 1;
    if (run > best) best = run;
    prev = ms;
  }
  return best;
}

// Symbol + short name only (round-40 line: no prose sentences). Gold when
// unlocked, grey-dark when locked — the render side owns the styling.
export function achievementsForCareer(careerInput) {
  const career = normalizeCareer(careerInput);
  const sparkCount = career.sparks.length;
  const streak = longestDailyStreak(career.daily);
  return [
    { id: 'first-win', glyph: '★', label: 'First win', unlocked: career.wins >= 1 },
    { id: 'duels-10', glyph: '◉', label: '10 duels', unlocked: career.duels >= 10 },
    { id: 'duels-25', glyph: '◎', label: '25 duels', unlocked: career.duels >= 25 },
    { id: 'duels-100', glyph: '◎◎', label: '100 duels', unlocked: career.duels >= 100 },
    { id: 'duels-200', glyph: '◎◎◎', label: '200 duels', unlocked: career.duels >= 200 },
    { id: 'duels-50', glyph: '⬢', label: '50 duels', unlocked: career.duels >= 50 },
    { id: 'wins-25', glyph: '✶', label: '25 wins', unlocked: career.wins >= 25 },
    { id: 'wins-50', glyph: '✶✶', label: '50 wins', unlocked: career.wins >= 50 },
    { id: 'wins-100', glyph: '✶✶✶', label: '100 wins', unlocked: career.wins >= 100 },
    { id: 'wins-150', glyph: '✶✶✶✶', label: '150 wins', unlocked: career.wins >= 150 },
    { id: 'level-5', glyph: '⬣', label: 'Level 5', unlocked: careerLevel(career) >= 5 },
    { id: 'level-10', glyph: '⬣⬣', label: 'Level 10', unlocked: careerLevel(career) >= 10 },
    { id: 'level-20', glyph: '⬣⬣⬣', label: 'Level 20', unlocked: careerLevel(career) >= 20 },
    { id: 'level-25', glyph: '⬣⬣⬣⬣', label: 'Level 25', unlocked: careerLevel(career) >= 25 },
    { id: 'ladder-clear', glyph: '♛', label: 'Ladder clear', unlocked: career.ladderClears >= 1 },
    { id: 'ladder-2', glyph: '♛♛', label: 'Ladder ×2', unlocked: career.ladderClears >= 2 },
    { id: 'ladder-3', glyph: '♛♛♛', label: 'Ladder ×3', unlocked: career.ladderClears >= 3 },
    { id: 'ladder-4', glyph: '♛♛♛♛', label: 'Ladder ×4', unlocked: career.ladderClears >= 4 },
    { id: 'gauntlet-8', glyph: '♜', label: 'Gauntlet · 8', unlocked: career.bestLadder >= 8 },
    { id: 'gauntlet-15', glyph: '♞', label: 'Gauntlet · 15', unlocked: career.bestLadder >= 15 },
    { id: 'gauntlet-22', glyph: '♝', label: 'Gauntlet · 22', unlocked: career.bestLadder >= 22 },
    { id: 'gauntlet-30', glyph: '♜♜', label: 'Gauntlet · 30', unlocked: career.bestLadder >= 30 },
    { id: 'gauntlet-40', glyph: '♜♜♜', label: 'Gauntlet · 40', unlocked: career.bestLadder >= 40 },
    { id: 'boss-win', glyph: '⚑', label: 'Boss win', unlocked: career.bossWins >= 1 },
    { id: 'boss-8', glyph: '⚑⚑⚑', label: 'Boss ×8', unlocked: career.bossWins >= 8 },
    { id: 'boss-9', glyph: '⚑⚑⚑⚑', label: 'Boss ×9', unlocked: career.bossWins >= 9 },
    // Gauntlet marks (round 73): every rotating loop boss beaten at
    // least once — derived from the per-boss map (round 62), like
    // the All-Wardens sweep derives from wardenWins.
    { id: 'boss-sweep', glyph: '⚑⚜', label: 'All Bosses', unlocked: Object.keys(career.bossWinsById || {}).filter((id) => (career.bossWinsById || {})[id] > 0).length >= 9 },
    { id: 'boss-3', glyph: '⚑', label: 'Boss ×3', unlocked: career.bossWins >= 3 },
    { id: 'boss-5', glyph: '⚑⚑', label: 'Boss ×5', unlocked: career.bossWins >= 5 },
    { id: 'sparks-3', glyph: '✧', label: '3 Sparks', unlocked: sparkCount >= 3 },
    { id: 'sparks-7', glyph: '✦', label: '7 Sparks', unlocked: sparkCount >= 7 },
    { id: 'ascension-1', glyph: '▲', label: 'A1 clear', unlocked: career.bestAscensionClear >= 1 },
    { id: 'ascension-2', glyph: '▲▲', label: 'A2 clear', unlocked: career.bestAscensionClear >= 2 },
    { id: 'ascension-3', glyph: '▲▲▲', label: 'A3 clear', unlocked: career.bestAscensionClear >= 3 },
    { id: 'ascension-4', glyph: '▲▲▲▲', label: 'A4 clear', unlocked: career.bestAscensionClear >= 4 },
    { id: 'ascension-5', glyph: '▲▲▲▲▲', label: 'A5 clear', unlocked: career.bestAscensionClear >= 5 },
    { id: 'ascension-6', glyph: '▲▲▲▲▲▲', label: 'A6 clear', unlocked: career.bestAscensionClear >= 6 },
    { id: 'ascension-7', glyph: '▲▲▲▲▲▲▲', label: 'A7 clear', unlocked: career.bestAscensionClear >= 7 },
    { id: 'daily-3', glyph: '☀', label: 'Daily · 3', unlocked: streak >= 3 },
    { id: 'daily-7', glyph: '☼', label: 'Daily · 7', unlocked: streak >= 7 },
    { id: 'daily-14', glyph: '☀☀', label: 'Daily · 14', unlocked: streak >= 14 },
    { id: 'daily-30', glyph: '☀☀☀', label: 'Daily · 30', unlocked: streak >= 30 },
    { id: 'seeded-win', glyph: '#', label: 'Seeded win', unlocked: career.seededWins >= 1 },
    { id: 'seeded-5', glyph: '##', label: 'Seed ×5', unlocked: career.seededWins >= 5 },
    // All-Wardens sweep (round 65): derived from the per-warden win
    // map (round 59) — every roster Warden beaten at least once.
    { id: 'warden-sweep', glyph: '⚜', label: 'All Wardens', unlocked: Object.keys(career.wardenWins || {}).filter((id) => (career.wardenWins || {})[id] > 0).length >= 8 },
  ];
}
