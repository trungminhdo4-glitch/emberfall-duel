// The Rite as a story (round 34): every Ladder fall opens with its
// chapter — who this Warden is, why they guard their Spark — and every
// victory closes it with a line of consequence. Gauntlet loops retell
// the chapters with the loop number, and each loop boss has an intro of
// their own. Pure data + lookups: main.js narrates logs and overlays.

import { LOOP_BOSSES, RIVAL_PERSONAS, isEliteStage } from '../rival/rival.js';

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

export const WARDEN_STORY = {
  vesper: {
    intro: 'Vesper lit the first Spark — and still guards it.',
    victory: 'Ember Spark freed. The Emberheart stirs.',
  },
  bramble: {
    intro: 'Bramble grew a hedge of thorns around his Spark.',
    victory: 'The hedge blooms open. Thorn Spark freed.',
  },
  odile: {
    intro: 'Odile foresaw you — and poured the tide anyway.',
    victory: 'Tide Spark runs clear again.',
  },
  sable: {
    intro: 'Sable teaches fire to want less. Less is the lesson.',
    victory: 'Ash settles. Ash Spark breathes, unburned.',
  },
  ivo: {
    intro: 'Ivo wound his Spark into clocks and crowns.',
    victory: 'Clock stopped. Gear Spark spins free.',
  },
  kael: {
    intro: 'Kael arrives first to every fight. Thunder is applause.',
    victory: 'Storm herald down. Storm Spark crackles for you.',
  },
  mira: {
    intro: 'Mira feasts on turns themselves. Bring your brightest.',
    victory: 'Hollow Spark fills with light. Emberheart blazes!',
  },
  fenna: {
    intro: 'Fenna froze the seventh gate — and kept the key.',
    victory: 'The gate thawed. Frost Spark melts into your palm.',
  },
};

export const BOSS_STORY = {
  maela: {
    intro: 'Maela kept the old fires burning. Below half HP she burns twice as bright.',
    victory: 'Maela bows to ash. First Gauntlet knot loosens.',
  },
  mirren: {
    intro: 'Mirren mirrors you. Match her element and she grows stronger.',
    victory: 'Mirror cracked. Mirren steps aside.',
  },
  varro: {
    intro: 'Varro stole the crown. His tax: your first card costs +1.',
    victory: 'Crown at your feet. You keep the road.',
  },
  kettil: {
    intro: 'Kettil rings the Ashen Bell each turn — a card of yours falls with every toll.',
    victory: 'The bell cracks. Silence, at last.',
  },
  ysolt: {
    intro: 'Ysolt hushes every guard — your shield falls first.',
    victory: 'The cantor bows. Your guard sings again, unhushed.',
  },
  maren: {
    intro: 'Maren collects a tithe each turn — 2 HP, paid in hearts.',
    victory: 'The ledger closes. Maren bows, unpaid at last.',
  },
  rhea: {
    intro: 'Rhea echoes your last turn — half its damage, returned.',
    victory: 'The echo fades. Rhea bows to silence.',
  },
  ossa: {
    intro: 'Ossa wears the mountain. Every turn her mantle rises anew.',
    victory: 'The mantle cracks. Ossa bows to the road.',
  },
  sef: {
    intro: 'Sef keeps the undertow. Your shield braces her instead.',
    victory: 'The undertow slackens. Sef bows to still water.',
  },
};

function rosterLength(rosterLength) {
  return Math.max(1, rosterLength || RIVAL_PERSONAS.length);
}

// Chapter opening a fall: the seven Warden chapters on the Ladder,
// retold with their loop number through the Gauntlet.
export function chapterForStage(stage, len) {
  const rosterLen = rosterLength(len);
  if (!Number.isInteger(stage) || stage < 0) return null;
  const index = stage % rosterLen;
  const loop = Math.floor(stage / rosterLen);
  const persona = RIVAL_PERSONAS[index];
  const story = WARDEN_STORY[persona.id];
  if (!story) return null;
  return {
    title: (loop > 0 ? 'Gauntlet Loop ' + loop + ' · ' : '') + 'Chapter ' + (ROMAN[index] || String(index + 1)) + ' · ' + persona.name + ', ' + persona.title,
    text: story.intro,
    personaId: persona.id,
    chapterIndex: index,
    loop,
  };
}

// Chapter opening a loop-boss fall, or null on non-boss stages.
export function bossChapterForStage(stage, len) {
  const rosterLen = rosterLength(len);
  if (!Number.isInteger(stage) || stage < rosterLen || stage % rosterLen !== rosterLen - 1) return null;
  const loop = Math.floor(stage / rosterLen);
  const boss = LOOP_BOSSES[(loop - 1) % LOOP_BOSSES.length];
  const story = BOSS_STORY[boss.id];
  if (!story) return null;
  return {
    title: 'Loop ' + loop + ' Boss · ' + boss.name + ', ' + boss.title,
    text: story.intro,
    bossId: boss.id,
    loop,
  };
}

// The closing line of a won fall (boss victory on boss stages).
export function storyVictoryForStage(stage, len) {
  const rosterLen = rosterLength(len);
  if (!Number.isInteger(stage) || stage < 0) return '';
  const bossChapter = bossChapterForStage(stage, rosterLen);
  if (bossChapter) return BOSS_STORY[bossChapter.bossId].victory;
  const persona = RIVAL_PERSONAS[stage % rosterLen];
  const story = persona && WARDEN_STORY[persona.id];
  return story ? story.victory : '';
}

// Sealed-loop recap (round 50, corrected round 65): with the
// eight-Warden roster the boss stages are 7, 15, 23, … and
// bestLadder counts stages cleared (beating stage 7 → best 8), so
// sealed loops = floor(best / rosterLength) — the old /7 formula
// predated Fenna and sealed a loop four falls late.
export function loopRecapLine(bestLadder, len) {
  const best = Number.isFinite(bestLadder) ? Math.floor(bestLadder) : 0;
  const loops = Math.max(0, Math.floor(best / rosterLength(len)));
  return loops > 0 ? '✦ Gauntlet Loop ' + loops + ' sealed — the road loops on.' : '';
}

// Emberheart complete (round 48): the closing line shown in story
// progress once every Spark is claimed, empty before that.
export function emberheartLitLine(sparkCount, len) {
  const total = rosterLength(len);
  return sparkCount >= total ? '✦ The Emberheart blazes — all ' + total + ' Sparks claimed.' : '';
}

// Delayed-gift landing lines (round 55): the status gifts of the
// pendingNext family narrate their arrival at turn start.
export function delayedGiftLine(kind, amount) {
  if (kind === 'weak') return 'The chill lands — the next hit is weakened.';
  if (kind === 'thorns') return 'Thorns sprout at dawn (+' + (amount || 0) + ').';
  if (kind === 'burn') return 'Slow burn catches — the foe smoulders (+' + (amount || 0) + ').';
  return '';
}

// Elite fall line (round 57): the stage note for a hardened fall.
export function eliteStageLine(stage, len) {
  if (!isEliteStage(stage, len)) return '';
  return 'Elite fall — hardened (+8 HP). Victory spoils a relic.';
}

// Player level title (round 54): a name for the derived career level
// (1 + wins/5) shown next to the level in the career stats — story
// dressing over the same derived number, no new stored field.
export function levelTitle(level) {
  const lvl = Number.isFinite(level) ? Math.floor(level) : 1;
  if (lvl >= 20) return 'Emberheart Saint';
  if (lvl >= 15) return 'Ember Saint';
  if (lvl >= 10) return 'Emberheart Keeper';
  if (lvl >= 7) return 'Ashen Warden';
  if (lvl >= 4) return 'Flame Keeper';
  if (lvl >= 2) return 'Ember Adept';
  return 'Sparkbearer';
}

// Rootcall reclaim line (round 66): the exhausted card hauled back
// to hand by name — shorter than the intro budget, log-only.
export function exhaustReturnLine(cardName) {
  return cardName ? 'Roots haul back ' + cardName + ' from the ash!' : '';
}

// Rootanchor lines (round 68): the retain armed at play, and the
// kept cards announced when they survive the turn-start discard.
export function retainLine(amount) {
  const n = Number.isFinite(amount) ? Math.max(0, Math.floor(amount)) : 0;
  return n > 0 ? 'Roots hold fast — ' + n + ' card' + (n === 1 ? '' : 's') + ' retained.' : '';
}

// Reweave line (round 71): the discard card threaded back on top
// of the deck by name.
// Gauntlet marks (round 73): distinct loop bosses beaten, for the
// career line — derived from the per-boss win map, empty at zero.
export function loopBossMarksLine(bossWinsById) {
  const marks = bossWinsById && typeof bossWinsById === 'object'
    ? Object.keys(bossWinsById).filter((id) => bossWinsById[id] > 0).length
    : 0;
  return marks > 0 ? ' · Loop bosses ' + marks + '/' + LOOP_BOSSES.length : '';
}

// Dredge line (round 75): the oldest discard card hauled back to
// hand by name — log-only, like the Reweave line.
// Undertow line (round 77): the deck top sank — fixed log line.
export function undertowLine() {
  return 'Undertow sinks the top card — draw 1.';
}

export function dredgeLine(cardName) {
  return cardName ? 'Dredge hauls ' + cardName + ' from the deep discard.' : '';
}

export function reweaveLine(cardName) {
  return cardName ? 'Reweave threads ' + cardName + ' back to the top.' : '';
}

// Exhaust-bloom lines (round 72): the bonus Gravebloom/Cairn Mend
// drew from the exhaust pile, narrated when it actually paid out.
// Shield-bloom line (round 76): the bonus Rampart drew from the
// live shield, narrated when it actually paid out.
// Prism-bloom line (round 78): the variety bonus Prismward drew.
// Attune line (round 79): the cost attunement hums into place.
// Feast-bloom line (round 80): the bonus Feastbloom drew from
// the foe's Burning.
// Thorn-wall line (round 81): the bonus Bulwark Bloom drank
// from the standing briar.
// Ashen-ward line (round 82): the bonus Ashen Ward drank
// from the discard pile.
// Sun-ward line (round 83): the bonus Sunward drank from the
// banked Sun charge.
// Ward-mend line (round 84): the bonus Wardmend drank from
// the standing shield.
// Pyre-ward line (round 85): the bonus Pyre Ward drank from
// the foe's Burning.
export function pyreWardLine(bonus) {
  const n = Number.isFinite(bonus) ? Math.max(0, Math.floor(bonus)) : 0;
  return n > 0 ? 'Pyre Ward drinks deep — +' + n + ' shield.' : '';
}

export function wardMendLine(bonus) {
  const n = Number.isFinite(bonus) ? Math.max(0, Math.floor(bonus)) : 0;
  return n > 0 ? 'Wardmend fattens — +' + n + ' healing.' : '';
}

export function sunWardLine(bonus) {
  const n = Number.isFinite(bonus) ? Math.max(0, Math.floor(bonus)) : 0;
  return n > 0 ? 'Sunward flares — +' + n + ' shield.' : '';
}

export function ashenWardLine(bonus) {
  const n = Number.isFinite(bonus) ? Math.max(0, Math.floor(bonus)) : 0;
  return n > 0 ? 'Ashen Ward gathers — +' + n + ' shield.' : '';
}

export function thornWallLine(bonus) {
  const n = Number.isFinite(bonus) ? Math.max(0, Math.floor(bonus)) : 0;
  return n > 0 ? 'Bulwark Bloom thickens — +' + n + ' shield.' : '';
}

export function feastBloomLine(bonus) {
  const n = Number.isFinite(bonus) ? Math.max(0, Math.floor(bonus)) : 0;
  return n > 0 ? 'Feastbloom drinks deep — +' + n + ' healing.' : '';
}

export function attuneLine() {
  return 'Attunement hums — next card costs 1 less.';
}

export function prismBloomLine(bonus) {
  const n = Number.isFinite(bonus) ? Math.max(0, Math.floor(bonus)) : 0;
  return n > 0 ? 'Prismward catches light — +' + n + ' shield.' : '';
}

export function shieldBloomLine(bonus) {
  const n = Number.isFinite(bonus) ? Math.max(0, Math.floor(bonus)) : 0;
  return n > 0 ? 'Rampart surges — +' + n + ' from your shield.' : '';
}

export function exhaustBloomLine(bonus) {
  const n = Number.isFinite(bonus) ? Math.max(0, Math.floor(bonus)) : 0;
  return n > 0 ? 'Ash blooms — +' + n + ' from the exhausted.' : '';
}

// Challenge-seed line (round 64): a ?seed=N table announces itself
// at duel start — the same link deals every opener the same sparks.
export function seededLine(seed) {
  const n = Number.isFinite(seed) ? Math.floor(seed) >>> 0 : 0;
  return n > 0 ? '◇ Seeded table — seed ' + n + '. Share the link: same sparks.' : '';
}

// Mid-duel resume line (round 52): narrates a restored duel at the
// player's turn start — chapter framing without inventing progress.
export function duelResumeLine(save) {
  if (!save || !Number.isInteger(save.round)) return '';
  return '✦ The duel resumes — Round ' + save.round + ' vs ' + (save.rivalName || 'your rival') + '. Your move.';
}

// The next boss fall at or after a stage (for the story-progress view).
export function nextBossInfo(stage, len) {
  const rosterLen = rosterLength(len);
  const from = Number.isInteger(stage) && stage > 0 ? stage : 0;
  for (let candidate = from; candidate < from + rosterLen * LOOP_BOSSES.length + rosterLen; candidate++) {
    const chapter = bossChapterForStage(candidate, rosterLen);
    if (chapter) {
      const boss = LOOP_BOSSES.find((entry) => entry.id === chapter.bossId);
      return { stage: candidate, loop: chapter.loop, boss };
    }
  }
  return null;
}
