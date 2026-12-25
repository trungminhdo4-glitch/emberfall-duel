// The Rite as a story (round 34): every Ladder fall opens with its
// chapter — who this Warden is, why they guard their Spark — and every
// victory closes it with a line of consequence. Gauntlet loops retell
// the chapters with the loop number, and each loop boss has an intro of
// their own. Pure data + lookups: main.js narrates logs and overlays.

import { LOOP_BOSSES, RIVAL_PERSONAS } from './rival.js';

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

export const WARDEN_STORY = {
  vesper: {
    intro: 'Vesper lit the first Spark of the thaw and has guarded it ever since — the Emberheart dims a little more each year she keeps it.',
    victory: 'The Ember Spark flares free. Somewhere below the table, the Emberheart remembers your name.',
  },
  bramble: {
    intro: 'Bramble grew the Briar Court around the Thorn Spark and lets no one through the hedge without paying in cuts.',
    victory: 'The hedge opens. The Thorn Spark flowers at last — and does not bite the hand that freed it.',
  },
  odile: {
    intro: 'Odile foresaw every challenger who would come for the Tide Spark. She poured anyway, that they might arrive.',
    victory: 'The tide returns what it borrowed. The Tide Spark runs clear again.',
  },
  sable: {
    intro: 'Sable tends the Ash Spark in silence, teaching the fire to want less. Less, he says, is the whole lesson.',
    victory: 'The ash settles. In the stillness, the Ash Spark breathes — unhurried, unburned.',
  },
  ivo: {
    intro: 'Ivo wound the Gear Spark into his clocks and crowns alike. Every tick of his kingdom says: later, later, never.',
    victory: 'The clock stops mid-tick. The Gear Spark spins free, owing no one an hour.',
  },
  kael: {
    intro: 'Kael heralds the Storm Spark by arriving first to every fight. Thunder, he insists, is just applause with weather.',
    victory: 'The storm crowns its herald defeated. The Storm Spark crackles — applause, at last, for you.',
  },
  mira: {
    intro: 'Mira feasts beside the Hollow Spark, hungry for turns themselves. Bring her your brightest round; she has never refused one.',
    victory: 'The chalice empties. The Hollow Spark fills — with light, not appetite. The Emberheart blazes: all seven Sparks are yours.',
  },
};

export const BOSS_STORY = {
  maela: {
    intro: 'Beyond the seventh fall, the Gauntlet wakes wardens of its own. Maela kept the old fires burning through every loop — wound her past half, and she burns twice as bright.',
    victory: 'Maela bows to the ash she taught. The Gauntlet loosens its first knot.',
  },
  mirren: {
    intro: 'Mirren fights with your own reflection. Match her last element and she steps through it stronger — change the element, change the ending.',
    victory: 'The mirror cracks along your first move. Mirren steps out of the way — and out of the glass.',
  },
  varro: {
    intro: 'Varro stole the Emberheart’s crown in an early loop and never gave it back. His tax falls on every opening card you play.',
    victory: 'The crown rolls off the table and comes to rest at your feet. Varro keeps the smile. You keep the road.',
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
