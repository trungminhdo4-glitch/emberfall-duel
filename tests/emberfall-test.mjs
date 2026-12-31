import { applyDraftChoice, applyRelic, createDuel, makeRng, playCard, previewCardImpact, canPlayCard, beginTurn, effectiveCost, endTurn, pickBossRelicChoices, pickMutatorChoices, pickRelicChoices, rngStateOf, seedForFall, useHeroPower } from '../game/engine/engine.js';
import { BOSS_RELIC_IDS, CARD_ART, CARD_LIBRARY, ELEMENTS, ELEMENT_SPIRITS, MUTATOR_IDS, RELIC_LIBRARY, SHOP_SERVICES, UPGRADEABLE_KINDS, HEAL_UPGRADEABLE_KINDS, SHIELD_UPGRADEABLE_KINDS, upgradeSymbolForKind, buildDeck, deckKindCounts, findFusionRecipe, fuseCardsInDeck, fusionOptionsForDeck, isFusedKind, isUpgradeableKind, makeCard, recruitableKinds, reserveCardUids, spiritForElement, upgradeOptionsForDeck, LOCATIONS } from '../game/card/cards.js';
import { draftChoices } from '../game/engine/engine.js';
import { badgeSymbol, cardHtml, intentAnnouncementText, statusAnnouncementText } from '../game/render/render.js';
import { LOOP_BOSSES, RIVAL_PERSONAS, deploymentHint, isEliteStage, loopBossForStage, pickNextRivalCard, pickTip, previewIntent, rivalTaunt, sparkForPersona, stageRivalBonus } from '../game/rival/rival.js';
import { readFileSync } from 'node:fs';
import { deserializeRunSave, runSaveLabel, runSaveToCarry, serializeRunSave } from '../game/career/run-save.js';
import { BOSS_STORY, WARDEN_STORY, bossChapterForStage, chapterForStage, delayedGiftLine, duelResumeLine, eliteStageLine, emberheartLitLine, dredgeLine, exhaustBloomLine, shieldBloomLine, exhaustReturnLine, levelTitle, loopBossMarksLine, loopRecapLine, nextBossInfo, retainLine, reweaveLine, ashenWardLine, attuneLine, feastBloomLine, sunWardLine, wardMendLine, pyreWardLine, prismBloomLine, thornWallLine, seededLine, storyVictoryForStage, undertowLine } from '../game/story/story.js';
import { DUEL_SAVE_KEY, deserializeDuelSave, duelSaveLabel, duelSaveToState, serializeDuelSave } from '../game/career/duel-save.js';

import { achievementsForCareer, careerLevel, levelShieldBonus, longestDailyStreak, normalizeCareer } from '../game/career/career.js';
import { HELP_STRINGS, LANG_STRINGS, LOCATION_TEXT_DE, RELIC_TEXT_DE, locationTextFor, relicTextFor } from '../game/app/i18n.js';
let assertions = 0;
function eq(actual, expected, label) {
  assertions++;
  if (actual !== expected) throw new Error(`${label}: expected ${expected}, got ${actual}`);
}

function freshCase() {
  const s = createDuel(11);
  // Pin the seat: with 8 locations the seeded roll no longer lands on
  // Ember Spring; cases that care set their own location explicitly.
  s.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
  s.player.energy = 6;
  s.player.hand = [];
  s.player.ctx.played = [];
  s.player.ctx.kindled = false;
  s.rival.shield = 0;
  s.rival.lastPlayedElement = null;
  return s;
}
function playedOf(kind) { return { ...makeCard(kind) }; }
function actualDamage(state, kind) {
  const card = makeCard(kind);
  state.player.hand = [card];
  const res = playCard(state, state.player, card.uid);
  if (!res.ok) throw new Error(`play failed for ${kind}: ${res.reason}`);
  const dmg = res.events.filter((e) => e.type === 'damage');
  return dmg.length ? dmg[0].amount : 0;
}
function previewOf(state, kind) {
  const card = makeCard(kind);
  state.player.hand = [card];
  return previewCardImpact(state, state.player, card);
}

// emberSnap: chain flame + kindled + advantage (flame vs grove) = 3+2+3+2
{
  const s = freshCase();
  s.player.ctx.played = [playedOf('kindling')];
  s.player.ctx.kindled = true;
  s.rival.lastPlayedElement = 'grove';
  eq(previewOf(s, 'emberSnap').amount, 10, 'emberSnap preview');
  eq(actualDamage(s, 'emberSnap'), 10, 'emberSnap actual');
}
// burstbloom: 5 + 2*3 played + grove advantage vs stone + grove-hollow = 5+6+2+2
{
  const s = freshCase();
  s.player.ctx.played = [playedOf('kindling'), playedOf('emberSnap'), playedOf('stoneGuard')];
  s.rival.lastPlayedElement = 'stone';
  s.location = LOCATIONS.find((l) => l.kind === 'grove-hollow');
  eq(previewOf(s, 'burstbloom').amount, 15, 'burstbloom preview');
  eq(actualDamage(s, 'burstbloom'), 15, 'burstbloom actual');
}
// cinderWaltz early: 2 (no bonus, <2 played, grove adv does not apply to flame)
{
  const s = freshCase();
  s.player.ctx.played = [playedOf('emberSnap')];
  eq(previewOf(s, 'cinderWaltz').amount, 2, 'cinderWaltz early preview');
  eq(actualDamage(s, 'cinderWaltz'), 2, 'cinderWaltz early actual');
  eq(s.rival.burn, 0, 'cinderWaltz early sets no burn');
}
// cinderWaltz late: 2+4 + kindled 3 + advantage 2 = 11, sets Burning 2
{
  const s = freshCase();
  s.player.ctx.played = [playedOf('kindling'), playedOf('emberSnap')];
  s.player.ctx.kindled = true;
  s.rival.lastPlayedElement = 'grove';
  eq(previewOf(s, 'cinderWaltz').amount, 11, 'cinderWaltz late preview');
  eq(actualDamage(s, 'cinderWaltz'), 11, 'cinderWaltz late actual');
  eq(s.rival.burn, 2, 'cinderWaltz late sets Burning 2');
}
// sunfall preview only at full charge; stoneGuard shield preview with shrine+chain+advantage
{
  const s = freshCase();
  eq(previewOf(s, 'sunfallSigil'), null, 'sunfall preview hidden below 3 charge');
  s.player.charge = 3;
  s.rival.lastPlayedElement = 'grove';
  eq(previewOf(s, 'sunfallSigil').amount, 11, 'sunfall preview 9+adv2');
  const g = freshCase();
  g.player.ctx.played = [playedOf('stoneGuard')];
  g.rival.lastPlayedElement = 'tide';
  g.location = LOCATIONS.find((l) => l.kind === 'stone-shrine');
  eq(previewOf(g, 'stoneGuard').amount, 13, 'stoneGuard preview 6+2+2+3');
  eq(actualDamage(g, 'stoneGuard'), 0, 'stoneGuard deals no damage');
  eq(g.player.shield, 13, 'stoneGuard actual shield 13');
}
// thornwick: shield + thorns bite exactly once, through the attack
{
  const s = freshCase();
  eq(previewOf(s, 'thornwick').amount, 3, 'thornwick preview +shield 3');
  const t = makeCard('thornwick');
  s.player.hand = [t];
  const r1 = playCard(s, s.player, t.uid);
  eq(r1.ok, true, 'thornwick playable');
  eq(s.player.shield, 3, 'thornwick grants 3 shield');
  eq(s.player.thorns, 2, 'thornwick sets Thorns 2');
  const rivalHpBefore = s.rival.hp;
  const e = makeCard('emberSnap');
  s.rival.hand = [e];
  s.rival.energy = 6;
  const r2 = playCard(s, s.rival, e.uid);
  eq(r2.ok, true, 'rival emberSnap playable');
  const thornEvents = r2.events.filter((ev) => ev.type === 'thorns');
  eq(thornEvents.length, 1, 'thorns bite fires exactly once');
  eq(thornEvents[0].amount, 2, 'thorns bite amount 2');
  eq(s.rival.hp, rivalHpBefore - 2, 'rival loses exactly the bite');
  eq(s.player.thorns, 0, 'thorns consumed after biting');
  // blocked hit (all shield) does not trigger thorns
  const s2 = freshCase();
  s2.player.shield = 10;
  s2.player.thorns = 2;
  const e2 = makeCard('emberSnap');
  s2.rival.hand = [e2];
  s2.rival.energy = 6;
  const r3 = playCard(s2, s2.rival, e2.uid);
  eq(r3.events.some((ev) => ev.type === 'thorns'), false, 'fully blocked hit does not trigger thorns');
  eq(s2.player.thorns, 2, 'thorns survive a blocked hit');
}
// syphon: steals shield, or draws when the foe has none
{
  const s = freshCase();
  s.rival.shield = 5;
  eq(previewOf(s, 'syphon').amount, 2, 'syphon preview steals 2');
  const c = makeCard('syphon');
  s.player.hand = [c];
  const r = playCard(s, s.player, c.uid);
  eq(r.ok, true, 'syphon playable');
  eq(s.rival.shield, 3, 'syphon strips 2 shield');
  eq(s.player.shield, 2, 'syphon grants 2 shield');
  const s2 = freshCase();
  s2.rival.shield = 0;
  const p2 = previewOf(s2, 'syphon');
  eq(p2.label, 'DRAWS', 'syphon preview draws at 0 shield');
  const c2 = makeCard('syphon');
  s2.player.hand = [c2];
  const handBefore = s2.player.hand.length;
  const r2 = playCard(s2, s2.player, c2.uid);
  eq(r2.ok, true, 'syphon playable at 0 shield');
  eq(s2.player.hand.length, handBefore, 'syphon draw replaces itself (hand net same)');
}
// witherBloom: burn stacks pay out, capped at +4
{
  const s = freshCase();
  s.rival.burn = 3;
  s.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
  const p = previewOf(s, 'witherBloom');
  eq(p.amount, 3 + Math.min(4, s.rival.burn), 'witherBloom preview counts burning');
  eq(actualDamage(s, 'witherBloom'), p.amount, 'witherBloom actual matches preview');
  const s2 = freshCase();
  s2.rival.burn = 9;
  s2.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
  eq(previewOf(s2, 'witherBloom').amount, 7, 'witherBloom burn bonus capped at +4');
  eq(actualDamage(s2, 'witherBloom'), 7, 'witherBloom capped actual');
}
// moltenCore: shield + stacking thorns capped at 4
{
  const s = freshCase();
  const p = previewOf(s, 'moltenCore');
  const c = makeCard('moltenCore');
  s.player.hand = [c];
  eq(playCard(s, s.player, c.uid).ok, true, 'moltenCore playable');
  eq(s.player.shield, p.amount, 'moltenCore shield matches preview');
  eq(s.player.thorns, 2, 'moltenCore sets Thorns 2');
  const c2 = makeCard('moltenCore');
  s.player.hand = [c2];
  s.player.energy = 6;
  playCard(s, s.player, c2.uid);
  eq(s.player.thorns, 4, 'moltenCore thorns stack to cap 4');
}
// relics: stoneHeart shield, emberCharm kindle, tidePearl heal, thornCrown thorns
{
  const s = freshCase();
  eq(applyRelic(s.player, 'stoneHeart').name, 'Stone Heart', 'applyRelic returns def');
  const p = previewOf(s, 'stoneGuard');
  const c = makeCard('stoneGuard');
  s.player.hand = [c];
  playCard(s, s.player, c.uid);
  eq(s.player.shield, p.amount, 'stoneHeart preview shield matches actual');

  const k = freshCase();
  applyRelic(k.player, 'emberCharm');
  k.player.ctx.played = [playedOf('kindling')];
  k.player.ctx.kindled = true;
  eq(previewOf(k, 'emberSnap').amount, 9, 'emberCharm kindle preview 3+2+4');
  eq(actualDamage(k, 'emberSnap'), 9, 'emberCharm kindle actual 9');

  const h = freshCase();
  applyRelic(h.player, 'tidePearl');
  h.player.hp = 10;
  h.player.energy = 6;
  const hc = makeCard('tideMend');
  h.player.hand = [hc];
  playCard(h, h.player, hc.uid);
  eq(h.player.hp, 16 + (h.location.kind === 'tide-pool' ? 3 : 0), 'tidePearl heal +2 (plus any Tide Pool)');

  const t = freshCase();
  applyRelic(t.player, 'thornCrown');
  const tc = makeCard('thornwick');
  t.player.hand = [tc];
  playCard(t, t.player, tc.uid);
  eq(t.player.thorns, 3, 'thornCrown thornwick grows 3 thorns');
}
// personas: traits hold through the round reset
{
  const b = createDuel(3, { rivalName: 'Bramble', personaId: 'bramble', trait: 'thorns', rivalHp: 36 });
  eq(b.rivalName, 'Bramble', 'persona name stored');
  eq(b.rival.thorns, 1, 'thorn knight starts with a thorn');
  beginTurn(b, b.rival);
  eq(b.rival.thorns, 1, 'thorn knight re-grows a thorn each turn');
  const o = createDuel(3, { rivalName: 'Odile', personaId: 'odile', trait: 'warded', rivalHp: 24 });
  eq(o.rival.shield, 4, 'oracle starts warded');
  beginTurn(o, o.rival);
  eq(o.rival.shield, 2, 'oracle re-wards +2 each turn after reset');
}
// foil: drafted cards are marked
{
  const s = freshCase();
  const drafted = applyDraftChoice(s.player, 'emberSnap');
  eq(drafted.foil, true, 'drafted card is foil');
  eq(s.player.deck.includes(drafted), true, 'foil card enters the deck');
}
// rival picks cinderWaltz late in her turn over a plain emberSnap
{
  const s = createDuel(5);
  s.rival.hand = [makeCard('emberSnap'), makeCard('cinderWaltz')];
  s.rival.energy = 6;
  s.rival.ctx.played = [playedOf('kindling'), playedOf('emberSnap')];
  const pick = pickNextRivalCard(s);
  eq(pick && pick.kind, 'cinderWaltz', 'rival sequences cinderWaltz late');
}
// cinderVeil: next flame hit +2, consumed once; kindling does not eat it
{
  const s = freshCase();
  s.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
  const veil = makeCard('cinderVeil');
  s.player.hand = [veil];
  s.player.energy = 6;
  eq(playCard(s, s.player, veil.uid).ok, true, 'cinderVeil playable');
  eq(s.player.ctx.veil, true, 'veil set');
  const kindle = makeCard('kindling');
  s.player.hand = [kindle];
  playCard(s, s.player, kindle.uid);
  eq(s.player.ctx.veil, true, 'kindling does not consume the veil');
  eq(s.player.ctx.kindled, true, 'kindling still kindles');
  const snap = makeCard('emberSnap');
  s.player.hand = [snap];
  const p = previewCardImpact(s, s.player, snap);
  // 3 base + 2 chain (kindling was a flame) + 3 kindle + 2 veil = 10
  eq(p.amount, 10, 'veil+kindle preview stacks');
  const res = playCard(s, s.player, snap.uid);
  const dmg = res.events.find((e) => e.type === 'damage');
  eq(dmg.amount, 10, 'veil+kindle actual stacks');
  eq(s.player.ctx.veil, false, 'veil consumed by the hit');
  eq(s.player.ctx.kindled, false, 'kindle consumed by the hit');
}
// galeStep: +1 energy always, draw only after a tide card
{
  const s = freshCase();
  s.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
  s.player.energy = 2;
  const g = makeCard('galeStep');
  s.player.hand = [g];
  playCard(s, s.player, g.uid);
  eq(s.player.energy, 3, 'galeStep grants energy');
  eq(s.player.hand.length, 0, 'galeStep without chain draws nothing');
  const s2 = freshCase();
  s2.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
  s2.player.ctx.played = [playedOf('tideMend')];
  s2.player.energy = 2;
  const g2 = makeCard('galeStep');
  s2.player.hand = [g2];
  eq(previewOf(s2, 'galeStep').label, 'DRAWS', 'galeStep preview draws after tide');
  playCard(s2, s2.player, g2.uid);
  eq(s2.player.hand.length, 1, 'galeStep after tide draws a card');
}
// briarPatch: thorns always, draw only when thorns already grown
{
  const s = freshCase();
  const b = makeCard('briarPatch');
  s.player.hand = [b];
  playCard(s, s.player, b.uid);
  eq(s.player.thorns, 2, 'briarPatch grows thorns');
  eq(s.player.hand.length, 0, 'briarPatch without thorns draws nothing');
  const b2 = makeCard('briarPatch');
  s.player.hand = [b2];
  playCard(s, s.player, b2.uid);
  eq(s.player.thorns, 4, 'briarPatch stacks to cap');
  eq(s.player.hand.length, 1, 'briarPatch with thorns draws');
}
// glassDagger: opening strike bonus only as first card
{
  const s = freshCase();
  s.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
  eq(previewOf(s, 'glassDagger').amount, 5, 'glassDagger opening preview 5');
  eq(actualDamage(s, 'glassDagger'), 5, 'glassDagger opening actual 5');
  const s2 = freshCase();
  s2.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
  s2.player.ctx.played = [playedOf('emberSnap')];
  eq(previewOf(s2, 'glassDagger').amount, 2, 'glassDagger later preview 2');
  eq(actualDamage(s2, 'glassDagger'), 2, 'glassDagger later actual 2');
}
// anchorstone: thorns already grown means more shield
{
  const s = freshCase();
  s.player.thorns = 2;
  const p = previewOf(s, 'anchorstone');
  const c = makeCard('anchorstone');
  s.player.hand = [c];
  playCard(s, s.player, c.uid);
  eq(s.player.shield, p.amount, 'anchorstone shield matches preview with thorns');
  eq(s.player.shield >= 4, true, 'anchorstone thorn bonus applied');
}
// smolder persona: rival turn start puts a burning stack on the player
{
  const s = createDuel(3, { rivalName: 'Sable', personaId: 'sable', trait: 'smolder', rivalHp: 30 });
  const before = s.player.burn;
  const events = beginTurn(s, s.rival);
  eq(s.player.burn, before + 1, 'smolder adds burning at rival turn start');
  eq(events.some((e) => e.type === 'smolder'), true, 'smolder event emitted');
}
// greedy persona: arrives holding a relic
{
  const s = createDuel(3, { rivalName: 'Ivo', personaId: 'ivo', trait: 'greedy', rivalHp: 28 });
  eq(s.rival.relics.length, 1, 'gear king starts with exactly one relic');
}
// runeWard vs shielded foe: shield up AND strike back (stone beats tide)
{
  const s = freshCase();
  s.rival.shield = 5;
  s.rival.lastPlayedElement = 'tide';
  const p = previewOf(s, 'runeWard');
  eq(p.label, 'HITS', 'runeWard shielded preview label');
  eq(p.amount, 4, 'runeWard shielded preview 2+adv2');
  eq(actualDamage(s, 'runeWard'), 4, 'runeWard shielded actual 4');
  eq(s.player.shield, 6, 'runeWard still shields 4+adv2');
}
// runeWard vs bare foe: shield only, no strike
{
  const s = freshCase();
  eq(previewOf(s, 'runeWard').label, '+SHIELD', 'runeWard bare preview label');
  eq(actualDamage(s, 'runeWard'), 0, 'runeWard bare deals nothing');
  eq(s.player.shield, 4, 'runeWard bare shields 4');
}
// emberMoss: heals, and draws only when not Burning
{
  const s = freshCase();
  s.player.hp = 10;
  eq(previewOf(s, 'emberMoss').amount, 5, 'emberMoss preview heals 5');
  const c = makeCard('emberMoss');
  s.player.hand = [c];
  playCard(s, s.player, c.uid);
  eq(s.player.hp, 15, 'emberMoss heals 5');
  eq(s.player.hand.length, 1, 'emberMoss clean draws a card');
  const s2 = freshCase();
  s2.player.hp = 10;
  s2.player.burn = 2;
  const c2 = makeCard('emberMoss');
  s2.player.hand = [c2];
  playCard(s2, s2.player, c2.uid);
  eq(s2.player.hand.length, 0, 'emberMoss while burning draws nothing');
}
// deckKindCounts feeds the prune picker: grouped, name-sorted
{
  const counts = deckKindCounts([makeCard('stoneGuard'), makeCard('emberSnap'), makeCard('emberSnap')]);
  eq(counts.length, 2, 'deckKindCounts groups kinds');
  eq(counts[0].kind, 'emberSnap', 'deckKindCounts name-sorted first');
  eq(counts[0].count, 2, 'deckKindCounts counts copies');
}
// galeBloom: Stone-first pays +3, otherwise a plain 3
{
  const s = freshCase();
  s.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
  eq(previewOf(s, 'galeBloom').amount, 3, 'galeBloom plain preview 3');
  eq(actualDamage(s, 'galeBloom'), 3, 'galeBloom plain actual 3');
  const s2 = freshCase();
  s2.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
  s2.player.ctx.played = [playedOf('stoneGuard')];
  eq(previewOf(s2, 'galeBloom').amount, 6, 'galeBloom stone-first preview 6');
  eq(actualDamage(s2, 'galeBloom'), 6, 'galeBloom stone-first actual 6');
}
// frostSnare vs burning foe: snuffs one stack and strikes 2
{
  const s = freshCase();
  s.rival.burn = 2;
  eq(previewOf(s, 'frostSnare').amount, 2, 'frostSnare burning preview 2');
  eq(actualDamage(s, 'frostSnare'), 2, 'frostSnare burning actual 2');
  eq(s.rival.burn, 1, 'frostSnare snuffs exactly one burning stack');
}
// frostSnare vs clean foe: shield only
{
  const s = freshCase();
  eq(previewOf(s, 'frostSnare').label, '+SHIELD', 'frostSnare clean preview label');
  eq(actualDamage(s, 'frostSnare'), 0, 'frostSnare clean deals nothing');
  eq(s.player.shield, 3, 'frostSnare clean shields 3');
}
// stageRivalBonus: +4 per stage; loop boss (+8) closes every gauntlet loop
{
  eq(stageRivalBonus(0, 5).hpBonus, 0, 'stage 0 no bonus');
  eq(stageRivalBonus(0, 5).isBoss, false, 'stage 0 not boss');
  eq(stageRivalBonus(4, 5).hpBonus, 16, 'stage 4 (last ladder rival) +16, no boss');
  eq(stageRivalBonus(4, 5).isBoss, false, 'ladder finale is not the loop boss');
  eq(stageRivalBonus(9, 5).isBoss, true, 'stage 9 closes loop 1 as boss');
  eq(stageRivalBonus(9, 5).hpBonus, 44, 'boss stage 9: 36 + 8');
  eq(stageRivalBonus(14, 5).isBoss, true, 'stage 14 closes loop 2 as boss');
  eq(stageRivalBonus(10, 5).isBoss, false, 'stage 10 opens loop 3, not boss');
}
// surge persona (Kael): rival begins each turn with +1 energy
{
  const s = createDuel(3, { rivalName: 'Kael', personaId: 'kael', trait: 'surge', rivalHp: 26 });
  const events = beginTurn(s, s.rival);
  eq(s.rival.energy, 4, 'surge round-1 energy is refill 3 + 1');
  eq(events.some((e) => e.type === 'surge'), true, 'surge event emitted');
  const s2 = createDuel(3, { rivalName: 'Vesper', personaId: 'vesper' });
  beginTurn(s2, s2.rival);
  eq(s2.rival.energy, 3, 'no-trait rival gets the plain refill');
}
// feast persona (Mira): rival turn starts with +1 energy and a 5-card hand
{
  const s = createDuel(3, { rivalName: 'Mira', personaId: 'mira', trait: 'feast', rivalHp: 34 });
  s.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
  const events = beginTurn(s, s.rival);
  eq(s.rival.energy, 4, 'feast round-1 energy is refill 3 + 1');
  eq(s.rival.hand.length, 5, 'feast draws a 5-card hand');
  eq(events.some((e) => e.type === 'feast'), true, 'feast event emitted');
}
// every Warden guards a named Spark
{
  for (const persona of RIVAL_PERSONAS) {
    eq(typeof sparkForPersona(persona.id), 'string', 'spark name for ' + persona.id);
    eq(sparkForPersona(persona.id).endsWith(' Spark'), true, 'spark suffix for ' + persona.id);
  }
  eq(sparkForPersona('unknown'), 'Spark', 'unknown persona falls back to Spark');
}
// pickTip priorities: sunfall > kindle combo > hurt-mend > intro
{
  const s = createDuel(5);
  s.player.hand = [makeCard('kindling'), makeCard('emberSnap')];
  s.player.ctx.played = [];
  eq(pickTip(s).startsWith('Tip: play Kindling'), true, 'kindle tip when combo in hand');
  const s2 = createDuel(5);
  s2.player.hand = [makeCard('sunfallSigil'), makeCard('kindling'), makeCard('emberSnap')];
  s2.player.charge = 3;
  eq(pickTip(s2).startsWith('Sun Charge is full'), true, 'sun tip beats kindle tip');
  const s3 = createDuel(5);
  s3.player.hand = [makeCard('tideMend')];
  s3.player.hp = 8;
  eq(pickTip(s3).startsWith('Tip: you are hurt'), true, 'hurt tip with mend in hand');
  const s4 = createDuel(5);
  s4.player.hand = [makeCard('stoneGuard')];
  s4.player.ctx.played = [];
  eq(pickTip(s4).startsWith('Tip: click a card'), true, 'intro tip on a plain opening hand');
  const s5 = createDuel(5);
  s5.player.hand = [makeCard('stoneGuard')];
  s5.player.ctx.played = [playedOf('stoneGuard')];
  s5.player.energy = 1;
  eq(pickTip(s5), null, 'no tip mid-turn without a read');
}
// thornbloom: 3 + own thorns (max 4); preview must mirror play in every read
{
  const s = freshCase();
  eq(previewOf(s, 'thornbloom').amount, 3, 'thornbloom preview thorns 0');
  eq(actualDamage(s, 'thornbloom'), 3, 'thornbloom actual thorns 0');
  const s2 = freshCase();
  s2.player.thorns = 2;
  eq(previewOf(s2, 'thornbloom').amount, 5, 'thornbloom preview thorns 2');
  eq(actualDamage(s2, 'thornbloom'), 5, 'thornbloom actual thorns 2');
  const s3 = freshCase();
  s3.player.thorns = 4;
  s3.rival.lastPlayedElement = 'stone';
  s3.location = LOCATIONS.find((l) => l.kind === 'grove-hollow');
  eq(previewOf(s3, 'thornbloom').amount, 11, 'thornbloom preview 3+4+adv2+hollow2');
  eq(actualDamage(s3, 'thornbloom'), 11, 'thornbloom actual 3+4+adv2+hollow2');
  eq(s3.player.thorns, 4, 'thornbloom does not spend thorns');
  eq(typeof CARD_ART.thornbloom, 'string', 'thornbloom sigil exists');
  const deck = buildDeck(Math.random);
  eq(deck.length, 52, 'deck stays 52 with thornbloom');
  eq(deck.filter((c) => c.kind === 'thornbloom').length, 2, 'two thornbloom copies in deck');
}
// phoenixSigil: exhausted finisher — 6 + chain/kindle/veil/advantage, Burning 3, never hits discard
{
  const s = freshCase();
  eq(previewOf(s, 'phoenixSigil').amount, 6, 'phoenix preview base');
  eq(actualDamage(s, 'phoenixSigil'), 6, 'phoenix actual base');
  eq(s.rival.burn, 3, 'phoenix sets Burning 3');
  eq(s.player.discard.some((c) => c.kind === 'phoenixSigil'), false, 'phoenix exhausts (not in discard)');
  eq(s.player.hand.length, 0, 'phoenix leaves hand');
  const s2 = freshCase();
  s2.player.ctx.played = [playedOf('kindling')];
  s2.player.ctx.kindled = true;
  s2.player.ctx.veil = true;
  s2.rival.lastPlayedElement = 'grove';
  eq(previewOf(s2, 'phoenixSigil').amount, 15, 'phoenix preview 6+chain2+kindle3+veil2+adv2');
  eq(actualDamage(s2, 'phoenixSigil'), 15, 'phoenix actual 6+chain2+kindle3+veil2+adv2');
  eq(s2.rival.burn, 3, 'phoenix buffed still sets Burning 3');
  eq(s2.player.discard.some((c) => c.kind === 'phoenixSigil'), false, 'phoenix buffed still exhausts');
  eq(typeof CARD_ART.phoenixSigil, 'string', 'phoenix sigil exists');
  eq(buildDeck(Math.random).filter((c) => c.kind === 'phoenixSigil').length, 2, 'two phoenix copies in deck');
}
// ashenArchive: 2 + min(6, discardBefore); preview reads pile pre-play, play subtracts itself back out
{
  const s = freshCase();
  eq(previewOf(s, 'ashenArchive').amount, 2, 'archive preview discard 0');
  eq(actualDamage(s, 'ashenArchive'), 2, 'archive actual discard 0');
  eq(s.player.discard.length, 1, 'archive itself lands in discard');
  const s2 = freshCase();
  s2.player.discard = [makeCard('stoneGuard'), makeCard('emberSnap'), makeCard('tideMend')];
  eq(previewOf(s2, 'ashenArchive').amount, 5, 'archive preview discard 3');
  eq(actualDamage(s2, 'ashenArchive'), 5, 'archive actual discard 3 (self excluded)');
  const s3 = freshCase();
  s3.player.discard = Array.from({ length: 9 }, () => makeCard('stoneGuard'));
  eq(previewOf(s3, 'ashenArchive').amount, 8, 'archive preview discard 9 capped +6');
  eq(actualDamage(s3, 'ashenArchive'), 8, 'archive actual discard 9 capped +6');
  const s4 = freshCase();
  s4.player.discard = [makeCard('stoneGuard'), makeCard('emberSnap'), makeCard('tideMend')];
  s4.player.ctx.played = [playedOf('kindling')];
  s4.player.ctx.kindled = true;
  s4.player.ctx.veil = true;
  s4.rival.lastPlayedElement = 'grove';
  eq(previewOf(s4, 'ashenArchive').amount, 12, 'archive preview 2+3+kindle3+veil2+adv2');
  eq(actualDamage(s4, 'ashenArchive'), 12, 'archive actual 2+3+kindle3+veil2+adv2');
  eq(typeof CARD_ART.ashenArchive, 'string', 'archive sigil exists');
  eq(buildDeck(Math.random).filter((c) => c.kind === 'ashenArchive').length, 2, 'two archive copies in deck');
}
// highwater: min(8, handBefore) + advantage; preview counts the card in hand, play adds it back
{
  const s = freshCase();
  eq(previewOf(s, 'highwater').amount, 1, 'highwater preview hand 1');
  eq(actualDamage(s, 'highwater'), 1, 'highwater actual hand 1');
  const s2 = freshCase();
  const hw = makeCard('highwater');
  s2.player.hand = [hw, makeCard('stoneGuard'), makeCard('emberSnap'), makeCard('tideMend')];
  eq(previewCardImpact(s2, s2.player, hw).amount, 4, 'highwater preview hand 4');
  const res2 = playCard(s2, s2.player, hw.uid);
  eq(res2.ok, true, 'highwater hand4 play ok');
  eq(res2.events.find((e) => e.type === 'damage').amount, 4, 'highwater actual hand 4 (self counted)');
  const s3 = freshCase();
  const hw3 = makeCard('highwater');
  s3.player.hand = [hw3, makeCard('stoneGuard'), makeCard('emberSnap'), makeCard('tideMend')];
  s3.rival.lastPlayedElement = 'flame';
  eq(previewCardImpact(s3, s3.player, hw3).amount, 6, 'highwater preview hand4 + tide advantage');
  const res3 = playCard(s3, s3.player, hw3.uid);
  eq(res3.events.find((e) => e.type === 'damage').amount, 6, 'highwater actual hand4 + advantage');
  const s4 = freshCase();
  const hw4 = makeCard('highwater');
  s4.player.hand = [hw4, ...Array.from({ length: 9 }, () => makeCard('stoneGuard'))];
  eq(previewCardImpact(s4, s4.player, hw4).amount, 8, 'highwater preview hand10 capped 8');
  const res4 = playCard(s4, s4.player, hw4.uid);
  eq(res4.events.find((e) => e.type === 'damage').amount, 8, 'highwater actual hand10 capped 8');
  eq(typeof CARD_ART.highwater, 'string', 'highwater sigil exists');
  eq(buildDeck(Math.random).filter((c) => c.kind === 'highwater').length, 2, 'two highwater copies in deck');
}
// heartthorn: exhausted grove finisher, 2 + 2 per own thorn (max +8)
{
  const s = freshCase();
  eq(previewOf(s, 'heartthorn').amount, 2, 'heartthorn preview thorns 0');
  eq(actualDamage(s, 'heartthorn'), 2, 'heartthorn actual thorns 0');
  eq(s.player.discard.some((c) => c.kind === 'heartthorn'), false, 'heartthorn exhausts');
  const s2 = freshCase();
  s2.player.thorns = 2;
  eq(previewOf(s2, 'heartthorn').amount, 6, 'heartthorn preview thorns 2');
  eq(actualDamage(s2, 'heartthorn'), 6, 'heartthorn actual thorns 2');
  const s3 = freshCase();
  s3.player.thorns = 4;
  s3.rival.lastPlayedElement = 'stone';
  s3.location = LOCATIONS.find((l) => l.kind === 'grove-hollow');
  eq(previewOf(s3, 'heartthorn').amount, 14, 'heartthorn preview 2+8+adv2+hollow2');
  eq(actualDamage(s3, 'heartthorn'), 14, 'heartthorn actual 2+8+adv2+hollow2');
  eq(typeof CARD_ART.heartthorn, 'string', 'heartthorn sigil exists');
  eq(buildDeck(Math.random).filter((c) => c.kind === 'heartthorn').length, 2, 'two heartthorn copies in deck');
}
// highwater regression: a play that completes Sun Charge must not count
// the Sigil it generates (preview reads the pre-play hand)
{
  const s = freshCase();
  s.player.charge = 2;
  s.player.ctx.played = [playedOf('tideMend')];
  const hw = makeCard('highwater');
  s.player.hand = [makeCard('stoneGuard'), hw, makeCard('emberSnap')];
  eq(previewCardImpact(s, s.player, hw).amount, 3, 'highwater charge-fill preview stays 3');
  const res = playCard(s, s.player, hw.uid);
  eq(res.events.find((e) => e.type === 'damage').amount, 3, 'highwater charge-fill actual stays 3');
  eq(s.player.hand.some((c) => c.kind === 'sunfallSigil'), true, 'sunfall still generated by the play');
}


// fusion recipes + consumption (R32)
{
  eq(findFusionRecipe('kindling','emberSnap'), 'kindledEmber', 'fuse recipe kindling+emberSnap');
  eq(findFusionRecipe('emberSnap','kindling'), 'kindledEmber', 'fuse recipe order-insensitive');
  eq(findFusionRecipe('kindling','tideMend'), null, 'fuse cross-element rejected');
  eq(findFusionRecipe('kindling','sunfallSigil'), null, 'fuse sunfall rejected');
  eq(findFusionRecipe('kindledEmber','emberSnap'), null, 'fuse already-fused rejected');
  eq(findFusionRecipe('stoneGuard','anchorstone'), 'stonewallAnchor', 'fuse stone recipe');
  eq(findFusionRecipe('glassDagger','frostSnare'), 'frostDagger', 'fuse tide recipe 6');
  eq(isFusedKind('ashPhoenix'), true, 'ashPhoenix is fused kind');
  eq(isFusedKind('emberSnap'), false, 'emberSnap not fused');
  eq(CARD_LIBRARY.kindledEmber.components.join(','), 'kindling,emberSnap', 'kindledEmber components declared');
  eq(CARD_LIBRARY.ashPhoenix.exhaust, true, 'ashPhoenix exhausts');
  for (const k of ['kindledEmber','ashPhoenix','tidalRequital','stonewallAnchor','briarwick','frostDagger']) {
    eq(typeof CARD_ART[k], 'string', 'fused sigil exists ' + k);
    eq(CARD_LIBRARY[k].fused, true, 'fused flag ' + k);
    eq(buildDeck(Math.random).some((c)=>c.kind===k), false, 'fused not in base deck ' + k);
  }
  eq(buildDeck(Math.random).length, 52, 'base deck still 52 after fused kinds added');
  // recruit + draft pools exclude fused (and sunfall for recruit)
  eq(recruitableKinds().includes('kindledEmber'), false, 'recruit pool excludes fused');
  eq(recruitableKinds().includes('sunfallSigil'), false, 'recruit pool excludes sunfall');
  eq(recruitableKinds().includes('emberSnap'), true, 'recruit pool includes base kinds');
  const fusedSet = new Set(['kindledEmber','ashPhoenix','tidalRequital','stonewallAnchor','briarwick','frostDagger']);
  for (let seed = 1; seed <= 60; seed++) {
    const duel = createDuel(seed * 13 + 5);
    for (const kind of draftChoices(duel)) eq(fusedSet.has(kind), false, 'draft pool excludes fused seed ' + seed);
  }
  // consumption: both ingredients gone, result exactly one card, deck -1
  const deckIn = [makeCard('kindling'), makeCard('emberSnap'), makeCard('stoneGuard')];
  const fused = fuseCardsInDeck(deckIn, 'kindledEmber');
  eq(fused.ok, true, 'fuse succeeds with both ingredients');
  eq(fused.cards.length, deckIn.length - 1, 'fuse deck count -1');
  eq(fused.cards.filter((c)=>c.kind==='kindledEmber').length, 1, 'fuse result count 1');
  eq(fused.cards.some((c)=>c.kind==='kindling'), false, 'fuse consumes kindling');
  eq(fused.cards.some((c)=>c.kind==='emberSnap'), false, 'fuse consumes emberSnap');
  eq(fused.cards.some((c)=>c.kind==='stoneGuard'), true, 'fuse keeps unrelated cards');
  eq(fuseCardsInDeck([makeCard('kindling')], 'kindledEmber').ok, false, 'fuse fails without both ingredients');
  eq(fuseCardsInDeck(deckIn, 'emberSnap').ok, false, 'fuse rejects non-fused result');
  // foil: consumed foil copy -> fused foil; non-foil preferred for removal
  const foilDeck = [makeCard('kindling'), makeCard('emberSnap')];
  foilDeck[0].foil = true;
  const foilFused = fuseCardsInDeck(foilDeck, 'kindledEmber');
  eq(foilFused.result.foil, true, 'fuse foil if either ingredient foil');
  const plainFused = fuseCardsInDeck([makeCard('kindling'), makeCard('emberSnap')], 'kindledEmber');
  eq(plainFused.result.foil, undefined, 'fuse plain result not foil');
  // options helper
  const opts = fusionOptionsForDeck([makeCard('kindling'), makeCard('emberSnap'), makeCard('tideMend')]);
  eq(opts.find((o)=>o.result==='kindledEmber').available, true, 'fusion options sees available recipe');
  eq(opts.find((o)=>o.result==='tidalRequital').available, false, 'fusion options sees missing recipe');
  eq(opts.length, 17, 'seventeen fusion recipes offered (Galebreaker+Soul Cairn R73)');
  // run-save (R31) roundtrips a fused card as a normal kind
  const fusedSave = deserializeRunSave(JSON.stringify(serializeRunSave({ ladderStage:2, personaIdx:2, hp:20, maxHp:30, cards:[makeCard('kindledEmber'), makeCard('kindling')], relics:[], ascension:0, difficulty:'adept' }, 9)));
  eq(fusedSave !== null && fusedSave.deck.length === 2, true, 'run-save keeps fused kind in deck');
}
// kindledEmber: 4 + chain/kindle/veil/advantage, Burning 2, kindles next flame
{
  const s = freshCase();
  eq(previewOf(s, 'kindledEmber').amount, 4, 'kindledEmber preview base');
  eq(actualDamage(s, 'kindledEmber'), 4, 'kindledEmber actual base');
  eq(s.rival.burn, 2, 'kindledEmber sets Burning 2');
  eq(s.player.ctx.kindled, true, 'kindledEmber kindles next flame');
  const s2 = freshCase();
  s2.player.ctx.played = [playedOf('kindling')];
  s2.player.ctx.kindled = true;
  s2.player.ctx.veil = true;
  s2.rival.lastPlayedElement = 'grove';
  eq(previewOf(s2, 'kindledEmber').amount, 4 + 2 + 3 + 2 + 2, 'kindledEmber preview buffed');
  eq(actualDamage(s2, 'kindledEmber'), 13, 'kindledEmber actual buffed');
}
// ashPhoenix: discard scaling frozen before play (exhaust, so no self-push), Burning 3
{
  const s = freshCase();
  s.player.discard = [makeCard('stoneGuard'), makeCard('emberSnap'), makeCard('tideMend')];
  eq(previewOf(s, 'ashPhoenix').amount, 7, 'ashPhoenix preview discard 3');
  eq(actualDamage(s, 'ashPhoenix'), 7, 'ashPhoenix actual discard 3');
  eq(s.rival.burn, 3, 'ashPhoenix sets Burning 3');
  eq(s.player.discard.some((c)=>c.kind==='ashPhoenix'), false, 'ashPhoenix exhausts not discard');
  eq(s.player.discard.length, 3, 'ashPhoenix discard unchanged by exhaust');
  const s2 = freshCase();
  s2.player.discard = Array.from({length:9}, () => makeCard('stoneGuard'));
  s2.player.ctx.played = [playedOf('kindling')];
  s2.player.ctx.kindled = true;
  s2.rival.lastPlayedElement = 'grove';
  eq(previewOf(s2, 'ashPhoenix').amount, 4 + 6 + 2 + 3 + 2, 'ashPhoenix preview capped+buffed');
  eq(actualDamage(s2, 'ashPhoenix'), 17, 'ashPhoenix actual capped+buffed');
}
// tidalRequital: heal preview==actual, shield, reflect only when hit last turn
{
  const s = freshCase();
  s.player.hp = 10;
  s.player.burn = 2;
  s.location = LOCATIONS.find((l)=>l.kind==='ember-spring');
  const p = previewOf(s, 'tidalRequital');
  eq(p.amount, 7, 'tidalRequital preview heal 4+3 burning');
  const c = makeCard('tidalRequital');
  s.player.hand = [c];
  const res = playCard(s, s.player, c.uid);
  eq(s.player.hp, 17, 'tidalRequital actual heal matches preview');
  eq(s.player.burn, 0, 'tidalRequital cleanses burning');
  eq(s.player.shield, 5, 'tidalRequital shield 5');
}

{
  const s = freshCase();
  s.player.hp = 10;
  s.player.wasHitByFoe = true;
  s.location = LOCATIONS.find((l)=>l.kind==='ember-spring');
  const c = makeCard('tidalRequital');
  s.player.hand = [c];
  const res = playCard(s, s.player, c.uid);
  eq(res.events.some((e)=>e.type==='reflected' && e.amount===5), true, 'tidalRequital reflects 5 when hit');
  eq(s.rival.hp, 25, 'tidalRequital reflect deals 5');
  const s2 = freshCase();
  s2.player.hp = 10;
  const c2 = makeCard('tidalRequital');
  s2.player.hand = [c2];
  const res2 = playCard(s2, s2.player, c2.uid);
  eq(res2.events.some((e)=>e.type==='reflected'), false, 'tidalRequital no reflect when not hit');
}
// stonewallAnchor: shield wall preview==actual with thorns + shrine + chain
{
  const s = freshCase();
  s.player.thorns = 2;
  s.player.ctx.played = [playedOf('stoneGuard')];
  s.rival.lastPlayedElement = 'tide';
  s.location = LOCATIONS.find((l)=>l.kind==='stone-shrine');
  const p = previewOf(s, 'stonewallAnchor');
  eq(p.amount, 8 + 2 + 2 + 2 + 3, 'stonewallAnchor preview buffed');
  const c = makeCard('stonewallAnchor');
  s.player.hand = [c];
  playCard(s, s.player, c.uid);
  eq(s.player.shield, p.amount, 'stonewallAnchor actual shield matches preview');
  const s2 = freshCase();
  s2.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
  eq(previewOf(s2, 'stonewallAnchor').amount, 8, 'stonewallAnchor preview base');
  eq(actualDamage(s2, 'stonewallAnchor'), 0, 'stonewallAnchor deals no damage');
  eq(s2.player.shield, 8, 'stonewallAnchor actual base shield');
}
// briarwick: shield preview==actual, thorns +3 capped 4, draw only if thorns pre-existed
{
  const s = freshCase();
  const p = previewOf(s, 'briarwick');
  eq(p.amount, 4, 'briarwick preview shield base');
  const c = makeCard('briarwick');
  s.player.hand = [c];
  playCard(s, s.player, c.uid);
  eq(s.player.shield, 4, 'briarwick actual shield matches preview');
  eq(s.player.thorns, 3, 'briarwick grows thorns 3');
  eq(s.player.hand.length, 0, 'briarwick without prior thorns draws nothing');
  const s2 = freshCase();
  s2.player.thorns = 2;
  const c2 = makeCard('briarwick');
  s2.player.hand = [c2];
  playCard(s2, s2.player, c2.uid);
  eq(s2.player.thorns, 4, 'briarwick thorns capped at 4');
  eq(s2.player.hand.length, 1, 'briarwick with prior thorns draws');
}
// frostDagger: opener bonus, snuff vs burning else shield
{
  const s = freshCase();
  s.location = LOCATIONS.find((l)=>l.kind==='ember-spring');
  eq(previewOf(s, 'frostDagger').amount, 5, 'frostDagger preview opener');
  eq(actualDamage(s, 'frostDagger'), 5, 'frostDagger actual opener');
  eq(s.player.shield, 3, 'frostDagger shields when foe not burning');
  const s2 = freshCase();
  s2.location = LOCATIONS.find((l)=>l.kind==='ember-spring');
  s2.player.ctx.played = [playedOf('emberSnap')];
  s2.rival.burn = 2;
  eq(previewOf(s2, 'frostDagger').amount, 2, 'frostDagger preview later vs burning');
  eq(actualDamage(s2, 'frostDagger'), 2, 'frostDagger actual later vs burning');
  eq(s2.rival.burn, 1, 'frostDagger snuffs 1 burning');
  eq(s2.player.shield, 0, 'frostDagger no shield when foe burning');
}


// loop bosses rotation + identity (R33)
{
  eq(LOOP_BOSSES.length, 9, 'nine loop bosses (Sef R77)');
  eq(loopBossForStage(6, 7), null, 'ladder finale stage 6 is not a loop boss');
  eq(loopBossForStage(7, 7), null, 'stage 7 opens gauntlet, not boss');
  eq(loopBossForStage(15, 8).id, 'maela', 'loop 1 boss is Maela (roster 8, R56)');
  eq(loopBossForStage(23, 8).id, 'mirren', 'loop 2 boss is Mirren');
  eq(loopBossForStage(31, 8).id, 'varro', 'loop 3 boss is Varro');
  eq(loopBossForStage(39, 8).id, 'kettil', 'loop 4 boss is Kettil');
  eq(loopBossForStage(47, 8).id, 'ysolt', 'loop 5 boss is Ysolt (R53)');
  for (const boss of LOOP_BOSSES) {
    eq(RIVAL_PERSONAS.some((persona) => persona.id === boss.id), false, 'boss not a selectable persona ' + boss.id);
    eq(boss.lines.length, 4, 'boss has 4 lines ' + boss.id);
    eq(typeof boss.trait, 'string', 'boss trait named ' + boss.id);
    eq(boss.hp > 0, true, 'boss hp positive ' + boss.id);
  }
  eq(LOOP_BOSSES.map((b)=>b.trait).sort().join(','), 'bell,crowned,drainward,echo,enrage,hush,mantle,mirror,tithe', 'boss traits incl. mantle (Ossa R67)');
}
// enrage trait: inactive above half, active at/below half (+1 energy)
{
  const s = createDuel(3, { rivalName: 'Maela', personaId: 'maela', trait: 'enrage', rivalHp: 40 });
  s.rival.hp = 21;
  let events = beginTurn(s, s.rival);
  eq(s.rival.energy, 3, 'enrage inactive above half HP');
  eq(events.some((e)=>e.type==='enrage'), false, 'enrage no event above half');
  s.rival.hp = 20;
  events = beginTurn(s, s.rival);
  eq(s.rival.energy, 4, 'enrage active at half HP gives +1 energy');
  eq(events.some((e)=>e.type==='enrage'), true, 'enrage event at half');
  s.rival.hp = 5;
  events = beginTurn(s, s.rival);
  eq(s.rival.energy, 4, 'enrage active below half HP');
  const plain = createDuel(3, { rivalName: 'Vesper', personaId: 'vesper', rivalHp: 40 });
  plain.rival.hp = 5;
  beginTurn(plain, plain.rival);
  eq(plain.rival.energy, 3, 'no enrage without the trait');
}
// mirror trait: matching last elements grants +1 energy/+2 shield, otherwise nothing
{
  const s = createDuel(3, { rivalName: 'Mirren', personaId: 'mirren', trait: 'mirror', rivalHp: 34 });
  s.player.lastPlayedElement = 'flame';
  s.rival.lastPlayedElement = 'flame';
  let events = beginTurn(s, s.rival);
  eq(s.rival.energy, 4, 'mirror match gives +1 energy');
  eq(s.rival.shield, 2, 'mirror match gives +2 shield');
  eq(events.some((e)=>e.type==='mirror'), true, 'mirror event on match');
  const s2 = createDuel(3, { rivalName: 'Mirren', personaId: 'mirren', trait: 'mirror', rivalHp: 34 });
  s2.player.lastPlayedElement = 'flame';
  s2.rival.lastPlayedElement = 'stone';
  events = beginTurn(s2, s2.rival);
  eq(s2.rival.energy, 3, 'mirror mismatch no energy bonus');
  eq(s2.rival.shield, 0, 'mirror mismatch no shield bonus');
  eq(events.some((e)=>e.type==='mirror'), false, 'mirror mismatch no event');
  const s3 = createDuel(3, { rivalName: 'Mirren', personaId: 'mirren', trait: 'mirror', rivalHp: 34 });
  s3.player.lastPlayedElement = null;
  s3.rival.lastPlayedElement = null;
  beginTurn(s3, s3.rival);
  eq(s3.rival.energy, 3, 'mirror with no history no bonus');
}
// crowned trait: 2 starting relics + first-card tax on the player only
{
  const s = createDuel(3, { rivalName: 'Varro', personaId: 'varro', trait: 'crowned', rivalHp: 36 });
  eq(s.rival.relics.length, 2, 'crowned boss starts with exactly 2 relics');
  s.location = LOCATIONS.find((l)=>l.kind==='ember-spring');
  const guard = makeCard('stoneGuard');
  s.player.ctx.played = [];
  eq(effectiveCost(s, s.player, guard), 2, 'crown tax: first card costs +1');
  s.player.ctx.played = [playedOf('kindling')];
  eq(effectiveCost(s, s.player, guard), 1, 'crown tax lifted after first card');
  const kindle = makeCard('kindling');
  s.player.ctx.played = [];
  eq(effectiveCost(s, s.player, kindle), 1, 'crown tax applies to free Kindling first');
  s.rival.ctx.played = [];
  eq(effectiveCost(s, s.rival, guard), 1, 'crown tax never applies to the boss');
  const plain = createDuel(3, { rivalName: 'Vesper' });
  plain.location = LOCATIONS.find((l)=>l.kind==='ember-spring');
  plain.player.ctx.played = [];
  eq(effectiveCost(plain, plain.player, makeCard('stoneGuard')), 1, 'no crown tax without crowned boss');
}
// boss intent banners name each trait
{
  const e = createDuel(3, { rivalName: 'Maela', personaId: 'maela', trait: 'enrage', rivalHp: 40 });
  e.rival.hp = 15;
  const enrageIntent = previewIntent(e);
  eq(enrageIntent.kind, 'enrage', 'intent enrage kind below half');
  eq(enrageIntent.text.includes('ENRAGED'), true, 'intent enrage text readable');
  const m = createDuel(3, { rivalName: 'Mirren', personaId: 'mirren', trait: 'mirror', rivalHp: 34 });
  m.player.lastPlayedElement = 'tide';
  m.rival.lastPlayedElement = 'tide';
  const mirrorIntent = previewIntent(m);
  eq(mirrorIntent.kind, 'mirror', 'intent mirror kind on element match');
  eq(mirrorIntent.text.includes('Tide'), true, 'intent mirror names the element');
  const v = createDuel(3, { rivalName: 'Varro', personaId: 'varro', trait: 'crowned', rivalHp: 36 });
  const crownIntent = previewIntent(v);
  eq(crownIntent.kind, 'crowned', 'intent crowned kind');
  eq(crownIntent.text.includes('first card'), true, 'intent crowned explains the tax');
}
// boss relic pool: separate from normal drafts, draft offers unowned boss relics
{
  eq(BOSS_RELIC_IDS.length >= 3, true, 'boss relic pool has at least 3');
  for (const seed of [1, 7, 42, 99]) {
    const duel = createDuel(seed * 31);
    for (let i = 0; i < 12; i++) {
      for (const id of pickRelicChoices(duel, duel.player)) eq(BOSS_RELIC_IDS.includes(id), false, 'normal relic draft excludes boss relics');
    }
  }
  const s = createDuel(11);
  const choices = pickBossRelicChoices(s, s.player);
  eq(choices.length, 3, 'boss draft offers 3 choices');
  eq(choices.every((id)=>BOSS_RELIC_IDS.includes(id)), true, 'boss draft only boss relics');
  for (const id of [...choices]) applyRelic(s.player, id);
  for (const id of BOSS_RELIC_IDS) applyRelic(s.player, id);
  eq(pickBossRelicChoices(s, s.player).length, 0, 'boss draft empty once all owned');
}
// dawnFlask: chain plays charge +2 (capped 3), damage previews unchanged
{
  const s = freshCase();
  applyRelic(s.player, 'dawnFlask');
  s.player.ctx.played = [playedOf('emberSnap')];
  eq(previewOf(s, 'emberSnap').amount, 5, 'dawnFlask emberSnap preview unchanged 3+chain2');
  eq(actualDamage(s, 'emberSnap'), 5, 'dawnFlask emberSnap actual unchanged');
  eq(s.player.charge, 2, 'dawnFlask chain charges +2');
  const s2 = freshCase();
  applyRelic(s2.player, 'dawnFlask');
  s2.player.charge = 2;
  s2.player.ctx.played = [playedOf('emberSnap')];
  actualDamage(s2, 'emberSnap');
  eq(s2.player.charge, 3, 'dawnFlask charge capped at 3');
  const s3 = freshCase();
  s3.player.ctx.played = [playedOf('emberSnap')];
  actualDamage(s3, 'emberSnap');
  eq(s3.player.charge, 1, 'no flask: chain charges +1');
}
// ashenLedger: +1 per 3 discard on Archive + Phoenix, preview==play
{
  const s = freshCase();
  applyRelic(s.player, 'ashenLedger');
  s.player.discard = Array.from({length:6}, () => makeCard('stoneGuard'));
  eq(previewOf(s, 'ashenArchive').amount, 2 + 6 + 2, 'ashenLedger archive preview discard6');
  eq(actualDamage(s, 'ashenArchive'), 10, 'ashenLedger archive actual discard6');
  const s2 = freshCase();
  applyRelic(s2.player, 'ashenLedger');
  s2.player.discard = Array.from({length:6}, () => makeCard('stoneGuard'));
  eq(previewOf(s2, 'ashPhoenix').amount, 4 + 6 + 2, 'ashenLedger phoenix preview discard6');
  eq(actualDamage(s2, 'ashPhoenix'), 12, 'ashenLedger phoenix actual discard6');
  const s3 = freshCase();
  s3.player.discard = Array.from({length:6}, () => makeCard('stoneGuard'));
  eq(previewOf(s3, 'ashenArchive').amount, 8, 'no ledger: archive preview discard6 plain');
}
// briarHeart: thorn bite +2
{
  const s = freshCase();
  applyRelic(s.player, 'briarHeart');
  s.player.thorns = 2;
  const e = makeCard('emberSnap');
  s.rival.hand = [e];
  s.rival.energy = 6;
  const res = playCard(s, s.rival, e.uid);
  const bite = res.events.find((ev)=>ev.type==='thorns');
  eq(bite.amount, 4, 'briarHeart bite is thorns+2');
  const s2 = freshCase();
  s2.player.thorns = 2;
  const e2 = makeCard('emberSnap');
  s2.rival.hand = [e2];
  s2.rival.energy = 6;
  const res2 = playCard(s2, s2.rival, e2.uid);
  eq(res2.events.find((ev)=>ev.type==='thorns').amount, 2, 'no briarHeart: bite is plain thorns');
}
// run-save accepts boss relics (R31 validation includes the full library)
{
  const loaded = deserializeRunSave(JSON.stringify(serializeRunSave({ ladderStage: 14, personaIdx: 0, hp: 18, maxHp: 30, cards: [makeCard('kindling')], relics: ['dawnFlask', 'briarHeart'], ascension: 1, difficulty: 'adept' }, 5)));
  eq(loaded !== null, true, 'run-save accepts boss relics');
  eq(loaded.relics.join(','), 'dawnFlask,briarHeart', 'run-save keeps boss relics');
}


// story chapters (R34): every warden and boss has intro + victory text
{
  for (const persona of RIVAL_PERSONAS) {
    eq(typeof WARDEN_STORY[persona.id].intro, 'string', 'warden story intro ' + persona.id);
    eq(WARDEN_STORY[persona.id].intro.length > 20, true, 'warden intro substantive ' + persona.id);
    eq(WARDEN_STORY[persona.id].victory.length > 20, true, 'warden victory substantive ' + persona.id);
  }
  for (const boss of LOOP_BOSSES) {
    eq(typeof BOSS_STORY[boss.id].intro, 'string', 'boss story intro ' + boss.id);
    eq(BOSS_STORY[boss.id].victory.length > 20, true, 'boss victory substantive ' + boss.id);
  }
  const ch0 = chapterForStage(0, 7);
  eq(ch0.title.startsWith('Chapter I'), true, 'chapter 1 is Roman I');
  eq(ch0.title.includes('Vesper'), true, 'chapter 1 names Vesper');
  eq(ch0.personaId, 'vesper', 'chapter 1 persona');
  eq(ch0.loop, 0, 'ladder loop is 0');
  const ch6 = chapterForStage(6, 7);
  eq(ch6.title.startsWith('Chapter VII'), true, 'chapter 7 is Roman VII');
  eq(ch6.personaId, 'mira', 'chapter 7 is Mira');
  const ch7 = chapterForStage(7, 7);
  eq(ch7.title.startsWith('Gauntlet Loop 1'), true, 'gauntlet retells chapters with loop');
  eq(ch7.personaId, 'vesper', 'gauntlet loop 1 opens with Vesper again');
  eq(chapterForStage(-1, 7), null, 'negative stage has no chapter');
  eq(bossChapterForStage(6, 7), null, 'ladder finale has no boss chapter');
  eq(bossChapterForStage(13, 7).title.includes('Maela'), true, 'boss chapter loop 1 is Maela');
  eq(bossChapterForStage(13, 7).text.includes('half'), true, 'Maela intro explains enrage threshold');
  eq(bossChapterForStage(20, 7).bossId, 'mirren', 'boss chapter loop 2 Mirren');
  eq(bossChapterForStage(20, 7).text.includes('Match'), true, 'Mirren intro explains mirror');
  eq(bossChapterForStage(27, 7).bossId, 'varro', 'boss chapter loop 3 Varro');
  eq(bossChapterForStage(27, 7).text.includes('tax'), true, 'Varro intro explains crown tax');
  eq(storyVictoryForStage(0, 7).includes('Ember Spark freed'), true, 'vesper victory line');
  eq(storyVictoryForStage(6, 7).includes('Emberheart blazes'), true, 'mira victory lights the Emberheart');
  eq(storyVictoryForStage(13, 7), BOSS_STORY.maela.victory, 'boss victory line on boss stage');
  eq(storyVictoryForStage(7, 7), WARDEN_STORY.vesper.victory, 'gauntlet victory reuses warden line');
  const next0 = nextBossInfo(0, 7);
  eq(next0.stage, 13, 'next boss from ladder start is stage 13');
  eq(next0.boss.id, 'maela', 'next boss from start is Maela');
  eq(nextBossInfo(14, 7).boss.id, 'mirren', 'next boss after loop 1 is Mirren at 20');
  eq(nextBossInfo(28, 7).stage, 34, 'next boss after loop 3 wraps to stage 34');
  eq(nextBossInfo(13, 7).stage, 13, 'next bossinfo at boss stage is itself');
}


// deployment hints (R35): sequencing reads for the hover bar
{
  const hintFor = (state, kind) => {
    const card = state.player.hand.find((held) => held.kind === kind);
    return deploymentHint(state, state.player, card);
  };
  const duel = createDuel(11);
  duel.location = LOCATIONS.find((l)=>l.kind==='ember-spring');
  duel.player.energy = 6;
  duel.player.hand = [makeCard('kindling'), makeCard('emberSnap')];
  duel.player.ctx.played = [];
  duel.player.ctx.kindled = false;
  eq(hintFor(duel, 'emberSnap').includes('Kindle first'), true, 'hint: kindle before flame payoff');
  duel.player.ctx.kindled = true;
  eq(hintFor(duel, 'emberSnap').includes('Kindle first'), false, 'hint: no kindle-first once kindled');
  duel.player.ctx.kindled = false;
  duel.player.hand = [makeCard('emberSnap')];
  const plain = hintFor(duel, 'emberSnap');
  eq(plain.startsWith('Ember Snap') && plain.includes('◆0'), true, 'hint: plain read names cost');
  eq(plain.includes('HITS'), true, 'hint: plain read includes live preview');
  duel.player.energy = 0;
  duel.player.hand = [makeCard('stoneGuard')];
  eq(hintFor(duel, 'stoneGuard').includes('(have 0)'), true, 'hint: unaffordable names energy');
  duel.player.energy = 6;
  duel.player.hand = [makeCard('sunfallSigil')];
  duel.player.charge = 1;
  eq(hintFor(duel, 'sunfallSigil').includes('Sun 1/3'), true, 'hint: sunfall charge shortfall');
  duel.player.hand = [makeCard('burstbloom'), makeCard('galeStep')];
  duel.player.ctx.played = [];
  eq(hintFor(duel, 'burstbloom').includes('cheap plays first'), true, 'hint: burstbloom sequencing');
  duel.player.hand = [makeCard('glassDagger')];
  duel.player.ctx.played = [playedOf('emberSnap')];
  eq(hintFor(duel, 'glassDagger').includes('opener bonus gone'), true, 'hint: dagger opener spent');
  duel.player.hand = [makeCard('thornbloom'), makeCard('thornwick')];
  duel.player.ctx.played = [];
  duel.player.thorns = 0;
  eq(hintFor(duel, 'thornbloom').includes('grow Thorns first'), true, 'hint: thornbloom wants thorns grown');
  duel.player.hand = [makeCard('counterwave')];
  duel.player.wasHitByFoe = false;
  eq(hintFor(duel, 'counterwave').includes('no reflect yet'), true, 'hint: counterwave reflect arming');
  eq(deploymentHint(duel, duel.player, null), '', 'hint: null card gives empty read');
}
// distinct portraits per duelist incl. bosses (R35, static wiring)
{
  const html = readFileSync(new URL('../game/index.html', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../game/styles.css', import.meta.url), 'utf8');
  const render = readFileSync(new URL('../game/render/render.js', import.meta.url), 'utf8');
  for (const id of ['vesper','bramble','odile','sable','ivo','kael','mira','maela','mirren','varro']) {
    eq(html.includes('id="pv-' + id + '"'), true, 'portrait variant exists ' + id);
    eq(css.includes('#game-root.rival-' + id + ' #pv-' + id), true, 'portrait CSS shows ' + id);
    eq(render.includes("'" + id + "'"), true, 'render toggles rival class ' + id);
  }
  eq(css.includes('hue-rotate'), false, 'old hue-rotate portrait filters removed');
  eq(html.includes('id="deploy-bar"'), true, 'deploy bar element exists');
  eq(render.includes('deploymentHint(state, player, hovered)'), true, 'render feeds deployment hint');
}


// drag-to-play wiring + settled-hand/cache optimizations (R36, static)
{
  const main = readFileSync(new URL('../game/app/main.js', import.meta.url), 'utf8');
  const render = readFileSync(new URL('../game/render/render.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../game/styles.css', import.meta.url), 'utf8');
  eq(main.includes('drag-ghost'), true, 'drag ghost built in main');
  eq(main.includes('setPointerCapture'), true, 'drag uses pointer capture');
  eq(main.includes('isDropPoint'), true, 'drag drop zone helper exists');
  eq(main.includes('DRAG_THRESHOLD'), true, 'drag threshold guards clicks');
  eq(main.includes("playPlayerCard(uid)"), true, 'drop reuses the guarded play path');
  eq(css.includes('.drag-ghost'), true, 'drag ghost styled');
  eq(css.includes('#rival-portrait.drop-target'), true, 'drop target highlight styled');
  eq(css.includes('touch-action: none'), true, 'touch drag not hijacked by scrolling');
  eq(render.includes("classes += ' settled'"), true, 'settled class for previously dealt cards');
  eq(render.includes('lastHandUids = new Set(displayHand'), true, 'settled uid set tracked');
  eq(css.includes('.hand-card.settled'), true, 'settled cards skip deal animation');
  for (const cacheVar of ['lastHpKey', 'lastPileKey', 'lastRoundLabelText', 'lastRivalNameKey', 'lastEndTurnKey', 'lastPowerKey']) {
    eq(render.includes(cacheVar), true, 'render write cache ' + cacheVar);
  }
}


// element spirits + symbol-first table (R37)
{
  eq(Object.keys(ELEMENT_SPIRITS).length, 4, 'four element spirits');
  const spiritNames = new Set();
  for (const elementKey of Object.keys(ELEMENTS)) {
    const spirit = spiritForElement(elementKey);
    eq(typeof spirit.name, 'string', 'spirit named for ' + elementKey);
    eq(spiritNames.has(spirit.name), false, 'spirit names unique ' + elementKey);
    spiritNames.add(spirit.name);
    eq(typeof spirit.title, 'string', 'spirit titled ' + elementKey);
    eq(ELEMENTS[elementKey].strongVs !== elementKey, true, 'spirit element beats another ' + elementKey);
  }
  eq(spiritForElement('flame').name, 'Kindra', 'flame spirit is Kindra');
  eq(spiritForElement('unknown-element').name, 'Kindra', 'unknown element falls back to flame spirit');
  const html = readFileSync(new URL('../game/index.html', import.meta.url), 'utf8');
  const render = readFileSync(new URL('../game/render/render.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../game/styles.css', import.meta.url), 'utf8');
  const main = readFileSync(new URL('../game/app/main.js', import.meta.url), 'utf8');
  eq(html.includes('id="spirit-box"'), true, 'spirit box element exists');
  eq(html.includes('id="intent-icon"'), true, 'intent icon element exists');
  eq(html.includes('id="element-spirits"'), true, 'spirits gallery element exists');
  eq(html.includes('Read the table by symbols'), true, 'symbol legend heading exists');
  eq(render.includes('spiritArtSvg'), true, 'spirit faces rendered');
  eq(render.includes("elementIconSvg(card.element, 'card-el-icon')"), true, 'cards carry element glyph');
  eq(render.includes("chipIconSvg('stoneGuard'"), true, 'shield chip has glyph');
  eq(render.includes('INTENT_ART'), true, 'intent glyph map exists');
  eq(main.includes('buildElementSpirits'), true, 'spirits gallery built in main');
  eq(css.includes('.spirit-box'), true, 'spirit box styled');
  eq(css.includes('.chip-icon'), true, 'chip icons styled');
  eq(css.includes('.legend-grid'), true, 'symbol legend styled');
}


// new verbs (R38): weakness lifecycle, ember tithe, rainbow prism
{
  for (const k of ['dullmist','emberTithe','rainbowPrism']) {
    eq(typeof CARD_ART[k], 'string', 'new verb sigil ' + k);
    eq(buildDeck(Math.random).some((c)=>c.kind===k), false, 'new verb not in base deck ' + k);
  }
  eq(buildDeck(Math.random).length, 52, 'base deck stays 52 with draft-only verbs');
  const seenDraft = new Set();
  for (let seed = 1; seed <= 300; seed++) {
    const duel = createDuel(seed * 17 + 3);
    for (const kind of draftChoices(duel)) seenDraft.add(kind);
    for (const kind of draftChoices(duel, ['dullmist'])) eq(kind === 'dullmist', false, 'rival draft excludes dullmist');
  }
  for (const k of ['dullmist','emberTithe','rainbowPrism']) eq(seenDraft.has(k), true, 'player draft pool includes ' + k);
}
// dullmist: 1 (+adv2), weak stacks to 2, next hit -3 spent once per stack
{
  const s = freshCase();
  s.location = LOCATIONS.find((l)=>l.kind==='ember-spring');
  eq(previewOf(s, 'dullmist').amount, 1, 'dullmist preview base');
  eq(actualDamage(s, 'dullmist'), 1, 'dullmist actual base');
  eq(s.rival.weak, 1, 'dullmist weakens rival 1');
  const snap = makeCard('dullmist');
  s.player.hand = [snap];
  const res = playCard(s, s.player, snap.uid);
  eq(s.rival.weak, 2, 'dullmist stacks to 2');
  const snap2 = makeCard('dullmist');
  s.player.hand = [snap2];
  playCard(s, s.player, snap2.uid);
  eq(s.rival.weak, 2, 'dullmist weak capped at 2');
  eq(res.events.some((e)=>e.type==='weak-applied'), true, 'weak-applied event emitted');
  // rival weakened hit: preview (wrapper) and actual both -3
  const rs = freshCase();
  rs.rival.weak = 1;
  rs.rival.energy = 6;
  const rc = makeCard('emberSnap');
  rs.rival.hand = [rc];
  eq(previewCardImpact(rs, rs.rival, rc).amount, 0, 'weakened preview 3-3=0');
  const rres = playCard(rs, rs.rival, rc.uid);
  eq(rres.events.some((e)=>e.type==='weakened' && e.amount===3), true, 'weakened event on rival hit');
  eq(rres.events.some((e)=>e.type==='damage'), false, 'weakened 3-hit swallowed whole');
  eq(rs.rival.weak, 0, 'weak stack spent on that hit');
  // second rival hit now lands full
  const rc2 = makeCard('emberSnap');
  rs.rival.hand = [rc2];
  const rres2 = playCard(rs, rs.rival, rc2.uid);
  eq(rres2.events.find((e)=>e.type==='damage').amount, 5, 'unweakened hit lands full again (3 + chain 2 from the first Snap)');
  // shield-only play does not spend weakness
  const ws = freshCase();
  ws.rival.weak = 1;
  ws.rival.energy = 6;
  const wc = makeCard('stoneGuard');
  ws.rival.hand = [wc];
  playCard(ws, ws.rival, wc.uid);
  eq(ws.rival.weak, 1, 'weak persists through a non-hit card');
  // partial cut: 2-damage hit becomes 0 but still spends the stack
  const ps = freshCase();
  ps.rival.weak = 1;
  ps.rival.energy = 6;
  const pc = makeCard('glassDagger');
  ps.rival.hand = [pc];
  ps.rival.ctx.played = [];
  const pres = playCard(ps, ps.rival, pc.uid);
  eq(pres.events.find((e)=>e.type==='damage').amount, 2, 'weak cuts 5-hit to 2 (2+chain0+3opener-3)');
  eq(ps.rival.weak, 0, 'partial weak stack spent');
}
// emberTithe: self-burning payoff, preview == actual in both burn states
{
  const s = freshCase();
  s.location = LOCATIONS.find((l)=>l.kind==='ember-spring');
  eq(previewOf(s, 'emberTithe').amount, 3, 'tithe preview burn 0');
  eq(actualDamage(s, 'emberTithe'), 3, 'tithe actual burn 0');
  eq(s.player.burn, 2, 'tithe sets self Burning 2');
  const s2 = freshCase();
  s2.location = LOCATIONS.find((l)=>l.kind==='ember-spring');
  s2.player.burn = 2;
  eq(previewOf(s2, 'emberTithe').amount, 7, 'tithe preview burn 2 pays +4');
  eq(actualDamage(s2, 'emberTithe'), 7, 'tithe actual burn 2 pays +4');
  eq(s2.player.burn, 4, 'tithe stacks self Burning to 4');
  const s3 = freshCase();
  s3.location = LOCATIONS.find((l)=>l.kind==='ember-spring');
  s3.player.burn = 3;
  s3.player.ctx.played = [playedOf('kindling')];
  s3.player.ctx.kindled = true;
  s3.rival.lastPlayedElement = 'grove';
  eq(previewOf(s3, 'emberTithe').amount, 3 + 6 + 2 + 3 + 2, 'tithe preview capped+buffed');
  eq(actualDamage(s3, 'emberTithe'), 16, 'tithe actual capped+buffed');
  const s4 = freshCase();
  s4.player.burn = 4;
  s4.player.hp = 30;
  beginTurn(s4, s4.player);
  eq(s4.player.hp, 26, 'self-burning ticks at turn start like any burning');
}
// rainbowPrism: +2 per distinct element already played (max +6), hollow +2
{
  const s = freshCase();
  s.location = LOCATIONS.find((l)=>l.kind==='ember-spring');
  eq(previewOf(s, 'rainbowPrism').amount, 2, 'prism preview no elements yet');
  eq(actualDamage(s, 'rainbowPrism'), 2, 'prism actual no elements yet');
  const s2 = freshCase();
  s2.location = LOCATIONS.find((l)=>l.kind==='ember-spring');
  s2.player.ctx.played = [playedOf('emberSnap'), playedOf('tideMend')];
  eq(previewOf(s2, 'rainbowPrism').amount, 6, 'prism preview two elements');
  eq(actualDamage(s2, 'rainbowPrism'), 6, 'prism actual two elements');
  const s3 = freshCase();
  s3.location = LOCATIONS.find((l)=>l.kind==='grove-hollow');
  s3.player.ctx.played = [playedOf('emberSnap'), playedOf('tideMend'), playedOf('stoneGuard'), playedOf('thornwick')];
  s3.rival.lastPlayedElement = 'stone';
  eq(previewOf(s3, 'rainbowPrism').amount, 2 + 6 + 2 + 2, 'prism preview capped+adv+hollow');
  eq(actualDamage(s3, 'rainbowPrism'), 12, 'prism actual capped+adv+hollow');
}
// rival sequencing for the new damage verbs
{
  const s = createDuel(5);
  s.rival.hand = [makeCard('stoneGuard'), makeCard('emberTithe')];
  s.rival.energy = 6;
  s.rival.ctx.played = [];
  const pick = pickNextRivalCard(s);
  eq(pick && pick.kind, 'emberTithe', 'rival plays ember tithe over a plain guard');
}
// deployment hints for the new verbs
{
  const s = createDuel(11);
  s.player.energy = 6;
  s.player.burn = 0;
  s.player.hand = [makeCard('emberTithe')];
  eq(deploymentHint(s, s.player, s.player.hand[0]).includes('no self-Burning yet'), true, 'hint: tithe without burn');
  s.player.hand = [makeCard('dullmist')];
  s.rival.weak = 2;
  eq(deploymentHint(s, s.player, s.player.hand[0]).includes('cap at 2'), true, 'hint: dullmist at weak cap');
  s.player.hand = [makeCard('rainbowPrism')];
  s.player.ctx.played = [];
  eq(deploymentHint(s, s.player, s.player.hand[0]).includes('play it late'), true, 'hint: prism opener warning');
}


// second locations per element (R39)
{
  eq(LOCATIONS.length, 32, 'thirty-two table seats (three eighth seats R87)');
  for (const elementKey of Object.keys(ELEMENTS)) {
    eq(LOCATIONS.filter((l)=>l.element===elementKey).length, 8, 'seats for ' + elementKey + ' (eight per element R87)');
  }
  const kinds = new Set(LOCATIONS.map((l)=>l.kind));
  for (const k of ['cinder-stage','moonlit-tide','thorn-garden','rune-circle']) eq(kinds.has(k), true, 'new seat exists ' + k);
}
// cinder-stage: flame hits +1 central, preview == actual
{
  const s = freshCase();
  s.location = LOCATIONS.find((l)=>l.kind==='cinder-stage');
  eq(previewOf(s, 'emberSnap').amount, 4, 'cinder stage preview flame +1');
  eq(actualDamage(s, 'emberSnap'), 4, 'cinder stage actual flame +1');
  const s2 = freshCase();
  s2.location = LOCATIONS.find((l)=>l.kind==='ember-spring');
  eq(previewOf(s2, 'emberSnap').amount, 3, 'no cinder bonus at ember spring');
  eq(actualDamage(s2, 'emberSnap'), 3, 'ember spring actual plain');
  const s3 = freshCase();
  s3.location = LOCATIONS.find((l)=>l.kind==='cinder-stage');
  eq(previewOf(s3, 'stoneGuard').amount, 6, 'cinder stage does not buff stone shield preview');
  const c3 = makeCard('stoneGuard');
  s3.player.hand = [c3];
  playCard(s3, s3.player, c3.uid);
  eq(s3.player.shield, 6, 'cinder stage does not buff stone shield actual');
}
// rune-circle: stone shield +1 central, preview == actual
{
  const s = freshCase();
  s.location = LOCATIONS.find((l)=>l.kind==='rune-circle');
  eq(previewOf(s, 'stoneGuard').amount, 7, 'rune circle preview stone shield +1');
  const c = makeCard('stoneGuard');
  s.player.hand = [c];
  playCard(s, s.player, c.uid);
  eq(s.player.shield, 7, 'rune circle actual stone shield +1');
  const s2 = freshCase();
  s2.location = LOCATIONS.find((l)=>l.kind==='rune-circle');
  eq(previewOf(s2, 'runeWard').amount, 5, 'rune circle preview rune ward shield 4+1');
  const c2 = makeCard('runeWard');
  s2.player.hand = [c2];
  playCard(s2, s2.player, c2.uid);
  eq(s2.player.shield, 5, 'rune circle actual rune ward shield 4+1');
  const s3 = freshCase();
  s3.location = LOCATIONS.find((l)=>l.kind==='rune-circle');
  eq(previewOf(s3, 'thornwick').amount, 3, 'rune circle does not buff grove shield preview');
}
// thorn-garden: thorns grow +1 stronger at every source
{
  const s = freshCase();
  s.location = LOCATIONS.find((l)=>l.kind==='thorn-garden');
  eq(previewOf(s, 'briarPatch').label, 'THORNS', 'thorn garden briar preview label');
  eq(previewOf(s, 'briarPatch').amount, 3, 'thorn garden briar preview thorns 3');
  const c = makeCard('briarPatch');
  s.player.hand = [c];
  playCard(s, s.player, c.uid);
  eq(s.player.thorns, 3, 'thorn garden briar actual thorns 3');
  const s2 = freshCase();
  s2.location = LOCATIONS.find((l)=>l.kind==='thorn-garden');
  const c2 = makeCard('thornwick');
  s2.player.hand = [c2];
  playCard(s2, s2.player, c2.uid);
  eq(s2.player.thorns, 3, 'thorn garden thornwick thorns 3');
  const s3 = freshCase();
  s3.location = LOCATIONS.find((l)=>l.kind==='ember-spring');
  const c3 = makeCard('briarPatch');
  s3.player.hand = [c3];
  playCard(s3, s3.player, c3.uid);
  eq(s3.player.thorns, 2, 'no garden: briar thorns plain 2');
}
// moonlit-tide: reflections +3, preview == actual
{
  const s = freshCase();
  s.location = LOCATIONS.find((l)=>l.kind==='moonlit-tide');
  s.player.wasHitByFoe = true;
  s.rival.shield = 0;
  const p = previewOf(s, 'counterwave');
  eq(p.label, 'REFLECTS', 'moonlit counterwave preview label');
  eq(p.amount, 8, 'moonlit counterwave preview reflects 8');
  const c = makeCard('counterwave');
  s.player.hand = [c];
  const hpBefore = s.rival.hp;
  const res = playCard(s, s.player, c.uid);
  const dmg = res.events.filter((e)=>e.type==='damage');
  eq(dmg[dmg.length-1].amount, 8, 'moonlit counterwave actual reflect 8');
  eq(s.rival.hp, hpBefore - 8, 'moonlit reflect hp delta matches');
  const s2 = freshCase();
  s2.location = LOCATIONS.find((l)=>l.kind==='ember-spring');
  s2.player.wasHitByFoe = true;
  eq(previewOf(s2, 'counterwave').amount, 5, 'no moonlit: reflect plain 5');
}
// loop mutators: pools, glass table, iron tithe, ember debt
{
  eq(MUTATOR_IDS.length, 12, 'twelve mutators (Burn Tithe R87)');
  for (const seed of [2, 9, 31]) {
    const duel = createDuel(seed * 13);
    for (let i = 0; i < 8; i++) {
      for (const id of pickRelicChoices(duel, duel.player)) eq(MUTATOR_IDS.includes(id), false, 'normal draft excludes mutators');
    }
  }
  const s = createDuel(11);
  const muts = pickMutatorChoices(s, s.player);
  eq(muts.length, 3, 'mutator draft offers 3');
  eq(muts.every((id)=>MUTATOR_IDS.includes(id)), true, 'mutator draft only mutators');
  for (const id of [...muts]) applyRelic(s.player, id);
  for (const id of MUTATOR_IDS) applyRelic(s.player, id);
  eq(pickMutatorChoices(s, s.player).length, 0, 'mutator draft empty once all owned');
}
{
  const s = freshCase();
  applyRelic(s.player, 'glassTable');
  s.location = LOCATIONS.find((l)=>l.kind==='ember-spring');
  eq(previewOf(s, 'emberSnap').amount, 4, 'glass table preview hit +1');
  eq(actualDamage(s, 'emberSnap'), 4, 'glass table actual hit +1');
  const h = freshCase();
  applyRelic(h.player, 'glassTable');
  h.location = LOCATIONS.find((l)=>l.kind==='ember-spring');
  h.player.hp = 10;
  eq(previewOf(h, 'tideMend').amount, 2, 'glass table preview heal halved 4->2');
  const hc = makeCard('tideMend');
  h.player.hand = [hc];
  playCard(h, h.player, hc.uid);
  eq(h.player.hp, 12, 'glass table actual heal halved');
}
{
  const s = freshCase();
  applyRelic(s.player, 'ironTithe');
  s.location = LOCATIONS.find((l)=>l.kind==='ember-spring');
  eq(previewOf(s, 'stoneGuard').amount, 4, 'iron tithe preview shield 6-2');
  const c = makeCard('stoneGuard');
  s.player.hand = [c];
  playCard(s, s.player, c.uid);
  eq(s.player.shield, 4, 'iron tithe actual shield 6-2');
  const floorCase = freshCase();
  applyRelic(floorCase.player, 'ironTithe');
  floorCase.location = LOCATIONS.find((l)=>l.kind==='ember-spring');
  eq(previewOf(floorCase, 'anchorstone').amount, 0, 'iron tithe preview shield floored at 0');
  const ac = makeCard('anchorstone');
  floorCase.player.hand = [ac];
  playCard(floorCase, floorCase.player, ac.uid);
  eq(floorCase.player.shield, 0, 'iron tithe actual shield floored at 0');
}
{
  const s = createDuel(3);
  applyRelic(s.player, 'emberDebt');
  const events = beginTurn(s, s.player);
  eq(s.player.energy, 4, 'ember debt grants +1 energy at turn start');
  eq(s.player.burn, 1, 'ember debt sets Burning 1');
  eq(events.some((e)=>e.type==='ember-debt'), true, 'ember debt event emitted');
  const i = createDuel(3);
  applyRelic(i.player, 'ironTithe');
  const ievents = beginTurn(i, i.player);
  eq(i.player.energy, 4, 'iron tithe grants +1 energy at turn start');
  eq(i.player.burn, 0, 'iron tithe sets no burning');
  eq(ievents.some((e)=>e.type==='iron-tithe'), true, 'iron tithe event emitted');
  const plain = createDuel(3);
  beginTurn(plain, plain.player);
  eq(plain.player.energy, 3, 'plain turn start has no mutator energy');
}
// run-save accepts mutator relics (round 31 validation, full library)
{
  const loaded = deserializeRunSave(JSON.stringify(serializeRunSave({ ladderStage: 21, personaIdx: 0, hp: 18, maxHp: 30, cards: [makeCard('kindling')], relics: ['glassTable', 'emberDebt'], ascension: 0, difficulty: 'adept' }, 3)));
  eq(loaded !== null, true, 'run-save accepts mutators');
  eq(loaded.relics.join(','), 'glassTable,emberDebt', 'run-save keeps mutators');
  const main = readFileSync(new URL('../game/app/main.js', import.meta.url), 'utf8');
  eq(main.includes('pickMutatorChoices'), true, 'main wires mutator draft after boss relic');
  eq(main.includes('mutatorPending'), true, 'main chains mutator pending state');
}


// text diet (R40): card/location/story texts stay symbol-short
{
  for (const def of Object.values(CARD_LIBRARY)) {
    eq(def.text.length <= 48, true, 'card text short: ' + def.kind + ' (' + def.text.length + ')');
  }
  for (const loc of LOCATIONS) {
    eq(loc.text.length <= 32, true, 'location text short: ' + loc.kind);
  }
  for (const story of [...Object.values(WARDEN_STORY), ...Object.values(BOSS_STORY)]) {
    eq(story.intro.length <= 80, true, 'story intro short');
    eq(story.victory.length <= 80, true, 'story victory short');
  }
  const html = readFileSync(new URL('../game/index.html', import.meta.url), 'utf8');
  const ulStart = html.indexOf('<div id="element-spirits"');
  const ulText = html.slice(ulStart, html.indexOf('</ul>', ulStart));
  eq(ulText.length < 4200, true, 'help list compressed (' + ulText.length + ' chars, was ~11207)');
  eq(ulText.includes('Read the table by symbols') === false, true, 'legend heading is outside the compressed list');
  const e = createDuel(3, { rivalName: 'Maela', personaId: 'maela', trait: 'enrage', rivalHp: 40 });
  e.rival.hp = 15;
  eq(previewIntent(e).text.length <= 44, true, 'intent text short (enrage)');
  const v = createDuel(3, { rivalName: 'Varro', personaId: 'varro', trait: 'crowned', rivalHp: 36 });
  eq(previewIntent(v).text.length <= 44, true, 'intent text short (crowned)');
}


// card upgrades (R41): options, preview==play +1, preservation paths
{
  eq(typeof SHOP_SERVICES.upgrade, 'object', 'upgrade shop service exists');
  eq(isUpgradeableKind('emberSnap'), true, 'emberSnap upgradeable');
  eq(isUpgradeableKind('stoneGuard'), true, 'stoneGuard shield-upgradeable (R43)');
  eq(isUpgradeableKind('sunfallSigil'), false, 'sunfall not upgradeable');
  eq(isUpgradeableKind('kindledEmber'), true, 'fused strike upgradeable');
  eq(UPGRADEABLE_KINDS.length >= 15, true, 'upgradeable list is broad');
  const up1 = makeCard('emberSnap');
  up1.up = true;
  const opts = upgradeOptionsForDeck([up1, makeCard('emberSnap'), makeCard('stoneGuard'), makeCard('tideMend')]);
  eq(opts.length, 3, 'options now include hit+shield+heal kinds plain copies');
  eq(opts[0].kind, 'emberSnap', 'options kind is emberSnap');
  eq(opts[0].count, 2, 'options count includes level-1 copy (can reach L2, R51)');
  eq(upgradeOptionsForDeck([up1]).length, 1, 'level-1-only copy still offers level 2 (R51)');
  eq(upgradeOptionsForDeck([makeCard('stoneGuard')]).length, 1, 'shield-only deck now offers its card (R43)');
}
// upgraded preview == actual (+1), plain control unchanged
{
  const s = freshCase();
  s.location = LOCATIONS.find((l)=>l.kind==='ember-spring');
  const up = makeCard('emberSnap');
  up.up = true;
  s.player.hand = [up];
  eq(previewCardImpact(s, s.player, up).amount, 4, 'upgraded emberSnap preview 3+1');
  const res = playCard(s, s.player, up.uid);
  eq(res.events.find((e)=>e.type==='damage').amount, 4, 'upgraded emberSnap actual 4');
  const s2 = freshCase();
  s2.location = LOCATIONS.find((l)=>l.kind==='ember-spring');
  s2.player.ctx.played = [playedOf('kindling')];
  s2.player.ctx.kindled = true;
  s2.rival.lastPlayedElement = 'grove';
  const up2 = makeCard('emberSnap');
  up2.up = true;
  s2.player.hand = [up2];
  eq(previewCardImpact(s2, s2.player, up2).amount, 11, 'upgraded buffed preview 3+2+3+2+1');
  const res2 = playCard(s2, s2.player, up2.uid);
  eq(res2.events.find((e)=>e.type==='damage').amount, 11, 'upgraded buffed actual 11');
  const s3 = freshCase();
  s3.location = LOCATIONS.find((l)=>l.kind==='cinder-stage');
  const up3 = makeCard('emberSnap');
  up3.up = true;
  s3.player.hand = [up3];
  eq(previewCardImpact(s3, s3.player, up3).amount, 5, 'upgrade+cinder preview stacks 3+1+1');
  const res3 = playCard(s3, s3.player, up3.uid);
  eq(res3.events.find((e)=>e.type==='damage').amount, 5, 'upgrade+cinder actual stacks');
  const s4 = freshCase();
  s4.location = LOCATIONS.find((l)=>l.kind==='ember-spring');
  s4.player.weak = 1;
  const up4 = makeCard('emberSnap');
  up4.up = true;
  s4.player.hand = [up4];
  eq(previewCardImpact(s4, s4.player, up4).amount, 1, 'upgrade+weak preview 3+1-3');
  const res4 = playCard(s4, s4.player, up4.uid);
  eq(res4.events.find((e)=>e.type==='damage').amount, 1, 'upgrade+weak actual 3+1-3');
}
// upgraded copy survives rekindle and fusion; run-save roundtrips up
{
  const s = freshCase();
  s.location = LOCATIONS.find((l)=>l.kind==='ember-spring');
  const up = makeCard('emberSnap');
  up.up = true;
  s.player.hand = [up];
  playCard(s, s.player, up.uid);
  const rk = makeCard('rekindle');
  s.player.hand = [rk];
  s.player.energy = 6;
  playCard(s, s.player, rk.uid);
  const returned = s.player.hand.find((c)=>c.kind==='emberSnap');
  eq(returned && returned.up, true, 'rekindle returns the upgraded copy');
  const fusedUp = fuseCardsInDeck([Object.assign(makeCard('kindling'), { up: true }), makeCard('emberSnap')], 'kindledEmber');
  eq(fusedUp.ok, true, 'fuse with upgraded ingredient ok');
  eq(fusedUp.result.up, true, 'fused result inherits upgrade');
  const loaded = deserializeRunSave(JSON.stringify(serializeRunSave({ ladderStage: 3, personaIdx: 3, hp: 20, maxHp: 30, cards: [Object.assign(makeCard('emberSnap'), { up: true, foil: true })], relics: [], ascension: 0, difficulty: 'adept' }, 4)));
  eq(loaded !== null && loaded.deck[0].up === 1 && loaded.deck[0].foil === true, true, 'run-save roundtrips up(level1)+foil');
  const carry = runSaveToCarry(loaded);
  eq(carry.cards[0].up, true, 'run-save carry restores up flag');
  const render = readFileSync(new URL('../game/render/render.js', import.meta.url), 'utf8');
  eq(render.includes('badge-up'), true, '▲ badge rendered on upgraded cards');
  const main = readFileSync(new URL('../game/app/main.js', import.meta.url), 'utf8');
  eq(main.includes('pickUpgrade'), true, 'main wires pickUpgrade');
  eq(main.includes('card.foil && !card.up'), true, 'upgrade prefers foil copy first');
}

// run-save roundtrip (R31): kind+foil multiset, relics, HP, stage, ascension identical
{
  const snap = { ladderStage: 8, personaIdx: 8, hp: 21, maxHp: 30, cards: [makeCard('emberSnap'), makeCard('tideMend'), makeCard('stoneGuard')], relics: ['emberCharm', 'stoneHeart'], ascension: 2, difficulty: 'archon' };
  snap.cards[1].foil = true;
  const saved = serializeRunSave(snap, 12345);
  eq(saved.v, 1, 'run-save version 1');
  eq(saved.loop, 1, 'run-save loop derived from stage 8');
  const loaded = deserializeRunSave(JSON.stringify(saved));
  eq(loaded !== null, true, 'run-save valid roundtrip parses');
  eq(loaded.ladderStage, 8, 'run-save stage identical');
  eq(loaded.hp, 21, 'run-save hp identical');
  eq(loaded.maxHp, 30, 'run-save maxHp identical');
  eq(loaded.ascension, 2, 'run-save ascension identical');
  eq(loaded.difficulty, 'archon', 'run-save difficulty identical');
  eq(loaded.relics.join(','), 'emberCharm,stoneHeart', 'run-save relics identical');
  eq(loaded.deck.map((d)=>d.kind).sort().join(','), 'emberSnap,stoneGuard,tideMend', 'run-save deck kinds multiset');
  eq(loaded.deck.find((d)=>d.kind==='tideMend').foil, true, 'run-save foil restored');
  eq(loaded.deck.find((d)=>d.kind==='emberSnap').foil, false, 'run-save non-foil stays plain');
  eq(loaded.seed, 12345, 'run-save seed/counter stored, no closure');
  const carry = runSaveToCarry(loaded);
  eq(carry.cards.length, 3, 'run-save carry card count');
  eq(carry.cards.every((c)=>typeof c.uid==='string' && c.uid.length>0), true, 'run-save carry fresh uids');
  eq(carry.hp, 21, 'run-save carry hp');
  eq(runSaveLabel(loaded, 7).startsWith('Continue the Gauntlet'), true, 'run-save gauntlet label past stage 7');
  eq(runSaveLabel({...loaded, ladderStage:1}, 7).startsWith('Continue the Ladder'), true, 'run-save ladder label inside first seven');
  const withSigil = serializeRunSave({ ladderStage:1, personaIdx:1, hp:10, maxHp:30, cards:[makeCard('sunfallSigil'), makeCard('kindling')], relics:[], ascension:0, difficulty:'adept' }, 7);
  eq(withSigil.deck.length, 1, 'run-save drops sunfallSigil from deck');
  eq(withSigil.deck[0].kind, 'kindling', 'run-save keeps real deck card');
}
{
  eq(deserializeRunSave('not json{{'), null, 'run-save corrupt json discarded');
  eq(deserializeRunSave(JSON.stringify({v:2,mode:'ladder',ladderStage:1,personaIdx:1,hp:10,maxHp:30,deck:[{kind:'kindling',foil:false}],relics:[],ascension:0,difficulty:'adept'})), null, 'run-save stale version discarded');
  eq(deserializeRunSave(JSON.stringify({v:1,mode:'ladder',ladderStage:1,personaIdx:1,hp:10,maxHp:30,deck:[{kind:'nopeKind',foil:false}],relics:[],ascension:0,difficulty:'adept'})), null, 'run-save unknown kind discarded');
  eq(deserializeRunSave(JSON.stringify({v:1,mode:'ladder',ladderStage:1,personaIdx:1,hp:99,maxHp:30,deck:[{kind:'kindling',foil:false}],relics:[],ascension:0,difficulty:'adept'})), null, 'run-save hp out of range discarded');
  eq(deserializeRunSave(JSON.stringify({v:1,mode:'ladder',ladderStage:1,personaIdx:1,hp:10,maxHp:30,deck:[{kind:'kindling',foil:false}],relics:['ghostRelic'],ascension:0,difficulty:'adept'})), null, 'run-save unknown relic discarded');
  eq(deserializeRunSave(JSON.stringify({v:1,mode:'single',ladderStage:1,personaIdx:1,hp:10,maxHp:30,deck:[{kind:'kindling',foil:false}],relics:[],ascension:0,difficulty:'adept'})), null, 'run-save non-ladder mode discarded');
  eq(deserializeRunSave(null), null, 'run-save null input discarded');
  eq(deserializeRunSave('[]'), null, 'run-save array payload discarded');
}
// 200 full simulated duels: random player vs Vesper AI, hero powers included
{
  let wins = 0;
  for (let d = 0; d < 200; d++) {
    const s = createDuel(1000 + d * 37, { rivalHp: 30, aggression: 0 });
    let guard = 0;
    while (!s.over && guard++ < 600) {
      // player turn: play random affordable cards, sometimes hero power
      let hpGuard = 0;
      while (!s.over && hpGuard++ < 12) {
        const playable = s.player.hand.filter((c) => canPlayCard(s, s.player, c));
        if (!playable.length) break;
        if (s.player.energy >= 2 && !s.player.powerUsed && Math.random() < 0.15) { useHeroPower(s, s.player); continue; }
        const card = playable[Math.floor(Math.random() * playable.length)];
        playCard(s, s.player, card.uid);
      }
      if (s.over) break;
      endTurn(s.player);
      beginTurn(s, s.rival);
      let rGuard = 0;
      while (!s.over && rGuard++ < 12) {
        const pick = pickNextRivalCard(s);
        if (!pick) break;
        if (!playCard(s, s.rival, pick.uid).ok) break;
      }
      if (!s.over && s.rival.energy >= 2 && !s.rival.powerUsed) useHeroPower(s, s.rival);
      if (s.over) break;
      endTurn(s.rival);
      s.round += 1;
      beginTurn(s, s.player);
    }
    if (!s.over) throw new Error(`duel ${d} did not terminate`);
    if (s.winner === s.player) wins++;
  }
  console.log(`simulations: 200/200 terminated, random player wins=${wins}`);
}

// round 42: achievements derived from career, old-save compatibility
{
  const empty = achievementsForCareer({});
  eq(empty.length, 45, 'ach count 45 (gauntlet-40 honour R87)');
  eq(empty.every((a) => !a.unlocked), true, 'ach empty all locked');
  eq(empty.every((a) => a.glyph && a.label && a.label.length <= 16), true, 'ach glyph+short label');
  const old = normalizeCareer({ duels: 12, wins: 1, ladderClears: 0, bestLadder: 7, bestAscensionClear: 0, sparks: ['vesper'], daily: { '2026-01-01': true } });
  eq(old.bossWins, 0, 'old save bossWins defaults 0');
  eq(old.duels, 12, 'old save duels kept');
  eq(old.sparks.length, 1, 'old save sparks kept');
  const byId = Object.fromEntries(achievementsForCareer(old).map((a) => [a.id, a.unlocked]));
  eq(byId['first-win'], true, 'ach first-win unlocked');
  eq(byId['duels-10'], true, 'ach duels-10 unlocked');
  eq(byId['duels-25'], false, 'ach duels-25 locked');
  eq(byId['boss-win'], false, 'ach boss-win locked on old save');
  eq(byId['sparks-3'], false, 'ach sparks-3 locked');
  eq(byId['daily-3'], false, 'ach daily-3 locked single day');
  eq(longestDailyStreak({ '2026-01-01': true, '2026-01-02': true, '2026-01-04': true, '2026-01-05': true, '2026-01-06': true, '2026-01-07': false }), 3, 'streak with gap = 3');
  eq(longestDailyStreak(null), 0, 'streak null = 0');
  eq(longestDailyStreak({}), 0, 'streak empty = 0');
  const fullDaily = {};
  for (let d = 0; d < 30; d++) fullDaily[new Date(Date.UTC(2026, 1, 1 + d)).toISOString().slice(0, 10)] = true;
  const full = achievementsForCareer({ duels: 200, wins: 150, ladderClears: 4, bestLadder: 40, bestAscensionClear: 7, bossWins: 9, seededWins: 5, wardenWins: { vesper: 1, bramble: 1, odile: 1, sable: 1, ivo: 1, kael: 1, mira: 1, fenna: 1 }, bossWinsById: { maela: 1, mirren: 1, varro: 1, kettil: 1, ysolt: 1, maren: 1, rhea: 1, ossa: 1, sef: 1 }, sparks: ['a', 'b', 'c', 'd', 'e', 'f', 'g'], daily: fullDaily });
  eq(full.every((a) => a.unlocked), true, 'ach full fixture all unlocked');
  const bad = normalizeCareer({ duels: 'x', wins: -3, sparks: 'no', daily: [1], bossWins: 2.7 });
  eq(bad.duels, 0, 'bad duels -> 0');
  eq(bad.wins, 0, 'bad wins -> 0');
  eq(bad.sparks.length, 0, 'bad sparks -> []');
  eq(bad.bossWins, 2, 'bossWins floored');
  eq(normalizeCareer(null).duels, 0, 'null career -> defaults');
  eq(normalizeCareer('junk').wins, 0, 'string career -> defaults');
}

// round 43: type-symbol upgrades — shield/heal preview == play in 2 states each
{
  eq(upgradeSymbolForKind('emberSnap'), '▲', 'symbol hit is triangle');
  eq(upgradeSymbolForKind('stoneGuard'), '◆', 'symbol shield is diamond');
  eq(upgradeSymbolForKind('tideMend'), '✚', 'symbol heal is cross');
  eq(upgradeSymbolForKind('sunfallSigil'), '', 'symbol none for sigil');
  eq(isUpgradeableKind('tideMend'), true, 'tideMend heal-upgradeable');
  eq(isUpgradeableKind('runeWard'), false, 'conditional runeWard excluded');
  eq(isUpgradeableKind('tidalRequital'), false, 'multi-effect tidalRequital excluded');
  eq(SHIELD_UPGRADEABLE_KINDS.length, 16, 'shield list has 16 kinds (incl. pyreWard R85)');
  eq(HEAL_UPGRADEABLE_KINDS.length, 12, 'heal list has 12 kinds (incl. wardmend R84)');
  const symOpts = upgradeOptionsForDeck([makeCard('stoneGuard'), makeCard('tideMend'), makeCard('emberSnap')]);
  eq(symOpts.find((o) => o.kind === 'stoneGuard').symbol, '◆', 'picker option carries shield symbol');
  eq(symOpts.find((o) => o.kind === 'tideMend').symbol, '✚', 'picker option carries heal symbol');
  // shield state A: Rune Circle + Iron Tithe + up last: 6 +1 -2 +1 = 6
  {
    const s = freshCase();
    applyRelic(s.player, 'ironTithe');
    s.location = LOCATIONS.find((l) => l.kind === 'rune-circle');
    const c = makeCard('stoneGuard'); c.up = true;
    s.player.hand = [c];
    eq(previewCardImpact(s, s.player, c).amount, 6, 'shield up A preview rune+tithe+up = 6');
    const res = playCard(s, s.player, c.uid);
    eq(res.events.find((e) => e.type === 'shield').amount, 6, 'shield up A actual = 6');
    eq(s.player.shield, 6, 'shield up A side shield = 6');
  }
  // shield state B: Stone Heart relic + ember-spring + fused anchor up: 8 +2 +1 = 11
  {
    const s = freshCase();
    applyRelic(s.player, 'stoneHeart');
    s.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    const c = makeCard('stonewallAnchor'); c.up = true;
    s.player.hand = [c];
    eq(previewCardImpact(s, s.player, c).amount, 11, 'shield up B preview heart+up = 11');
    const res = playCard(s, s.player, c.uid);
    eq(res.events.find((e) => e.type === 'shield').amount, 11, 'shield up B actual = 11');
  }
  // heal state A: Tide Pool + Pearl + up (no glass): 4 +3 +2 +1 = 10
  {
    const s = freshCase();
    applyRelic(s.player, 'tidePearl');
    s.location = LOCATIONS.find((l) => l.kind === 'tide-pool');
    s.player.hp = 10;
    const c = makeCard('tideMend'); c.up = true;
    s.player.hand = [c];
    eq(previewCardImpact(s, s.player, c).amount, 10, 'heal up A preview pool+pearl+up = 10');
    const res = playCard(s, s.player, c.uid);
    eq(res.events.find((e) => e.type === 'heal').amount, 10, 'heal up A actual healed 10');
    eq(s.player.hp, 20, 'heal up A hp 10->20');
  }
  // heal state B: Glass Table distinguishes order: (4+1) halved = 2, not (4 halved)+1 = 3
  {
    const s = freshCase();
    applyRelic(s.player, 'glassTable');
    s.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    s.player.hp = 10;
    const c = makeCard('tideMend'); c.up = true;
    s.player.hand = [c];
    eq(previewCardImpact(s, s.player, c).amount, 2, 'heal up B preview up-before-glass = 2');
    playCard(s, s.player, c.uid);
    eq(s.player.hp, 12, 'heal up B actual hp 10->12');
    eq(s.player.shield, 2, 'tideMend secondary shield stays 2 (not upgraded)');
  }
}

// round 44: Ember Cut discard-as-cost — no guessed preview, exact with chosen fodder
{
  eq(typeof CARD_ART.emberCut, 'string', 'emberCut sigil exists');
  eq(buildDeck(Math.random).some((c) => c.kind === 'emberCut'), false, 'emberCut not in base deck');
  eq(buildDeck(Math.random).length, 52, 'base deck still 52 with emberCut draft-only');
  eq(isUpgradeableKind('emberCut'), true, 'emberCut hit-upgradeable');
  eq(upgradeSymbolForKind('emberCut'), '▲', 'emberCut symbol is hit triangle');
  const seenCut = new Set();
  for (let seed = 1; seed <= 300; seed++) {
    const duel = createDuel(seed * 31 + 7);
    for (const kind of draftChoices(duel)) seenCut.add(kind);
    for (const kind of draftChoices(duel, ['dullmist', 'emberCut'])) eq(kind === 'emberCut', false, 'rival-style draft excludes emberCut');
  }
  eq(seenCut.has('emberCut'), true, 'player draft pool includes emberCut');
  // No number without a chosen discard (never guess the throw)
  {
    const s = freshCase();
    const cut = makeCard('emberCut');
    const fodder = makeCard('stoneGuard');
    s.player.hand = [cut, fodder];
    eq(previewCardImpact(s, s.player, cut), null, 'emberCut preview null without fodder');
    eq(canPlayCard(s, s.player, cut), true, 'emberCut playable with fodder in hand');
    const solo = freshCase();
    const soloCut = makeCard('emberCut');
    solo.player.hand = [soloCut];
    eq(canPlayCard(solo, solo.player, soloCut), false, 'emberCut not playable solo');
  }
  // Play without / with self as discard fails cleanly, nothing spent
  {
    const s = freshCase();
    const cut = makeCard('emberCut');
    const fodder = makeCard('stoneGuard');
    s.player.hand = [cut, fodder];
    const noFodder = playCard(s, s.player, cut.uid);
    eq(noFodder.ok, false, 'emberCut without discardUid rejected');
    eq(noFodder.reason, 'needs-discard', 'emberCut reject reason needs-discard');
    eq(s.player.energy, 6, 'emberCut reject spends no energy');
    eq(s.player.hand.length, 2, 'emberCut reject keeps hand intact');
    const selfFodder = playCard(s, s.player, cut.uid, cut.uid);
    eq(selfFodder.ok, false, 'emberCut discarding itself rejected');
    eq(s.player.hand.length, 2, 'self-discard reject keeps hand intact');
  }
  // State A: plain table (ember-spring), fodder stoneGuard cost 1 -> hit 4
  {
    const s = freshCase();
    s.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    const cut = makeCard('emberCut');
    const fodder = makeCard('stoneGuard');
    s.player.hand = [cut, fodder];
    eq(previewCardImpact(s, s.player, cut, fodder).amount, 3 + fodder.cost, 'emberCut A preview with chosen fodder');
    const res = playCard(s, s.player, cut.uid, fodder.uid);
    eq(res.ok, true, 'emberCut A plays');
    eq(res.events.find((e) => e.type === 'damage').amount, 4, 'emberCut A actual damage 4');
    eq(res.events.some((e) => e.type === 'discard-cost' && e.amount === fodder.cost), true, 'emberCut A discard-cost event');
    eq(s.player.discard.some((c) => c.uid === fodder.uid), true, 'emberCut A fodder in discard pile');
    eq(s.player.hand.length, 0, 'emberCut A hand spent both cards');
  }
  // State B: Cinder Stage flame + upgraded cut, fodder burstbloom cost 2 -> 3+2+1up+1loc = 7
  {
    const s = freshCase();
    s.location = LOCATIONS.find((l) => l.kind === 'cinder-stage');
    const cut = makeCard('emberCut'); cut.up = true;
    const fodder = makeCard('burstbloom');
    s.player.hand = [cut, fodder];
    eq(previewCardImpact(s, s.player, cut, fodder).amount, 7, 'emberCut B preview up+cinder = 7');
    const res = playCard(s, s.player, cut.uid, fodder.uid);
    eq(res.events.find((e) => e.type === 'damage').amount, 7, 'emberCut B actual damage 7');
  }
  // State C: Glass Table mutator, fodder emberSnap cost 1 -> 3+1+1glass = 5
  {
    const s = freshCase();
    applyRelic(s.player, 'glassTable');
    s.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    const cut = makeCard('emberCut');
    const fodder = makeCard('emberSnap');
    s.player.hand = [cut, fodder];
    eq(previewCardImpact(s, s.player, cut, fodder).amount, 5, 'emberCut C preview glass = 5');
    const res = playCard(s, s.player, cut.uid, fodder.uid);
    eq(res.events.find((e) => e.type === 'damage').amount, 5, 'emberCut C actual damage 5');
  }
}

// round 45: Desperate verb (HP <= 10) — Last Ember / Last Tide preview == play
{
  eq(typeof CARD_ART.lastEmber, 'string', 'lastEmber sigil exists');
  eq(typeof CARD_ART.lastTide, 'string', 'lastTide sigil exists');
  eq(buildDeck(Math.random).some((c) => c.kind === 'lastEmber'), false, 'lastEmber not in base deck');
  eq(buildDeck(Math.random).some((c) => c.kind === 'lastTide'), false, 'lastTide not in base deck');
  eq(buildDeck(Math.random).length, 52, 'base deck still 52 with desperate draft-only cards');
  eq(isUpgradeableKind('lastEmber'), true, 'lastEmber hit-upgradeable');
  eq(isUpgradeableKind('lastTide'), true, 'lastTide heal-upgradeable');
  eq(upgradeSymbolForKind('lastEmber'), '▲', 'lastEmber symbol hit');
  eq(upgradeSymbolForKind('lastTide'), '✚', 'lastTide symbol heal');
  const seenDesp = new Set();
  for (let seed = 1; seed <= 400; seed++) {
    const duel = createDuel(seed * 13 + 5);
    for (const kind of draftChoices(duel)) seenDesp.add(kind);
  }
  eq(seenDesp.has('lastEmber'), true, 'player draft pool includes lastEmber');
  eq(seenDesp.has('lastTide'), true, 'player draft pool includes lastTide');
  // healthy + boundary: no bonus at HP 30 or 11
  {
    const s = freshCase();
    const c = makeCard('lastEmber');
    s.player.hand = [c];
    eq(previewCardImpact(s, s.player, c).amount, 3, 'lastEmber healthy preview 3');
    const res = playCard(s, s.player, c.uid);
    eq(res.events.find((e) => e.type === 'damage').amount, 3, 'lastEmber healthy actual 3');
    eq(s.rival.burn, 0, 'lastEmber healthy sets no burn');
    const b = freshCase();
    b.player.hp = 11;
    const bc = makeCard('lastEmber');
    b.player.hand = [bc];
    eq(previewCardImpact(b, b.player, bc).amount, 3, 'lastEmber at HP 11 preview still 3');
  }
  // desperate: +4 hit and Burn 3 at HP 10; with upgrade + Cinder Stage = 3+4+1+1 = 9
  {
    const s = freshCase();
    s.player.hp = 10;
    const c = makeCard('lastEmber');
    s.player.hand = [c];
    eq(previewCardImpact(s, s.player, c).amount, 7, 'lastEmber desperate preview 7');
    const res = playCard(s, s.player, c.uid);
    eq(res.events.find((e) => e.type === 'damage').amount, 7, 'lastEmber desperate actual 7');
    eq(s.rival.burn, 3, 'lastEmber desperate burns 3');
    const u = freshCase();
    u.location = LOCATIONS.find((l) => l.kind === 'cinder-stage');
    u.player.hp = 10;
    const uc = makeCard('lastEmber'); uc.up = true;
    u.player.hand = [uc];
    eq(previewCardImpact(u, u.player, uc).amount, 9, 'lastEmber desperate+up+cinder preview 9');
    const ures = playCard(u, u.player, uc.uid);
    eq(ures.events.find((e) => e.type === 'damage').amount, 9, 'lastEmber desperate+up+cinder actual 9');
  }
  // Last Tide healthy: heal 4 + shield 2, no bonus
  {
    const s = freshCase();
    s.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    s.player.hp = 20;
    const c = makeCard('lastTide');
    s.player.hand = [c];
    eq(previewCardImpact(s, s.player, c).amount, 4, 'lastTide healthy preview 4');
    playCard(s, s.player, c.uid);
    eq(s.player.hp, 24, 'lastTide healthy actual hp 20->24');
    eq(s.player.shield, 2, 'lastTide secondary shield 2');
  }
  // Last Tide desperate + Tide Pool + Pearl: 4+3+3+2 = 12
  {
    const s = freshCase();
    applyRelic(s.player, 'tidePearl');
    s.location = LOCATIONS.find((l) => l.kind === 'tide-pool');
    s.player.hp = 10;
    const c = makeCard('lastTide');
    s.player.hand = [c];
    eq(previewCardImpact(s, s.player, c).amount, 12, 'lastTide desperate+pool+pearl preview 12');
    playCard(s, s.player, c.uid);
    eq(s.player.hp, 22, 'lastTide desperate actual hp 10->22');
  }
  // Last Tide desperate under Glass Table: (4+3) halved = 3
  {
    const s = freshCase();
    applyRelic(s.player, 'glassTable');
    s.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    s.player.hp = 10;
    const c = makeCard('lastTide');
    s.player.hand = [c];
    eq(previewCardImpact(s, s.player, c).amount, 3, 'lastTide desperate glass preview 3');
    playCard(s, s.player, c.uid);
    eq(s.player.hp, 13, 'lastTide desperate glass actual hp 10->13');
  }
}

// round 46: delayed gifts — frozen NEXT amounts resolve at next turn start, after upkeep
{
  eq(typeof CARD_ART.dawnseed, 'string', 'dawnseed sigil exists');
  eq(typeof CARD_ART.dawnward, 'string', 'dawnward sigil exists');
  eq(buildDeck(Math.random).some((c) => c.kind === 'dawnseed'), false, 'dawnseed not in base deck');
  eq(buildDeck(Math.random).some((c) => c.kind === 'dawnward'), false, 'dawnward not in base deck');
  eq(buildDeck(Math.random).length, 52, 'base deck still 52 with delayed draft-only cards');
  eq(upgradeSymbolForKind('dawnseed'), '✚', 'dawnseed symbol heal');
  eq(upgradeSymbolForKind('dawnward'), '◆', 'dawnward symbol shield');
  const seenNext = new Set();
  for (let seed = 1; seed <= 400; seed++) {
    const duel = createDuel(seed * 19 + 2);
    for (const kind of draftChoices(duel)) seenNext.add(kind);
  }
  eq(seenNext.has('dawnseed'), true, 'player draft pool includes dawnseed');
  eq(seenNext.has('dawnward'), true, 'player draft pool includes dawnward');
  // dawnseed plain: NEXT 5, lands next turn
  {
    const s = freshCase();
    s.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    s.player.hp = 10;
    const c = makeCard('dawnseed');
    s.player.hand = [c];
    const pv = previewCardImpact(s, s.player, c);
    eq(pv.label, 'NEXT', 'dawnseed preview label NEXT');
    eq(pv.amount, 5, 'dawnseed plain preview 5');
    const res = playCard(s, s.player, c.uid);
    eq(res.ok, true, 'dawnseed plays');
    eq(s.player.hp, 10, 'dawnseed heals nothing immediately');
    eq(s.player.pendingNext.length, 1, 'dawnseed schedules one pending gift');
    eq(s.player.pendingNext[0].amount, 5, 'dawnseed frozen amount 5');
    const ev = beginTurn(s, s.player);
    eq(s.player.hp, 15, 'dawnseed heals 5 at next turn start');
    eq(s.player.pendingNext.length, 0, 'dawnseed pending cleared after resolution');
    eq(ev.some((e) => e.type === 'delayed-heal' && e.amount === 5), true, 'dawnseed delayed-heal event');
  }
  // dawnseed advantage + pearl: 5+2+2 = 9 frozen
  {
    const s = freshCase();
    applyRelic(s.player, 'tidePearl');
    s.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    s.rival.lastPlayedElement = 'stone';
    s.player.hp = 10;
    const c = makeCard('dawnseed');
    s.player.hand = [c];
    eq(previewCardImpact(s, s.player, c).amount, 9, 'dawnseed adv+pearl preview 9');
    playCard(s, s.player, c.uid);
    eq(s.player.pendingNext[0].amount, 9, 'dawnseed adv+pearl frozen 9');
    beginTurn(s, s.player);
    eq(s.player.hp, 19, 'dawnseed adv+pearl lands 9');
  }
  // dawnseed glass+pearl+up: (5+2+1) halved frozen at play, NOT re-halved at resolution
  {
    const s = freshCase();
    applyRelic(s.player, 'tidePearl');
    applyRelic(s.player, 'glassTable');
    s.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    s.player.hp = 10;
    const c = makeCard('dawnseed'); c.up = true;
    s.player.hand = [c];
    eq(previewCardImpact(s, s.player, c).amount, 4, 'dawnseed glass+pearl+up preview 4');
    playCard(s, s.player, c.uid);
    eq(s.player.pendingNext[0].amount, 4, 'dawnseed glass frozen 4');
    const ev = beginTurn(s, s.player);
    eq(s.player.hp, 14, 'dawnseed glass lands frozen 4 (no re-halving)');
    eq(ev.some((e) => e.type === 'delayed-heal' && e.amount === 4), true, 'dawnseed glass delayed event 4');
  }
  // dawnward Rune Circle + Iron Tithe: 5+1-2 = 4, lands after shield fade
  {
    const s = freshCase();
    applyRelic(s.player, 'ironTithe');
    s.location = LOCATIONS.find((l) => l.kind === 'rune-circle');
    const c = makeCard('dawnward');
    s.player.hand = [c];
    eq(previewCardImpact(s, s.player, c).amount, 4, 'dawnward rune+tithe preview 4');
    playCard(s, s.player, c.uid);
    eq(s.player.pendingNext[0].amount, 4, 'dawnward frozen 4');
    s.player.shield = 7;
    const ev = beginTurn(s, s.player);
    eq(s.player.shield, 4, 'dawnward shield lands after fade (7 wiped, +4)');
    eq(ev.some((e) => e.type === 'delayed-shield' && e.amount === 4), true, 'dawnward delayed-shield event');
  }
  // dawnward Stone Heart + upgrade: 5+2+1 = 8
  {
    const s = freshCase();
    applyRelic(s.player, 'stoneHeart');
    s.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    const c = makeCard('dawnward'); c.up = true;
    s.player.hand = [c];
    eq(previewCardImpact(s, s.player, c).amount, 8, 'dawnward heart+up preview 8');
    playCard(s, s.player, c.uid);
    beginTurn(s, s.player);
    eq(s.player.shield, 8, 'dawnward heart+up lands 8');
  }
  // upkeep order: lethal burn tick resolves BEFORE the delayed gift
  {
    const s = freshCase();
    s.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    const c = makeCard('dawnseed');
    s.player.hand = [c];
    playCard(s, s.player, c.uid);
    s.player.hp = 8;
    s.player.burn = 10;
    beginTurn(s, s.player);
    eq(s.over, true, 'lethal burn tick ends duel before delayed gift');
    eq(s.player.pendingNext.length, 1, 'unresolved gift stays pending when duel ends');
  }
  // rival schedules and receives its own delayed shield
  {
    const s = freshCase();
    const c = makeCard('dawnward');
    s.rival.hand = [c];
    s.rival.shield = 0;
    const res = playCard(s, s.rival, c.uid);
    eq(res.ok, true, 'rival dawnward plays');
    eq(s.rival.pendingNext.length, 1, 'rival pending scheduled');
    beginTurn(s, s.rival);
    eq(s.rival.shield, 5, 'rival dawnward lands 5 shield next turn');
  }
}

// round 47: third seats, Mirror Charm, Crown of Embers, Sun Tithe
{
  const seatKinds = new Set(LOCATIONS.map((l) => l.kind));
  for (const k of ['ashen-court', 'ferryman-rest', 'bramble-court', 'thornforge']) eq(seatKinds.has(k), true, 'third seat exists ' + k);
  // Ashen Court: late Flame +1 (second card onward), preview == play
  {
    const s = freshCase();
    s.location = LOCATIONS.find((l) => l.kind === 'ashen-court');
    const c = makeCard('emberSnap');
    s.player.hand = [c];
    eq(previewCardImpact(s, s.player, c).amount, 3, 'ashen court first-card preview 3');
    const r1 = playCard(s, s.player, c.uid);
    eq(r1.events.find((e) => e.type === 'damage').amount, 3, 'ashen court first-card actual 3');
    const c2 = makeCard('emberSnap');
    s.player.hand = [c2];
    eq(previewCardImpact(s, s.player, c2).amount, 6, 'ashen court late preview 3+chain2+1');
    const r2 = playCard(s, s.player, c2.uid);
    eq(r2.events.find((e) => e.type === 'damage').amount, 6, 'ashen court late actual 6');
  }
  // Ferryman's Rest: heals +2 at HP <= 15 (Pearl before it)
  {
    const s = freshCase();
    applyRelic(s.player, 'tidePearl');
    s.location = LOCATIONS.find((l) => l.kind === 'ferryman-rest');
    s.player.hp = 10;
    const c = makeCard('tideMend');
    s.player.hand = [c];
    eq(previewCardImpact(s, s.player, c).amount, 8, 'ferryman preview heal 4+pearl2+ferry2');
    playCard(s, s.player, c.uid);
    eq(s.player.hp, 18, 'ferryman actual hp 10->18');
    const h = freshCase();
    h.location = LOCATIONS.find((l) => l.kind === 'ferryman-rest');
    h.player.hp = 20;
    const hc = makeCard('tideMend');
    h.player.hand = [hc];
    eq(previewCardImpact(h, h.player, hc).amount, 4, 'ferryman healthy preview 4');
    playCard(h, h.player, hc.uid);
    eq(h.player.hp, 24, 'ferryman healthy actual hp 20->24');
  }
  // Bramble Court: Thorns +1 only with shield standing (briarPatch preview)
  {
    const s = freshCase();
    s.location = LOCATIONS.find((l) => l.kind === 'bramble-court');
    s.player.hand = [makeCard('briarPatch')];
    eq(previewCardImpact(s, s.player, s.player.hand[0]).amount, 2, 'bramble court no-shield preview thorns 2');
    const w = freshCase();
    w.location = LOCATIONS.find((l) => l.kind === 'bramble-court');
    w.player.shield = 3;
    const wc = makeCard('briarPatch');
    w.player.hand = [wc];
    eq(previewCardImpact(w, w.player, wc).amount, 3, 'bramble court shield preview thorns 3');
    playCard(w, w.player, wc.uid);
    eq(w.player.thorns, 3, 'bramble court actual thorns 3');
  }
  // Thornforge: Stone shield +1 while Thorns stand
  {
    const s = freshCase();
    s.location = LOCATIONS.find((l) => l.kind === 'thornforge');
    s.player.thorns = 2;
    const c = makeCard('stoneGuard');
    s.player.hand = [c];
    eq(previewCardImpact(s, s.player, c).amount, 7, 'thornforge preview shield 6+1');
    playCard(s, s.player, c.uid);
    eq(s.player.shield, 7, 'thornforge actual shield 7');
    const n = freshCase();
    n.location = LOCATIONS.find((l) => l.kind === 'thornforge');
    const nc = makeCard('stoneGuard');
    n.player.hand = [nc];
    eq(previewCardImpact(n, n.player, nc).amount, 6, 'thornforge no-thorns preview shield 6');
    playCard(n, n.player, nc.uid);
    eq(n.player.shield, 6, 'thornforge no-thorns actual shield 6');
  }
  // Mirror Charm: reflections +2 in preview and play
  {
    const s = freshCase();
    applyRelic(s.player, 'mirrorCharm');
    s.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    s.player.wasHitByFoe = true;
    const c = makeCard('counterwave');
    s.player.hand = [c];
    eq(previewCardImpact(s, s.player, c).amount, 7, 'mirrorCharm reflect preview 7');
    const res = playCard(s, s.player, c.uid);
    eq(res.events.find((e) => e.type === 'damage').amount, 7, 'mirrorCharm reflect actual 7');
  }
  // Crown of Embers: first card of the duel costs 0 (even vs Varro tax)
  {
    const s = freshCase();
    applyRelic(s.player, 'crownOfEmbers');
    const c = makeCard('secondWind');
    eq(effectiveCost(s, s.player, c), 0, 'crownOfEmbers first card free');
    eq(canPlayCard(s, s.player, c), true, 'crownOfEmbers first card playable at any energy');
    s.player.stats.cardsPlayed = 1;
    eq(effectiveCost(s, s.player, c), 2, 'crownOfEmbers spent after first card');
    const v = createDuel(5);
    v.rivalTrait = 'crowned';
    applyRelic(v.player, 'crownOfEmbers');
    eq(effectiveCost(v, v.player, makeCard('secondWind')), 0, 'crownOfEmbers beats Varro first-card tax');
  }
  // Sun Tithe: +1 energy, Sun Charge fades 1 at turn start
  {
    const s = freshCase();
    applyRelic(s.player, 'sunTithe');
    s.player.charge = 2;
    const ev = beginTurn(s, s.player);
    eq(s.player.charge, 1, 'sunTithe fades charge 2->1');
    eq(s.player.energy, 4, 'sunTithe grants +1 energy (round 1 base 3)');
    eq(ev.some((e) => e.type === 'sun-tithe'), true, 'sunTithe event emitted');
    const n = freshCase();
    n.player.charge = 2;
    beginTurn(n, n.player);
    eq(n.player.charge, 2, 'no sunTithe: charge untouched');
  }
  // pools: new ids reachable in their drafts, excluded from normal draft
  {
    const seenBoss = new Set();
    const seenMut = new Set();
    for (let seed = 1; seed <= 60; seed++) {
      const duel = createDuel(seed * 7 + 1);
      for (const id of pickBossRelicChoices(duel, duel.player)) seenBoss.add(id);
      for (const id of pickMutatorChoices(duel, duel.player)) seenMut.add(id);
    }
    eq(seenBoss.has('crownOfEmbers'), true, 'boss draft pool includes crownOfEmbers');
    eq(seenMut.has('sunTithe'), true, 'mutator draft pool includes sunTithe');
  }
}

// round 48: per-component expansions (groveTithe, slowEmber, honours, story, rival taunt, structure)
{
  eq(typeof CARD_ART.groveTithe, 'string', 'groveTithe sigil exists');
  eq(typeof CARD_ART.slowEmber, 'string', 'slowEmber sigil exists');
  eq(buildDeck(Math.random).some((c) => c.kind === 'groveTithe'), false, 'groveTithe not in base deck');
  eq(buildDeck(Math.random).some((c) => c.kind === 'slowEmber'), false, 'slowEmber not in base deck');
  eq(isUpgradeableKind('groveTithe'), true, 'groveTithe shield-upgradeable');
  eq(upgradeSymbolForKind('groveTithe'), '◆', 'groveTithe symbol shield');
  eq(upgradeSymbolForKind('slowEmber'), '▲', 'slowEmber symbol hit');
  // Grove Tithe: shield 4 +2/self-Burn (max +6), then Burn 2
  {
    const s = freshCase();
    s.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    const c = makeCard('groveTithe');
    s.player.hand = [c];
    eq(previewCardImpact(s, s.player, c).amount, 4, 'groveTithe burn0 preview 4');
    playCard(s, s.player, c.uid);
    eq(s.player.shield, 4, 'groveTithe burn0 actual shield 4');
    eq(s.player.burn, 2, 'groveTithe re-burns self 2');
    const b = freshCase();
    b.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    b.player.burn = 3;
    const bc = makeCard('groveTithe'); bc.up = true;
    b.player.hand = [bc];
    eq(previewCardImpact(b, b.player, bc).amount, 11, 'groveTithe burn3+up preview 4+6+1');
    playCard(b, b.player, bc.uid);
    eq(b.player.shield, 11, 'groveTithe burn3+up actual shield 11');
    eq(b.player.burn, 5, 'groveTithe burn 3+2 after play');
  }
  // Slow Ember: frozen NEXT damage lands next turn through shield
  {
    const s = freshCase();
    s.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    const c = makeCard('slowEmber');
    s.player.hand = [c];
    const pv = previewCardImpact(s, s.player, c);
    eq(pv.label, 'NEXT', 'slowEmber preview label NEXT');
    eq(pv.amount, 6, 'slowEmber plain preview 6');
    playCard(s, s.player, c.uid);
    eq(s.rival.hp, 30, 'slowEmber deals nothing immediately');
    eq(s.player.pendingNext[0].kind, 'damage', 'slowEmber pending kind damage');
    const ev = beginTurn(s, s.player);
    eq(s.rival.hp, 24, 'slowEmber lands 6 next turn');
    eq(ev.some((e) => e.type === 'delayed-damage' && e.amount === 6 && e.hpDamage === 6), true, 'slowEmber delayed-damage event');
    const sh = freshCase();
    const sc = makeCard('slowEmber');
    sh.player.hand = [sc];
    playCard(sh, sh.player, sc.uid);
    sh.rival.shield = 4;
    beginTurn(sh, sh.player);
    eq(sh.rival.hp, 28, 'slowEmber through shield: 6-4 blocked, 2 through');
    const f = freshCase();
    f.location = LOCATIONS.find((l) => l.kind === 'cinder-stage');
    const fc = makeCard('slowEmber'); fc.up = true;
    f.player.hand = [fc];
    eq(previewCardImpact(f, f.player, fc).amount, 8, 'slowEmber cinder+up preview 8');
    playCard(f, f.player, fc.uid);
    f.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    beginTurn(f, f.player);
    eq(f.rival.hp, 22, 'slowEmber frozen 8 lands despite seat change');
    const wk = freshCase();
    wk.player.weak = 1;
    const wc = makeCard('slowEmber');
    wk.player.hand = [wc];
    eq(previewCardImpact(wk, wk.player, wc).amount, 3, 'slowEmber weak preview cut to 3');
    playCard(wk, wk.player, wc.uid);
    eq(wk.player.weak, 0, 'slowEmber spends weakness at scheduling');
    eq(wk.player.pendingNext[0].amount, 3, 'slowEmber weak frozen 3');
  }
  // honours additions
  {
    const w = achievementsForCareer({ wins: 25, bestLadder: 22 });
    const byId = Object.fromEntries(w.map((a) => [a.id, a.unlocked]));
    eq(byId['wins-25'], true, 'honour wins-25 at 25 wins');
    eq(byId['gauntlet-22'], true, 'honour gauntlet-22 at best 22');
    const n = achievementsForCareer({ wins: 24, bestLadder: 21 });
    const nBy = Object.fromEntries(n.map((a) => [a.id, a.unlocked]));
    eq(nBy['wins-25'], false, 'honour wins-25 locked at 24 wins');
    eq(nBy['gauntlet-22'], false, 'honour gauntlet-22 locked at 21');
  }
  // story emberheart line + rival pending taunt
  eq(emberheartLitLine(7, 7).includes('Emberheart'), true, 'emberheart line when all sparks claimed');
  eq(emberheartLitLine(6, 7), '', 'emberheart line empty before completion');
  {
    const s = freshCase();
    s.player.pendingNext = [{ kind: 'heal', amount: 5, sourceKind: 'dawnseed' }];
    eq(rivalTaunt(s).includes('tomorrow'), true, 'rival taunts about pending delayed gift');
  }
  // structure: component folders + index wiring + fx/codex hooks present in sources
  {
    const idx = readFileSync(new URL('../game/index.html', import.meta.url), 'utf8');
    eq(idx.includes('./app/main.js'), true, 'index loads app/main.js from component folder');
    eq(idx.includes('data-codex-filter'), true, 'codex filter buttons in help');
    const fxSrc = readFileSync(new URL('../game/fx/fx.js', import.meta.url), 'utf8');
    eq(fxSrc.includes('prefers-reduced-motion'), true, 'fx honors prefers-reduced-motion');
    const mainSrc = readFileSync(new URL('../game/app/main.js', import.meta.url), 'utf8');
    eq(mainSrc.includes('applyCodexFilter'), true, 'app wires codex filter');
    eq(mainSrc.includes('emberheartLitLine'), true, 'app shows emberheart line in story progress');
  }
}

// round 49: Echo Sigil copies first played card damage at half (raw, frozen by stored damageDealt)
{
  eq(typeof CARD_ART.echoSigil, 'string', 'echoSigil sigil exists');
  eq(buildDeck(Math.random).some((c) => c.kind === 'echoSigil'), false, 'echoSigil not in base deck');
  eq(buildDeck(Math.random).length, 52, 'base deck still 52 with echoSigil draft-only');
  eq(isUpgradeableKind('echoSigil'), false, 'echoSigil not upgradeable (raw copy)');
  const seenEcho = new Set();
  for (let seed = 1; seed <= 400; seed++) {
    const duel = createDuel(seed * 23 + 4);
    for (const kind of draftChoices(duel)) seenEcho.add(kind);
  }
  eq(seenEcho.has('echoSigil'), true, 'player draft pool includes echoSigil');
  // No first card: no preview number, not playable
  {
    const s = freshCase();
    const c = makeCard('echoSigil');
    s.player.hand = [c];
    eq(previewCardImpact(s, s.player, c), null, 'echoSigil preview null before any play');
    eq(canPlayCard(s, s.player, c), false, 'echoSigil not playable first');
  }
  // First card emberSnap deals 3 (stored), echo copies half = 1 raw
  {
    const s = freshCase();
    s.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    const first = makeCard('emberSnap');
    s.player.hand = [first];
    playCard(s, s.player, first.uid);
    eq(s.rival.hp, 27, 'echo setup: emberSnap dealt 3');
    eq(s.player.ctx.played[0].damageDealt, 3, 'played record stores damageDealt 3');
    const echo = makeCard('echoSigil');
    s.player.hand = [echo];
    const pv = previewCardImpact(s, s.player, echo);
    eq(pv.label, 'ECHO', 'echoSigil preview label ECHO');
    eq(pv.amount, 1, 'echoSigil preview half of 3 = 1');
    const res = playCard(s, s.player, echo.uid);
    eq(res.events.find((e) => e.type === 'damage').amount, 1, 'echoSigil actual copy damage 1');
    eq(s.rival.hp, 26, 'echoSigil lands 1 more');
    // second echo same turn copies the same first card again
    const echo2 = makeCard('echoSigil');
    s.player.hand = [echo2];
    eq(previewCardImpact(s, s.player, echo2).amount, 1, 'second echoSigil still copies first card');
  }
  // Advantage first hit 5 -> echo 2 (floor); shield absorbs echo raw
  {
    const s = freshCase();
    s.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    s.rival.lastPlayedElement = 'grove';
    const first = makeCard('emberSnap');
    s.player.hand = [first];
    playCard(s, s.player, first.uid);
    eq(s.player.ctx.played[0].damageDealt, 5, 'advantage emberSnap dealt 5 stored');
    s.rival.shield = 5;
    const echo = makeCard('echoSigil');
    s.player.hand = [echo];
    eq(previewCardImpact(s, s.player, echo).amount, 2, 'echoSigil preview floor(5/2) = 2');
    const res = playCard(s, s.player, echo.uid);
    const dmg = res.events.find((e) => e.type === 'damage');
    eq(dmg.amount, 2, 'echoSigil raw amount 2');
    eq(dmg.blocked, 2, 'echoSigil fully blocked by shield 5');
    eq(dmg.hpDamage, 0, 'echoSigil blocked: no HP damage');
  }
  // Glass Table does not add to the raw copy (first hit 4 with glass -> echo 2, not 3)
  {
    const s = freshCase();
    applyRelic(s.player, 'glassTable');
    s.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    const first = makeCard('emberSnap');
    s.player.hand = [first];
    playCard(s, s.player, first.uid);
    eq(s.player.ctx.played[0].damageDealt, 4, 'glass emberSnap dealt 4 stored');
    const echo = makeCard('echoSigil');
    s.player.hand = [echo];
    eq(previewCardImpact(s, s.player, echo).amount, 2, 'echoSigil preview raw half (no glass bonus)');
    const res = playCard(s, s.player, echo.uid);
    eq(res.events.find((e) => e.type === 'damage').amount, 2, 'echoSigil actual raw 2 under glass');
  }
  // Non-damage first card: echo copies 0
  {
    const s = freshCase();
    const first = makeCard('stoneGuard');
    s.player.hand = [first];
    playCard(s, s.player, first.uid);
    eq(s.player.ctx.played[0].damageDealt, 0, 'stoneGuard stored damageDealt 0');
    const echo = makeCard('echoSigil');
    s.player.hand = [echo];
    eq(previewCardImpact(s, s.player, echo).amount, 0, 'echoSigil of shield card previews 0');
  }
}

// round 50: one expansion per component (tideTithe, slowStudy draw, honours, rival reflex, story recap, structure)
{
  eq(typeof CARD_ART.tideTithe, 'string', 'tideTithe sigil exists');
  eq(typeof CARD_ART.slowStudy, 'string', 'slowStudy sigil exists');
  eq(buildDeck(Math.random).some((c) => c.kind === 'tideTithe'), false, 'tideTithe not in base deck');
  eq(buildDeck(Math.random).some((c) => c.kind === 'slowStudy'), false, 'slowStudy not in base deck');
  eq(upgradeSymbolForKind('tideTithe'), '✚', 'tideTithe symbol heal');
  eq(isUpgradeableKind('slowStudy'), false, 'slowStudy not upgradeable (fixed draw)');
  // Tide Tithe: heal 3 +2/self-Burn, then Burn 2
  {
    const s = freshCase();
    s.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    s.player.hp = 10;
    const c = makeCard('tideTithe');
    s.player.hand = [c];
    eq(previewCardImpact(s, s.player, c).amount, 3, 'tideTithe burn0 preview 3');
    playCard(s, s.player, c.uid);
    eq(s.player.hp, 13, 'tideTithe burn0 actual hp 10->13');
    eq(s.player.burn, 2, 'tideTithe re-burns self 2');
    const b = freshCase();
    b.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    b.player.hp = 10;
    b.player.burn = 3;
    const bc = makeCard('tideTithe');
    b.player.hand = [bc];
    eq(previewCardImpact(b, b.player, bc).amount, 9, 'tideTithe burn3 preview 9');
    playCard(b, b.player, bc.uid);
    eq(b.player.hp, 19, 'tideTithe burn3 actual hp 10->19');
    const f = freshCase();
    f.location = LOCATIONS.find((l) => l.kind === 'ferryman-rest');
    f.player.hp = 10;
    const fc = makeCard('tideTithe');
    f.player.hand = [fc];
    eq(previewCardImpact(f, f.player, fc).amount, 5, 'tideTithe ferryman preview 3+2');
    playCard(f, f.player, fc.uid);
    eq(f.player.hp, 15, 'tideTithe ferryman actual hp 10->15');
  }
  // Slow Study: delayed draw lands 2 cards next turn
  {
    const s = freshCase();
    const c = makeCard('slowStudy');
    s.player.hand = [c];
    const pv = previewCardImpact(s, s.player, c);
    eq(pv.label, 'NEXT', 'slowStudy preview label NEXT');
    eq(pv.amount, 2, 'slowStudy preview 2');
    const deckBefore = s.player.deck.length;
    playCard(s, s.player, c.uid);
    eq(s.player.hand.length, 0, 'slowStudy draws nothing immediately');
    eq(s.player.pendingNext[0].kind, 'draw', 'slowStudy pending kind draw');
    const ev = beginTurn(s, s.player);
    eq(s.player.hand.length, 6, 'slowStudy lands 2 drawn cards next turn (plus 4 turn draw)');
    eq(s.player.deck.length, deckBefore - 6, 'slowStudy + turn draw both came from deck');
    eq(ev.some((e) => e.type === 'delayed-draw' && e.amount === 2), true, 'slowStudy delayed-draw event');
    eq(s.player.pendingNext.length, 0, 'slowStudy pending cleared');
  }
  // Rival defensive reflex vs lethal pending damage
  {
    const s = freshCase();
    s.rival.hp = 5;
    s.rival.shield = 0;
    s.rival.hand = [makeCard('emberSnap'), makeCard('stoneGuard')];
    s.player.pendingNext = [];
    const calmPick = pickNextRivalCard(s).kind;
    s.player.pendingNext = [{ kind: 'damage', amount: 8, sourceKind: 'slowEmber' }];
    eq(pickNextRivalCard(s).kind, 'stoneGuard', 'rival guards vs lethal pending damage');
    s.player.pendingNext = [{ kind: 'damage', amount: 2, sourceKind: 'slowEmber' }];
    eq(pickNextRivalCard(s).kind, calmPick, 'rival reflex only when pending damage is lethal');
  }
  // Story loop recap thresholds
  eq(loopRecapLine(7), '', 'loopRecap empty at best 7');
  eq(loopRecapLine(13).includes('Loop 1'), true, 'loopRecap Loop 1 sealed at best 13 (roster-8 fix R65)');
  eq(loopRecapLine(14).includes('Loop 1'), true, 'loopRecap Loop 1 sealed at best 14');
  eq(loopRecapLine(21).includes('Loop 2'), true, 'loopRecap Loop 2 sealed at best 21');
  // Honours additions
  {
    const on = achievementsForCareer({ bossWins: 3, daily: Object.fromEntries(Array.from({ length: 14 }, (_, i) => ['2026-03-' + String(i + 1).padStart(2, '0'), true])) });
    const byId = Object.fromEntries(on.map((a) => [a.id, a.unlocked]));
    eq(byId['boss-3'], true, 'honour boss-3 at 3 boss wins');
    eq(byId['daily-14'], true, 'honour daily-14 at 14-day streak');
    const off = Object.fromEntries(achievementsForCareer({ bossWins: 2, daily: {} }).map((a) => [a.id, a.unlocked]));
    eq(off['boss-3'], false, 'honour boss-3 locked at 2');
    eq(off['daily-14'], false, 'honour daily-14 locked without streak');
  }
  // Structure hooks for fx pitch / input guard / app seed row
  {
    const fxSrc = readFileSync(new URL('../game/fx/fx.js', import.meta.url), 'utf8');
    eq(fxSrc.includes('ELEMENT_PITCH'), true, 'fx pitches play sound per element');
    const inputSrc = readFileSync(new URL('../game/input/input.js', import.meta.url), 'utf8');
    eq(inputSrc.includes('isContentEditable'), true, 'input guards game keys in form fields');
    const mainSrc = readFileSync(new URL('../game/app/main.js', import.meta.url), 'utf8');
    eq(mainSrc.includes("'Seed'"), true, 'pause stats show duel seed');
    eq(mainSrc.includes('loopRecapLine'), true, 'app shows loop recap in story progress');
  }
}

// round 51: player level, fusion expansion, upgrade level 2, Vesper ability, Kettil boss
{
  // derived level + shield bonus
  eq(careerLevel({ wins: 0 }), 1, 'level 1 at 0 wins');
  eq(careerLevel({ wins: 14 }), 3, 'level 3 at 14 wins');
  eq(careerLevel({ wins: 35 }), 8, 'level 8 at 35 wins');
  eq(levelShieldBonus({ wins: 14 }), 0, 'level shield 0 below L4');
  eq(levelShieldBonus({ wins: 15 }), 1, 'level shield +1 at L4');
  eq(levelShieldBonus({ wins: 35 }), 2, 'level shield capped +2 at L8');
  eq(careerLevel(null), 1, 'level defaults on null career');
  // fusion expansion: recipes, shrink-by-one, preview == play
  eq(findFusionRecipe('kindling', 'cinderVeil'), 'veiledKindle', 'fusion recipe kindling+cinderVeil');
  eq(findFusionRecipe('thornwick', 'heartthorn'), 'heartwick', 'fusion recipe thornwick+heartthorn');
  eq(isFusedKind('veiledKindle'), true, 'veiledKindle flagged fused');
  eq(isFusedKind('heartwick'), true, 'heartwick flagged fused');
  {
    const fused = fuseCardsInDeck([makeCard('kindling'), makeCard('cinderVeil'), makeCard('emberSnap')], 'veiledKindle');
    eq(fused.ok, true, 'veiledKindle fuse succeeds');
    eq(fused.cards.length, 2, 'fusion shrinks deck by one');
    eq(fused.cards.some((c) => c.kind === 'veiledKindle'), true, 'fused result in deck');
  }
  {
    const s = freshCase();
    s.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    const c = makeCard('veiledKindle');
    s.player.hand = [c];
    eq(previewCardImpact(s, s.player, c).amount, 4, 'veiledKindle preview 4');
    const res = playCard(s, s.player, c.uid);
    eq(res.events.find((e) => e.type === 'damage').amount, 4, 'veiledKindle actual 4');
    eq(s.player.ctx.kindled, true, 'veiledKindle kindles next flame');
    eq(s.player.ctx.veil, true, 'veiledKindle veils next flame');
    const h = freshCase();
    h.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    h.player.thorns = 2;
    const hc = makeCard('heartwick');
    h.player.hand = [hc];
    eq(previewCardImpact(h, h.player, hc).amount, 8, 'heartwick preview 4+2*thorns2');
    playCard(h, h.player, hc.uid);
    eq(h.rival.hp, 22, 'heartwick actual damage 8');
    eq(h.player.shield, 3, 'heartwick secondary shield 3');
    eq(h.player.thorns, 4, 'heartwick grows thorns to cap 4');
  }
  // upgrade level 2: options, preview == play (+2), run-save roundtrip + old format
  {
    const plain = makeCard('emberSnap');
    const o1 = upgradeOptionsForDeck([plain]);
    eq(o1[0].level, 1, 'upgrade option level 1 for plain copy');
    const one = makeCard('emberSnap'); one.up = true;
    const o2 = upgradeOptionsForDeck([one]);
    eq(o2.length, 1, 'level-1 copy still offers upgrade');
    eq(o2[0].level, 2, 'upgrade option level 2 for level-1 copy');
    const two = makeCard('emberSnap'); two.up = true; two.up2 = true;
    eq(upgradeOptionsForDeck([two]).length, 0, 'level-2 copy offers no further upgrade');
    const s = freshCase();
    s.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    const c = makeCard('emberSnap'); c.up = true; c.up2 = true;
    s.player.hand = [c];
    eq(previewCardImpact(s, s.player, c).amount, 5, 'level-2 emberSnap preview 3+2');
    const res = playCard(s, s.player, c.uid);
    eq(res.events.find((e) => e.type === 'damage').amount, 5, 'level-2 emberSnap actual 5');
    const g = freshCase();
    g.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    const gc = makeCard('stoneGuard'); gc.up = true; gc.up2 = true;
    g.player.hand = [gc];
    eq(previewCardImpact(g, g.player, gc).amount, 8, 'level-2 stoneGuard preview 6+2');
    playCard(g, g.player, gc.uid);
    eq(g.player.shield, 8, 'level-2 stoneGuard actual shield 8');
    const saved = serializeRunSave({ ladderStage: 1, personaIdx: 0, hp: 20, cards: [{ kind: 'emberSnap', up: true, up2: true }], relics: [], ascension: 0, difficulty: 'adept' }, 7);
    eq(saved.deck[0].up, 2, 'run-save serializes upgrade level 2');
    const loaded = deserializeRunSave(saved);
    eq(loaded.deck[0].up, 2, 'run-save roundtrip keeps level 2');
    const carry = runSaveToCarry(loaded);
    eq(carry.cards[0].up, true, 'carry restores up flag');
    eq(carry.cards[0].up2, true, 'carry restores up2 flag');
    const oldFormat = deserializeRunSave({ v: 1, mode: 'ladder', ladderStage: 1, personaIdx: 0, hp: 20, maxHp: 30, deck: [{ kind: 'emberSnap', foil: false, up: true }], relics: [], ascension: 0, difficulty: 'adept', seed: 3 });
    eq(oldFormat.deck[0].up, 1, 'old boolean up loads as level 1');
  }
  // Vesper emberwitch: her Flame hits +1 (preview and play), player unaffected
  {
    const s = createDuel(11, { trait: 'emberwitch' });
    s.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    s.rival.energy = 6;
    s.rival.shield = 0;
    const rc = makeCard('emberSnap');
    s.rival.hand = [rc];
    eq(previewCardImpact(s, s.rival, rc).amount, 4, 'emberwitch rival emberSnap preview 3+1');
    const res = playCard(s, s.rival, rc.uid);
    eq(res.events.find((e) => e.type === 'damage').amount, 4, 'emberwitch rival emberSnap actual 4');
    const pc = makeCard('emberSnap');
    s.player.hand = [pc];
    eq(previewCardImpact(s, s.player, pc).amount, 3, 'emberwitch does not buff player flame');
  }
  // Kettil: rotation, intent, bell discard
  {
    eq(loopBossForStage(39, 8).id, 'kettil', 'loop 4 boss is Kettil');
    eq(loopBossForStage(15, 8).id, 'maela', 'loop 1 boss still Maela');
    const s = createDuel(11, { trait: 'bell' });
    eq(previewIntent(s).kind, 'bell', 'kettil intent warns about the bell');
    const f = freshCase();
    f.rivalTrait = 'bell';
    f.player.hand = [makeCard('emberSnap'), makeCard('stoneGuard'), makeCard('tideMend')];
    const ev = beginTurn(f, f.rival);
    eq(f.player.hand.length, 2, 'bell discards one player card');
    eq(f.player.discard.length, 1, 'bell card lands in player discard');
    eq(ev.some((e) => e.type === 'bell' && e.amount === 1), true, 'bell event emitted');
    const e2 = freshCase();
    e2.rivalTrait = 'bell';
    e2.player.hand = [];
    const ev2 = beginTurn(e2, e2.rival);
    eq(ev2.some((e) => e.type === 'bell'), false, 'bell silent with empty player hand');
  }
  // round 52: mid-duel save — rng box, turn-start snapshot, corrupt discard
  {
    const r1 = makeRng(123);
    r1();
    const streamState = r1.getState();
    const expectedNext = r1();
    const r2 = makeRng(999, streamState);
    eq(r2(), expectedNext, 'makeRng restored stream continues exactly');
    const r3 = makeRng(123);
    r3();
    r3.setState(streamState);
    eq(r3(), expectedNext, 'makeRng setState rewinds the stream');
    eq(rngStateOf(r3, 7), r3.getState(), 'rngStateOf reads the box');
    eq(rngStateOf(null, 7), 7, 'rngStateOf falls back to the seed');
    eq(DUEL_SAVE_KEY, 'emberfall-duel-save', 'duel save has its own key');
    const s = createDuel(11, { trait: 'bell', personaId: 'kettil', rivalName: 'Kettil' });
    s.location = LOCATIONS.find((l) => l.kind === 'thorn-garden');
    s.round = 3;
    s.player.hp = 17;
    s.player.pendingNext = [{ kind: 'heal', amount: 5, sourceKind: 'dawnseed' }, { kind: 'damage', amount: 6, sourceKind: 'slowEmber' }];
    const playedRec = { ...makeCard('emberSnap'), chainCount: 1, kindledBonus: true, veiledBonus: false, advantage: true, costPaid: 0, damageDealt: 7 };
    s.player.ctx.played = [playedRec];
    s.log = [{ text: 'Round 3 starts', tone: 'player' }];
    const handBefore = s.player.hand.map((c) => c.kind + ':' + c.uid).join(',');
    const save = serializeDuelSave(s, { mode: 'ladder', ladderStage: 9, personaIdx: 9, currentPersonaIdx: 2, difficulty: 'archon', ascension: 2, dailyActive: false, discardUsed: true });
    eq(save !== null, true, 'duel save serializes at player turn start');
    eq(save.player.pendingNext.length, 2, 'duel save keeps pending gifts');
    const expectedAfterSave = s.rng();
    const restored = duelSaveToState(deserializeDuelSave(JSON.stringify(save)));
    eq(restored !== null, true, 'duel save roundtrips through JSON');
    eq(restored.turn, 'player', 'restored duel is at the player turn');
    eq(restored.round, 3, 'restored round preserved');
    eq(restored.location.kind, 'thorn-garden', 'restored location preserved');
    eq(restored.rivalTrait, 'bell', 'restored rival trait preserved');
    eq(restored.player.hp, 17, 'restored player HP preserved');
    eq(restored.player.hand.map((c) => c.kind + ':' + c.uid).join(','), handBefore, 'restored hand kinds and uids preserved');
    eq(restored.player.ctx.played[0].damageDealt, 7, 'restored played record keeps damageDealt for Echo');
    eq(restored.player.pendingNext[1].amount, 6, 'restored delayed damage amount preserved');
    eq(restored.player.stats.cardsPlayed, s.player.stats.cardsPlayed, 'restored stats preserved');
    eq(restored.rng(), expectedAfterSave, 'restored rng continues the saved stream');
    eq(duelSaveLabel(save).includes('Round 3'), true, 'duel save label shows the round');
    eq(duelResumeLine(save).includes('Round 3'), true, 'duel resume story line shows the round');
    reserveCardUids(['card-999999']);
    eq(makeCard('emberSnap').uid, 'card-1000000', 'uid counter is reserved past restored uids');
    eq(serializeDuelSave({ ...s, over: true }, {}), null, 'finished duel cannot be duel-saved');
    const rivalTurn = createDuel(11);
    rivalTurn.turn = 'rival';
    eq(serializeDuelSave(rivalTurn, {}), null, 'rival turn cannot be duel-saved');
    eq(deserializeDuelSave('{bad json'), null, 'corrupt duel save JSON discarded');
    eq(deserializeDuelSave({ ...save, v: 2 }), null, 'wrong duel save version discarded');
    eq(deserializeDuelSave({ ...save, turn: 'rival' }), null, 'non-player-turn duel save discarded');
    const badKind = JSON.parse(JSON.stringify(save));
    badKind.player.hand[0].kind = 'nopeCard';
    eq(deserializeDuelSave(badKind), null, 'unknown card kind in duel save discarded');
    const dupUid = JSON.parse(JSON.stringify(save));
    dupUid.player.discard[0] = { ...dupUid.player.hand[0] };
    eq(deserializeDuelSave(dupUid), null, 'duplicate pile uid in duel save discarded');
    const badHp = JSON.parse(JSON.stringify(save));
    badHp.player.hp = badHp.player.maxHp + 1;
    eq(deserializeDuelSave(badHp), null, 'HP above max in duel save discarded');
    const mainSrc52 = readFileSync(new URL('../game/app/main.js', import.meta.url), 'utf8');
    eq(mainSrc52.includes('autosaveDuel'), true, 'app autosaves the duel at turn starts');
    eq(mainSrc52.includes('resumeSavedDuel'), true, 'app can resume a saved duel');
    eq(mainSrc52.includes('DUEL_SAVE_KEY'), true, 'app uses the separate duel-save key');
    const html52 = readFileSync(new URL('../game/index.html', import.meta.url), 'utf8');
    eq(html52.includes('id="duel-continue-btn"'), true, 'title screen carries the duel resume button');
    eq(html52.includes('id="pause-save-title-btn"'), true, 'pause screen carries save-and-title');
  }
  // round 53: Ysolt hush boss, Banked Spark delayed energy, Briar Lens, Pale Tithe
  {
    eq(loopBossForStage(47, 8).id, 'ysolt', 'loop 5 boss is Ysolt');
    eq(loopBossForStage(55, 8).id, 'maren', 'loop 6 boss is Maren (R60)');
    eq(loopBossForStage(63, 8).id, 'rhea', 'loop 7 boss is Rhea (R63)');
    eq(loopBossForStage(71, 8).id, 'ossa', 'loop 8 boss is Ossa (R67)');
    eq(loopBossForStage(87, 8).id, 'maela', 'loop 10 boss rotates back to Maela (nine bosses R77)');
    eq(BOSS_STORY.ysolt.intro.length > 20, true, 'ysolt story intro substantive');
    eq(BOSS_STORY.ysolt.victory.length > 20, true, 'ysolt story victory substantive');
    const hs = createDuel(11, { trait: 'hush', personaId: 'ysolt', rivalName: 'Ysolt' });
    hs.player.shield = 7;
    eq(previewIntent(hs).kind, 'hush', 'ysolt intent warns the shield will fall');
    const hf = freshCase();
    hf.rivalTrait = 'hush';
    hf.player.shield = 8;
    const hev = beginTurn(hf, hf.rival);
    eq(hf.player.shield, 0, 'hush drops the standing player shield');
    eq(hev.some((e) => e.type === 'hush' && e.amount === 8), true, 'hush event reports the lost shield');
    const hf2 = freshCase();
    hf2.rivalTrait = 'hush';
    hf2.player.shield = 0;
    eq(beginTurn(hf2, hf2.rival).some((e) => e.type === 'hush'), false, 'hush silent with no shield to drop');
    // Banked Spark: NEXT 1 preview, frozen, pays +1 on top of refill
    const bs = freshCase();
    bs.player.energy = 6;
    const bc = makeCard('bankedSpark');
    bs.player.hand = [bc];
    eq(previewCardImpact(bs, bs.player, bc).label, 'NEXT', 'bankedSpark preview label NEXT');
    eq(previewCardImpact(bs, bs.player, bc).amount, 1, 'bankedSpark preview amount 1');
    const bres = playCard(bs, bs.player, bc.uid);
    eq(bres.ok, true, 'bankedSpark playable at 0 cost');
    eq(bs.player.pendingNext.length, 1, 'bankedSpark schedules a pending gift');
    eq(bs.player.pendingNext[0].kind, 'energy', 'bankedSpark pending kind is energy');
    eq(bs.player.pendingNext[0].amount, 1, 'bankedSpark pending amount frozen at 1');
    const bev = beginTurn(bs, bs.player);
    eq(bev.some((e) => e.type === 'delayed-energy' && e.amount === 1), true, 'bankedSpark pays delayed energy at turn start');
    eq(bs.player.pendingNext.length, 0, 'bankedSpark pending clears after paying');
    eq(deploymentHint(bs, bs.player, bc).includes('next turn'), true, 'bankedSpark deployment hint explains timing');
    // duel-save roundtrip keeps the new pending kind
    const ds = createDuel(11);
    ds.player.pendingNext = [{ kind: 'energy', amount: 1, sourceKind: 'bankedSpark' }];
    const dsave = serializeDuelSave(ds, {});
    eq(dsave.player.pendingNext[0].kind, 'energy', 'duel save keeps delayed-energy pending');
    eq(duelSaveToState(dsave).player.pendingNext[0].amount, 1, 'duel save restores delayed-energy pending');
    // Briar Lens: +2 on Thornbloom/Heartthorn, preview == play, Heartwick untouched
    const bl = freshCase();
    bl.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    bl.player.thorns = 2;
    applyRelic(bl.player, 'briarLens');
    eq(previewOf(bl, 'thornbloom').amount, 7, 'briarLens thornbloom preview 3+2thorns+2lens');
    eq(actualDamage(bl, 'thornbloom'), 7, 'briarLens thornbloom actual matches preview');
    const bl2 = freshCase();
    bl2.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    bl2.player.thorns = 2;
    applyRelic(bl2.player, 'briarLens');
    eq(previewOf(bl2, 'heartthorn').amount, 8, 'briarLens heartthorn preview 2+4thorns+2lens');
    eq(actualDamage(bl2, 'heartthorn'), 8, 'briarLens heartthorn actual matches preview');
    const bl3 = freshCase();
    bl3.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    bl3.player.thorns = 2;
    applyRelic(bl3.player, 'briarLens');
    const hwCard = makeCard('heartwick');
    bl3.player.hand = [hwCard];
    eq(previewCardImpact(bl3, bl3.player, hwCard).amount, 8, 'briarLens does not buff fused Heartwick');
    // Pale Tithe: +1 energy at turn start, shield gains -1 (after Iron -2, before upgrade)
    const pt = freshCase();
    pt.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    pt.round = 1;
    applyRelic(pt.player, 'paleTithe');
    const ptCard = makeCard('stoneGuard');
    pt.player.hand = [ptCard];
    eq(previewCardImpact(pt, pt.player, ptCard).amount, 5, 'paleTithe stoneGuard preview 6-1');
    playCard(pt, pt.player, ptCard.uid);
    eq(pt.player.shield, 5, 'paleTithe stoneGuard actual shield matches preview');
    const pt2 = freshCase();
    pt2.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    applyRelic(pt2.player, 'ironTithe');
    applyRelic(pt2.player, 'paleTithe');
    const pt2Card = makeCard('stoneGuard');
    pt2.player.hand = [pt2Card];
    eq(previewCardImpact(pt2, pt2.player, pt2Card).amount, 3, 'iron+pale stoneGuard preview 6-2-1');
    const pt3 = freshCase();
    pt3.round = 1;
    applyRelic(pt3.player, 'paleTithe');
    const pt3ev = beginTurn(pt3, pt3.player);
    eq(pt3ev.some((e) => e.type === 'pale-tithe'), true, 'paleTithe turn-start event emitted');
    eq(pt3.player.energy > 3, true, 'paleTithe grants +1 energy at turn start');
    const pt4 = freshCase();
    pt4.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    applyRelic(pt4.player, 'paleTithe');
    const pt4Card = makeCard('dawnward');
    pt4.player.hand = [pt4Card];
    eq(previewCardImpact(pt4, pt4.player, pt4Card).amount, 4, 'paleTithe dawnward NEXT preview 5-1');
    playCard(pt4, pt4.player, pt4Card.uid);
    eq(pt4.player.pendingNext[0].amount, 4, 'paleTithe dawnward frozen amount matches preview');
    const html53 = readFileSync(new URL('../game/index.html', import.meta.url), 'utf8');
    eq(html53.includes('id="pv-ysolt"'), true, 'ysolt portrait variant exists');
    eq(html53.includes('id="pv-kettil"'), true, 'kettil portrait variant exists (added R53)');
    const render53 = readFileSync(new URL('../game/render/render.js', import.meta.url), 'utf8');
    eq(render53.includes("'ysolt'"), true, 'render toggles the ysolt rival class');
  }
  // round 54: Ember Waltz fusion, level honours/titles, arrow hover cycling, render perf signature
  {
    eq(findFusionRecipe('emberSnap', 'cinderWaltz'), 'emberWaltz', 'emberWaltz recipe is Ember Snap + Cinder Waltz');
    eq(isFusedKind('emberWaltz'), true, 'emberWaltz is a fused kind');
    const early = freshCase();
    early.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    early.player.ctx.played = [playedOf('emberSnap')];
    eq(previewOf(early, 'emberWaltz').amount, 5, 'emberWaltz early preview 3+chain2');
    eq(actualDamage(early, 'emberWaltz'), 5, 'emberWaltz early actual matches preview');
    eq(early.rival.burn, 0, 'emberWaltz early sets no burn (Ember Snap keeps that edge)');
    const late = freshCase();
    late.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    late.player.ctx.played = [playedOf('kindling'), playedOf('emberSnap')];
    late.player.ctx.kindled = true;
    late.rival.lastPlayedElement = 'grove';
    eq(previewOf(late, 'emberWaltz').amount, 14, 'emberWaltz late preview 3+4+chain2+kindle3+adv2');
    eq(actualDamage(late, 'emberWaltz'), 14, 'emberWaltz late actual matches preview');
    eq(late.rival.burn, 2, 'emberWaltz late sets Burning 2');
    const upState = freshCase();
    upState.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    const upCard = makeCard('emberWaltz');
    upCard.up = true;
    upState.player.hand = [upCard];
    eq(previewCardImpact(upState, upState.player, upCard).amount, 4, 'emberWaltz upgrade preview 3+1up');
    eq(playCard(upState, upState.player, upCard.uid).events.find((e) => e.type === 'damage').amount, 4, 'emberWaltz upgrade actual matches preview');
    const fusedDeck = [makeCard('emberSnap'), makeCard('cinderWaltz')];
    const fusedResult = fuseCardsInDeck(fusedDeck, 'emberWaltz');
    eq(fusedResult.ok, true, 'emberWaltz fusion consumes both ingredients');
    eq(fusedResult.cards.length, 1, 'emberWaltz fusion shrinks the deck by one');
    eq(fusedResult.cards[0].kind, 'emberWaltz', 'emberWaltz fusion result kind');
    eq(achievementsForCareer({ wins: 19 }).find((a) => a.id === 'level-5').unlocked, false, 'level-5 honour locked at 19 wins (level 4)');
    eq(achievementsForCareer({ wins: 20 }).find((a) => a.id === 'level-5').unlocked, true, 'level-5 honour unlocked at 20 wins (level 5)');
    eq(achievementsForCareer({ wins: 45 }).find((a) => a.id === 'level-10').unlocked, true, 'level-10 honour unlocked at 45 wins (level 10)');
    eq(achievementsForCareer({}).length, 45, 'forty-five honours after gauntlet-40 (R87)');
    eq(levelTitle(1), 'Sparkbearer', 'level 1 title');
    eq(levelTitle(3), 'Ember Adept', 'level 3 title');
    eq(levelTitle(5), 'Flame Keeper', 'level 5 title');
    eq(levelTitle(8), 'Ashen Warden', 'level 8 title');
    eq(levelTitle(12), 'Emberheart Keeper', 'level 12 title');
    const input54 = readFileSync(new URL('../game/input/input.js', import.meta.url), 'utf8');
    eq(input54.includes('ArrowLeft'), true, 'input binds ArrowLeft hover cycling');
    eq(input54.includes('onCycleHover'), true, 'input routes arrow cycling to the app');
    const main54 = readFileSync(new URL('../game/app/main.js', import.meta.url), 'utf8');
    eq(main54.includes('cycleHoverCard'), true, 'app cycles the deployment-bar read');
    eq(main54.includes('levelTitle'), true, 'app shows the level title in career stats');
    const render54 = readFileSync(new URL('../game/render/render.js', import.meta.url), 'utf8');
    eq(render54.includes('deckSig'), true, 'render deck viewer caches by uid signature');
    eq(render54.includes('rivalSig'), true, 'render rival viewer caches by uid signature');
  }
  // round 55: Slow Chill / Slow Thorns delayed status gifts, relic codex
  {
    const sc = freshCase();
    sc.player.energy = 6;
    const scCard = makeCard('slowChill');
    sc.player.hand = [scCard];
    eq(previewCardImpact(sc, sc.player, scCard).label, 'NEXT', 'slowChill preview label NEXT');
    eq(previewCardImpact(sc, sc.player, scCard).amount, 1, 'slowChill preview amount 1');
    const scRes = playCard(sc, sc.player, scCard.uid);
    eq(scRes.ok, true, 'slowChill playable');
    eq(sc.player.pendingNext[0].kind, 'weak', 'slowChill schedules a weak gift');
    const scEv = beginTurn(sc, sc.player);
    eq(sc.rival.weak, 1, 'slowChill applies Weakened at turn start');
    eq(scEv.some((e) => e.type === 'delayed-weak' && e.weakTotal === 1), true, 'slowChill delayed-weak event');
    const sc2 = freshCase();
    sc2.rival.weak = 2;
    sc2.player.pendingNext = [{ kind: 'weak', amount: 1, sourceKind: 'slowChill' }];
    beginTurn(sc2, sc2.player);
    eq(sc2.rival.weak, 2, 'slowChill respects the Weakened cap of 2');
    eq(delayedGiftLine('weak', 1).includes('weakened'), true, 'delayed weak story line');
    eq(delayedGiftLine('thorns', 3).includes('+3'), true, 'delayed thorns story line amount');
    const st = freshCase();
    st.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    st.player.energy = 6;
    const stCard = makeCard('slowThorns');
    st.player.hand = [stCard];
    eq(previewCardImpact(st, st.player, stCard).amount, 2, 'slowThorns plain preview NEXT 2');
    playCard(st, st.player, stCard.uid);
    eq(st.player.pendingNext[0].amount, 2, 'slowThorns frozen amount 2 at a plain seat');
    const st2 = freshCase();
    st2.location = LOCATIONS.find((l) => l.kind === 'thorn-garden');
    st2.player.energy = 6;
    applyRelic(st2.player, 'thornCrown');
    const st2Card = makeCard('slowThorns');
    st2.player.hand = [st2Card];
    eq(previewCardImpact(st2, st2.player, st2Card).amount, 4, 'slowThorns preview counts Crown + Thorn Garden (2+1+1)');
    playCard(st2, st2.player, st2Card.uid);
    eq(st2.player.pendingNext[0].amount, 4, 'slowThorns frozen amount matches preview with bonuses');
    const stEv = beginTurn(st2, st2.player);
    eq(st2.player.thorns, 4, 'slowThorns grows Thorns to the cap at turn start');
    eq(stEv.some((e) => e.type === 'delayed-thorns' && e.thornsTotal === 4), true, 'slowThorns delayed-thorns event');
    const ds55 = createDuel(11);
    ds55.player.pendingNext = [{ kind: 'weak', amount: 1, sourceKind: 'slowChill' }, { kind: 'thorns', amount: 3, sourceKind: 'slowThorns' }];
    const save55 = serializeDuelSave(ds55, {});
    eq(save55.player.pendingNext.map((p) => p.kind).join(','), 'weak,thorns', 'duel save keeps weak+thorns pending kinds');
    eq(duelSaveToState(save55).player.pendingNext[1].amount, 3, 'duel save restores thorns pending amount');
    eq(deploymentHint(sc, sc.player, makeCard('slowChill')).includes('next turn'), true, 'slowChill deployment hint');
    const main55 = readFileSync(new URL('../game/app/main.js', import.meta.url), 'utf8');
    eq(main55.includes('buildRelicCodex'), true, 'app builds the relic codex');
    const html55 = readFileSync(new URL('../game/index.html', import.meta.url), 'utf8');
    eq(html55.includes('id="relic-codex"'), true, 'help panel carries the relic codex grid');
    const render55 = readFileSync(new URL('../game/render/render.js', import.meta.url), 'utf8');
    eq(render55.includes("'weak' ? ' WEAK'"), true, 'pending chip labels delayed weak');
    eq(render55.includes("'thorns' ? ' THORNS'"), true, 'pending chip labels delayed thorns');
  }
  // round 56: eighth Warden Fenna (frostbite), Chill Mend
  {
    eq(RIVAL_PERSONAS.length, 8, 'eight wardens after Fenna (R56)');
    eq(RIVAL_PERSONAS[7].id, 'fenna', 'Fenna is the eighth warden');
    eq(RIVAL_PERSONAS[7].trait, 'frostbite', 'Fenna trait frostbite');
    eq(sparkForPersona('fenna'), 'Frost Spark', 'Fenna guards the Frost Spark');
    eq(WARDEN_STORY.fenna.intro.length > 20, true, 'fenna story intro substantive');
    eq(WARDEN_STORY.fenna.victory.length > 20, true, 'fenna story victory substantive');
    eq(chapterForStage(7, 8).title.startsWith('Chapter VIII'), true, 'Fenna opens Chapter VIII');
    const fs = createDuel(11, { trait: 'frostbite', personaId: 'fenna', rivalName: 'Fenna' });
    eq(previewIntent(fs).kind, 'frostbite', 'fenna intent warns about frostbite');
    eq(previewIntent(fs).text.length <= 44, true, 'frostbite intent text short');
    const ff = freshCase();
    ff.rivalTrait = 'frostbite';
    ff.round = 1;
    ff.player.energy = 3;
    const fev = beginTurn(ff, ff.player);
    eq(ff.player.energy, 2, 'frostbite chills the player turn by 1 energy');
    eq(fev.some((e) => e.type === 'frostbite' && e.amount === 1), true, 'frostbite event reports the lost energy');
    const ff2 = freshCase();
    ff2.rivalTrait = 'frostbite';
    ff2.round = 1;
    const ff2ev = beginTurn(ff2, ff2.rival);
    eq(ff2ev.some((e) => e.type === 'frostbite'), false, 'frostbite only chills the player turn, not the rival turn');
    const ff3 = freshCase();
    ff3.rivalTrait = 'frostbite';
    ff3.round = 1;
    ff3.player.energy = 3;
    ff3.player.pendingNext = [{ kind: 'energy', amount: 1, sourceKind: 'bankedSpark' }];
    beginTurn(ff3, ff3.player);
    eq(ff3.player.energy, 3, 'banked spark earns the frostbitten energy back');
    const cm = freshCase();
    cm.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    cm.player.hp = 10;
    cm.rival.weak = 0;
    const cmCard = makeCard('chillMend');
    cm.player.hand = [cmCard];
    eq(previewCardImpact(cm, cm.player, cmCard).amount, 4, 'chillMend preview heal 4');
    playCard(cm, cm.player, cmCard.uid);
    eq(cm.player.hp, 14, 'chillMend heals 4 without a weakened foe');
    eq(cm.player.shield, 0, 'chillMend grants no shield without a weakened foe');
    const cm2 = freshCase();
    cm2.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    cm2.player.hp = 10;
    cm2.rival.weak = 2;
    const cm2Card = makeCard('chillMend');
    cm2.player.hand = [cm2Card];
    eq(previewCardImpact(cm2, cm2.player, cm2Card).amount, 4, 'chillMend preview stays heal 4 (shield is the unbadged secondary)');
    playCard(cm2, cm2.player, cm2Card.uid);
    eq(cm2.player.hp, 14, 'chillMend heals 4 against a weakened foe');
    eq(cm2.player.shield, 2, 'chillMend shields 2 against a weakened foe');
    const html56 = readFileSync(new URL('../game/index.html', import.meta.url), 'utf8');
    eq(html56.includes('data-persona="7"'), true, 'title screen offers Fenna as rival 8');
    eq(html56.includes('id="pv-fenna"'), true, 'fenna portrait variant exists');
    const render56 = readFileSync(new URL('../game/render/render.js', import.meta.url), 'utf8');
    eq(render56.includes("'fenna'"), true, 'render toggles the fenna rival class');
  }
  // round 57: elite falls + spoils wiring, Slow Burn delayed burn
  {
    eq(isEliteStage(5, 8), true, 'stage 5 is the first-loop elite (roster 8)');
    eq(isEliteStage(13, 8), true, 'stage 13 is the gauntlet elite');
    eq(isEliteStage(15, 8), false, 'boss stage 15 is not elite');
    eq(isEliteStage(0, 8), false, 'opening stage is not elite');
    eq(isEliteStage(-1, 8), false, 'negative stage is not elite');
    eq(isEliteStage(7, 8), false, 'ladder finale is not elite');
    const bonus5 = stageRivalBonus(5, 8);
    eq(bonus5.isElite, true, 'elite bonus flag set at stage 5');
    eq(bonus5.isBoss, false, 'elite stage is not a boss stage');
    eq(bonus5.hpBonus, 28, 'elite stage bonus is stage*4 + 8');
    eq(stageRivalBonus(15, 8).isElite, false, 'boss stage carries no elite bonus');
    eq(eliteStageLine(5, 8).includes('Elite fall'), true, 'elite story line on elite stages');
    eq(eliteStageLine(7, 8), '', 'no elite story line off elite stages');
    const sbState = freshCase();
    sbState.player.energy = 6;
    const sbCard = makeCard('slowBurn');
    sbState.player.hand = [sbCard];
    eq(previewCardImpact(sbState, sbState.player, sbCard).label, 'NEXT', 'slowBurn preview label NEXT');
    eq(previewCardImpact(sbState, sbState.player, sbCard).amount, 2, 'slowBurn preview amount 2');
    const sbRes = playCard(sbState, sbState.player, sbCard.uid);
    eq(sbRes.ok, true, 'slowBurn playable');
    eq(sbState.player.pendingNext[0].kind, 'burn', 'slowBurn schedules a burn gift');
    eq(sbState.rival.burn, 0, 'slowBurn does not burn immediately');
    const sbEv = beginTurn(sbState, sbState.player);
    eq(sbState.rival.burn, 2, 'slowBurn applies Burning 2 at turn start');
    eq(sbEv.some((e) => e.type === 'delayed-burn' && e.burnTotal === 2), true, 'slowBurn delayed-burn event');
    eq(delayedGiftLine('burn', 2).includes('+2'), true, 'delayed burn story line amount');
    const ds57 = createDuel(11);
    ds57.player.pendingNext = [{ kind: 'burn', amount: 2, sourceKind: 'slowBurn' }];
    const save57 = serializeDuelSave(ds57, {});
    eq(save57.player.pendingNext[0].kind, 'burn', 'duel save keeps the burn pending kind');
    eq(deploymentHint(sbState, sbState.player, makeCard('slowBurn')).includes('next turn'), true, 'slowBurn deployment hint');
    const main57 = readFileSync(new URL('../game/app/main.js', import.meta.url), 'utf8');
    eq(main57.includes('Elite spoils'), true, 'app spoils a relic draft on elite victories');
    eq(main57.includes('eliteStageLine'), true, 'app narrates elite falls at duel start');
    const render57 = readFileSync(new URL('../game/render/render.js', import.meta.url), 'utf8');
    eq(render57.includes('ELITE'), true, 'render ladder label marks elite falls');
    eq(render57.includes("'burn' ? ' BURN'"), true, 'pending chip labels delayed burn');
  }
  // round 58: fourth seats per element, Ashen Mend, arrow aliases
  {
    eq(LOCATIONS.length, 32, 'thirty-two locations (eight per element R87)');
    for (const kind of ['wyrmrest', 'moonwell', 'ember-orchard', 'gravemound']) {
      eq(LOCATIONS.some((l) => l.kind === kind), true, 'location exists: ' + kind);
    }
    const wy = freshCase();
    wy.location = LOCATIONS.find((l) => l.kind === 'wyrmrest');
    wy.player.burn = 2;
    wy.player.hp = 30;
    beginTurn(wy, wy.player);
    eq(wy.player.hp, 27, 'wyrmrest burn tick deals burn +1 (2+1)');
    const gm = freshCase();
    gm.location = LOCATIONS.find((l) => l.kind === 'gravemound');
    gm.player.thorns = 2;
    gm.rival.shield = 0;
    const gmCard = makeCard('emberSnap');
    gm.rival.hand = [gmCard];
    gm.rival.energy = 6;
    const gmRes = playCard(gm, gm.rival, gmCard.uid);
    eq(gmRes.events.find((e) => e.type === 'thorns').amount, 3, 'gravemound thorn bite is thorns +1');
    const eo = freshCase();
    eo.location = LOCATIONS.find((l) => l.kind === 'ember-orchard');
    eo.player.hp = 10;
    const eoCard = makeCard('tideMend');
    eo.player.hand = [eoCard];
    playCard(eo, eo.player, eoCard.uid);
    eq(eo.player.hp, 14, 'ember orchard heal amount unchanged (badge exact)');
    eq(eo.player.thorns, 1, 'ember orchard played heal grows 1 Thorn');
    const mw = freshCase();
    mw.location = LOCATIONS.find((l) => l.kind === 'moonwell');
    mw.player.energy = 6;
    const mwCard = makeCard('slowStudy');
    mw.player.hand = [mwCard];
    eq(previewCardImpact(mw, mw.player, mwCard).amount, 3, 'moonwell slowStudy preview NEXT 3');
    playCard(mw, mw.player, mwCard.uid);
    eq(mw.player.pendingNext[0].amount, 3, 'moonwell slowStudy frozen amount 3');
    const mwEv = beginTurn(mw, mw.player);
    eq(mwEv.some((e) => e.type === 'delayed-draw' && e.amount === 3), true, 'moonwell delayed draw pays 3');
    const am = freshCase();
    am.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    am.player.hp = 10;
    am.player.discard = [makeCard('emberSnap'), makeCard('stoneGuard'), makeCard('tideMend')];
    const amCard = makeCard('ashenMend');
    am.player.hand = [amCard];
    eq(previewCardImpact(am, am.player, amCard).amount, 5, 'ashenMend preview 2 + 3 discards');
    playCard(am, am.player, amCard.uid);
    eq(am.player.hp, 15, 'ashenMend actual heal matches preview');
    eq(upgradeSymbolForKind('ashenMend'), '✚', 'ashenMend is heal-upgradeable');
    const am2 = freshCase();
    am2.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    am2.player.hp = 10;
    am2.player.discard = [makeCard('emberSnap'), makeCard('stoneGuard'), makeCard('tideMend')];
    const am2Card = makeCard('ashenMend');
    am2Card.up = true;
    am2.player.hand = [am2Card];
    eq(previewCardImpact(am2, am2.player, am2Card).amount, 6, 'ashenMend upgrade preview 5+1');
    playCard(am2, am2.player, am2Card.uid);
    eq(am2.player.hp, 16, 'ashenMend upgrade actual heal matches preview');
    const input58 = readFileSync(new URL('../game/input/input.js', import.meta.url), 'utf8');
    eq(input58.includes('ArrowDown'), true, 'input binds ArrowDown as a cycle alias');
    eq(input58.includes('ArrowUp'), true, 'input binds ArrowUp as a cycle alias');
  }
  // round 59: Ascension 4-5, per-warden wins in the career record
  {
    eq(achievementsForCareer({ bestAscensionClear: 3 }).find((a) => a.id === 'ascension-4').unlocked, false, 'A4 honour locked at best clear 3');
    eq(achievementsForCareer({ bestAscensionClear: 4 }).find((a) => a.id === 'ascension-4').unlocked, true, 'A4 honour unlocked at best clear 4');
    eq(achievementsForCareer({ bestAscensionClear: 5 }).find((a) => a.id === 'ascension-5').unlocked, true, 'A5 honour unlocked at best clear 5');
    const asc5Save = deserializeRunSave(serializeRunSave({ ladderStage: 1, personaIdx: 0, hp: 20, cards: [{ kind: 'emberSnap' }], relics: [], ascension: 5, difficulty: 'adept' }, 7));
    eq(asc5Save !== null && asc5Save.ascension === 5, true, 'run-save accepts Ascension 5');
    const asc6Save = JSON.parse(JSON.stringify(asc5Save));
    asc6Save.ascension = 6;
    eq(deserializeRunSave(asc6Save) !== null && deserializeRunSave(asc6Save).ascension === 6, true, 'run-save accepts Ascension 6 (R67)');
    const duelAsc = createDuel(11);
    eq(serializeDuelSave(duelAsc, { ascension: 5 }) !== null, true, 'duel save accepts Ascension 5 meta');
    eq(serializeDuelSave(duelAsc, { ascension: 6 }) !== null, true, 'duel save accepts Ascension 6 meta (R67)');
    eq(serializeDuelSave(duelAsc, { ascension: 7 }) !== null, true, 'duel save accepts Ascension 7 meta (R69)');
    eq(serializeDuelSave(duelAsc, { ascension: 8 }), null, 'duel save rejects Ascension 8 meta');
    eq(JSON.stringify(normalizeCareer({}).wardenWins), '{}', 'old career saves normalize wardenWins to empty map');
    eq(normalizeCareer({ wardenWins: { fenna: 2, vesper: 3 } }).wardenWins.fenna, 2, 'wardenWins roundtrips valid counts');
    eq(JSON.stringify(normalizeCareer({ wardenWins: { fenna: 'x', vesper: 3, bramble: -2 } }).wardenWins), '{"vesper":3}', 'wardenWins drops malformed entries');
    eq(Object.keys(normalizeCareer({ wardenWins: 'nope' }).wardenWins).length, 0, 'wardenWins non-object normalizes empty');
    const main59 = readFileSync(new URL('../game/app/main.js', import.meta.url), 'utf8');
    eq(main59.includes('wardenWins'), true, 'app records per-warden ladder wins');
    eq(main59.includes('savedAscension <= 5'), true, 'app restores Ascension 4-5 preferences');
    const html59 = readFileSync(new URL('../game/index.html', import.meta.url), 'utf8');
    eq(html59.includes('data-asc="4"'), true, 'title offers Ascension 4 Brutal');
    eq(html59.includes('data-asc="5"'), true, 'title offers Ascension 5 Severe');
  }
  // round 60: Maren tithe boss, Slowfire Sigil fusion
  {
    eq(loopBossForStage(55, 8).id, 'maren', 'loop 6 boss is Maren');
    eq(BOSS_STORY.maren.intro.length > 20, true, 'maren story intro substantive');
    eq(BOSS_STORY.maren.victory.length > 20, true, 'maren story victory substantive');
    const ms = createDuel(11, { trait: 'tithe', personaId: 'maren', rivalName: 'Maren' });
    eq(previewIntent(ms).kind, 'tithe', 'maren intent warns about the tithe');
    eq(previewIntent(ms).text.length <= 44, true, 'tithe intent text short');
    const mf = freshCase();
    mf.rivalTrait = 'tithe';
    mf.player.hp = 20;
    mf.player.shield = 6;
    const mev = beginTurn(mf, mf.rival);
    eq(mf.player.hp, 18, 'tithe takes 2 HP straight through shield');
    eq(mf.player.shield, 6, 'tithe does not touch shield');
    eq(mev.some((e) => e.type === 'tithe' && e.amount === 2), true, 'tithe event emitted at rival turn start');
    const mf2 = freshCase();
    mf2.rivalTrait = 'tithe';
    mf2.player.hp = 2;
    beginTurn(mf2, mf2.rival);
    eq(mf2.over, true, 'tithe can end the duel at low HP');
    eq(mf2.winner === mf2.rival, true, 'tithe kill credits the boss');
    eq(findFusionRecipe('emberSnap', 'slowBurn'), 'slowfireSigil', 'slowfire recipe is Ember Snap + Slow Burn');
    const sf = freshCase();
    sf.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    sf.player.energy = 6;
    const sfCard = makeCard('slowfireSigil');
    sf.player.hand = [sfCard];
    eq(previewCardImpact(sf, sf.player, sfCard).amount, 3, 'slowfire preview hit 3');
    const sfRes = playCard(sf, sf.player, sfCard.uid);
    eq(sfRes.events.find((e) => e.type === 'damage').amount, 3, 'slowfire actual hit matches preview');
    eq(sf.rival.burn, 0, 'slowfire does not burn immediately');
    eq(sf.player.pendingNext[0].kind, 'burn', 'slowfire schedules the delayed burn');
    beginTurn(sf, sf.player);
    eq(sf.rival.burn, 2, 'slowfire burn lands next turn');
    const sfUp = freshCase();
    sfUp.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    const sfUpCard = makeCard('slowfireSigil');
    sfUpCard.up = true;
    sfUp.player.hand = [sfUpCard];
    eq(previewCardImpact(sfUp, sfUp.player, sfUpCard).amount, 4, 'slowfire upgrade preview 3+1');
    const html60 = readFileSync(new URL('../game/index.html', import.meta.url), 'utf8');
    eq(html60.includes('id="pv-maren"'), true, 'maren portrait variant exists');
    const render60 = readFileSync(new URL('../game/render/render.js', import.meta.url), 'utf8');
    eq(render60.includes("'maren'"), true, 'render toggles the maren rival class');
  }
  // round 61: Molten Wall + Tidal Syphon fusions, Ash Lens relic
  {
    eq(findFusionRecipe('stoneGuard', 'moltenCore'), 'moltenWall', 'moltenWall recipe is Stone Guard + Molten Core');
    eq(findFusionRecipe('tideMend', 'frostSnare'), 'tidalSyphon', 'tidalSyphon recipe is Tide Mend + Frost Snare (same element)');
    const mw = freshCase();
    mw.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    const mwCard = makeCard('moltenWall');
    mw.player.hand = [mwCard];
    eq(previewCardImpact(mw, mw.player, mwCard).amount, 7, 'moltenWall preview shield 7');
    playCard(mw, mw.player, mwCard.uid);
    eq(mw.player.shield, 7, 'moltenWall actual shield matches preview');
    eq(mw.player.thorns, 2, 'moltenWall grows Thorns 2');
    const mw2 = freshCase();
    mw2.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    mw2.player.ctx.played = [playedOf('stoneGuard')];
    const mw2Card = makeCard('moltenWall');
    mw2.player.hand = [mw2Card];
    eq(previewCardImpact(mw2, mw2.player, mw2Card).amount, 9, 'moltenWall chain preview 7+2');
    const mw3 = freshCase();
    mw3.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    const mw3Card = makeCard('moltenWall');
    mw3Card.up = true;
    mw3.player.hand = [mw3Card];
    eq(previewCardImpact(mw3, mw3.player, mw3Card).amount, 8, 'moltenWall upgrade preview 7+1 (shield list)');
    playCard(mw3, mw3.player, mw3Card.uid);
    eq(mw3.player.shield, 8, 'moltenWall upgrade actual shield matches preview');
    const ts = freshCase();
    ts.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    ts.player.hp = 10;
    ts.rival.shield = 5;
    const tsCard = makeCard('tidalSyphon');
    ts.player.hand = [tsCard];
    eq(previewCardImpact(ts, ts.player, tsCard).amount, 4, 'tidalSyphon preview heal 4');
    playCard(ts, ts.player, tsCard.uid);
    eq(ts.player.hp, 14, 'tidalSyphon heals 4');
    eq(ts.rival.shield, 3, 'tidalSyphon steals 2 foe shield');
    eq(ts.player.shield, 2, 'tidalSyphon banks the stolen shield');
    const ts2 = freshCase();
    ts2.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    ts2.player.hp = 10;
    ts2.player.burn = 2;
    ts2.rival.shield = 0;
    const ts2Card = makeCard('tidalSyphon');
    ts2.player.hand = [ts2Card];
    eq(previewCardImpact(ts2, ts2.player, ts2Card).amount, 7, 'tidalSyphon cleanse preview 4+3');
    playCard(ts2, ts2.player, ts2Card.uid);
    eq(ts2.player.hp, 17, 'tidalSyphon cleanse heal matches preview');
    eq(ts2.player.burn, 0, 'tidalSyphon cleanses Burning');
    eq(isUpgradeableKind('tidalSyphon'), false, 'tidalSyphon stays out of upgrade lists (multi-effect)');
    const al = freshCase();
    al.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    al.player.discard = [makeCard('emberSnap'), makeCard('stoneGuard')];
    applyRelic(al.player, 'ashLens');
    eq(previewOf(al, 'ashenArchive').amount, 6, 'ashLens ashenArchive preview 2+2discard+2lens');
    eq(actualDamage(al, 'ashenArchive'), 6, 'ashLens ashenArchive actual matches preview');
    const al2 = freshCase();
    al2.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    al2.player.discard = [makeCard('emberSnap'), makeCard('stoneGuard')];
    applyRelic(al2.player, 'ashLens');
    eq(previewOf(al2, 'ashPhoenix').amount, 8, 'ashLens ashPhoenix preview 4+2discard+2lens');
    eq(actualDamage(al2, 'ashPhoenix'), 8, 'ashLens ashPhoenix actual matches preview');
  }
  // round 62: Tithe Cut discard-cost heal, per-boss career wins
  {
    const tc = freshCase();
    tc.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    tc.player.hp = 10;
    tc.player.energy = 6;
    const tcCard = makeCard('titheCut');
    tc.player.hand = [tcCard];
    eq(canPlayCard(tc, tc.player, tcCard), false, 'titheCut unplayable alone in hand');
    eq(previewCardImpact(tc, tc.player, tcCard), null, 'titheCut shows no number without a chosen discard');
    const fodder = makeCard('emberSnap');
    tc.player.hand = [tcCard, fodder];
    eq(canPlayCard(tc, tc.player, tcCard), true, 'titheCut playable with a discard candidate');
    eq(previewCardImpact(tc, tc.player, tcCard, fodder).amount, 4, 'titheCut preview 3 + fodder cost 1');
    const tcRes = playCard(tc, tc.player, tcCard.uid, fodder.uid);
    eq(tcRes.ok, true, 'titheCut plays with a named discard');
    eq(tc.player.hp, 14, 'titheCut heals 3 + fodder cost');
    eq(tc.player.discard.some((c) => c.uid === fodder.uid), true, 'titheCut fodder lands in discard');
    const tc2 = freshCase();
    tc2.location = LOCATIONS.find((l) => l.kind === 'tide-pool');
    tc2.player.hp = 10;
    tc2.player.energy = 6;
    const tc2Card = makeCard('titheCut');
    tc2Card.up = true;
    const fodder2 = makeCard('phoenixSigil');
    tc2.player.hand = [tc2Card, fodder2];
    eq(previewCardImpact(tc2, tc2.player, tc2Card, fodder2).amount, 9, 'titheCut preview at Tide Pool upgraded: 3+2+3pool+1up');
    playCard(tc2, tc2.player, tc2Card.uid, fodder2.uid);
    eq(tc2.player.hp, 19, 'titheCut actual heal matches preview');
    eq(playCard(tc2, tc2.player, tc2Card.uid, fodder2.uid).ok, false, 'titheCut replay without a discard fails');
    eq(JSON.stringify(normalizeCareer({}).bossWinsById), '{}', 'old career saves normalize bossWinsById to empty map');
    eq(normalizeCareer({ bossWinsById: { maren: 2, kettil: 1 } }).bossWinsById.maren, 2, 'bossWinsById roundtrips valid counts');
    eq(JSON.stringify(normalizeCareer({ bossWinsById: { maren: 'x', ysolt: 4 } }).bossWinsById), '{"ysolt":4}', 'bossWinsById drops malformed entries');
    const main62 = readFileSync(new URL('../game/app/main.js', import.meta.url), 'utf8');
    eq(main62.includes('bossWinsById'), true, 'app records per-boss wins');
    eq(main62.includes("'titheCut'"), true, 'app arms Tithe Cut and excludes it from the rival draft');
    const render62 = readFileSync(new URL('../game/render/render.js', import.meta.url), 'utf8');
    eq(render62.includes("cutCard.kind === 'titheCut' ? 'HEALS' : 'CUT'"), true, 'render labels Tithe Cut candidates HEALS');
  }
  // round 63: Rhea echo boss, lastTurnDamage tracking, E end-turn alias
  {
    eq(loopBossForStage(63, 8).id, 'rhea', 'loop 7 boss is Rhea');
    eq(BOSS_STORY.rhea.intro.length > 20, true, 'rhea story intro substantive');
    eq(BOSS_STORY.rhea.victory.length > 20, true, 'rhea story victory substantive');
    const et = freshCase();
    const played1 = { ...makeCard('emberSnap'), damageDealt: 7 };
    const played2 = { ...makeCard('stoneGuard'), damageDealt: 0 };
    et.player.ctx.played = [played1, played2];
    endTurn(et.player);
    eq(et.player.lastTurnDamage, 7, 'endTurn banks the turn damage for the echo');
    const ef = freshCase();
    ef.rivalTrait = 'echo';
    ef.player.lastTurnDamage = 10;
    ef.player.shield = 0;
    eq(previewIntent(ef).kind, 'echo', 'rhea intent warns about the echo');
    eq(previewIntent(ef).text.includes('≈5'), true, 'rhea intent states the exact echo amount');
    const eev = beginTurn(ef, ef.rival);
    eq(ef.player.hp, 25, 'echo returns half the last turn damage');
    eq(eev.some((e) => e.type === 'boss-echo' && e.amount === 5), true, 'boss-echo event carries the amount');
    const ef2 = freshCase();
    ef2.rivalTrait = 'echo';
    ef2.player.lastTurnDamage = 10;
    ef2.player.shield = 4;
    beginTurn(ef2, ef2.rival);
    eq(ef2.player.hp, 29, 'echo is absorbed by shield like a raw hit');
    const ef3 = freshCase();
    ef3.rivalTrait = 'echo';
    ef3.player.lastTurnDamage = 0;
    eq(previewIntent(ef3).kind === 'echo', false, 'no echo warning after a silent turn');
    const ef4 = freshCase();
    ef4.rivalTrait = 'echo';
    ef4.player.lastTurnDamage = 10;
    ef4.player.hp = 3;
    ef4.player.shield = 0;
    beginTurn(ef4, ef4.rival);
    eq(ef4.over, true, 'echo can end the duel');
    eq(ef4.winner === ef4.rival, true, 'echo kill credits Rhea');
    const ds63 = createDuel(11);
    ds63.player.lastTurnDamage = 9;
    const save63 = serializeDuelSave(ds63, {});
    eq(save63.player.lastTurnDamage, 9, 'duel save keeps lastTurnDamage');
    eq(duelSaveToState(save63).player.lastTurnDamage, 9, 'duel save restores lastTurnDamage');
    const noField = JSON.parse(JSON.stringify(save63));
    delete noField.player.lastTurnDamage;
    eq(deserializeDuelSave(noField).player.lastTurnDamage, 0, 'duel save without the field defaults lastTurnDamage to 0');
    const input63 = readFileSync(new URL('../game/input/input.js', import.meta.url), 'utf8');
    eq(input63.includes("key === 'e'"), true, 'input binds E as an end-turn alias');
    const html63 = readFileSync(new URL('../game/index.html', import.meta.url), 'utf8');
    eq(html63.includes('id="pv-rhea"'), true, 'rhea portrait variant exists');
    const render63 = readFileSync(new URL('../game/render/render.js', import.meta.url), 'utf8');
    eq(render63.includes("'rhea'"), true, 'render toggles the rhea rival class');
  }
}
  // round 64: Grove fusions (Dawnbriar/Thornwake), challenge seed chain,
  // seededWins career counter + honour, copy-link wiring
  {
    eq(findFusionRecipe('groveBloom', 'dawnseed'), 'dawnbriar', 'fusion recipe groveBloom+dawnseed');
    eq(findFusionRecipe('dawnseed', 'groveBloom'), 'dawnbriar', 'dawnbriar recipe order-insensitive');
    eq(findFusionRecipe('briarPatch', 'slowThorns'), 'thornwake', 'fusion recipe briarPatch+slowThorns');
    eq(CARD_LIBRARY.dawnbriar.element, 'grove', 'dawnbriar is grove');
    eq(CARD_LIBRARY.thornwake.element, 'grove', 'thornwake is grove');
    eq(recruitableKinds().includes('dawnbriar'), false, 'dawnbriar shop-only (not recruitable)');
    eq(recruitableKinds().includes('thornwake'), false, 'thornwake shop-only (not recruitable)');
    const groveFused = fuseCardsInDeck([makeCard('groveBloom'), makeCard('dawnseed'), makeCard('emberSnap')], 'dawnbriar');
    eq(groveFused.ok, true, 'dawnbriar fusion cooks');
    eq(groveFused.cards.length, 2, 'dawnbriar fusion shrinks deck by one');
    eq(isUpgradeableKind('dawnbriar'), true, 'dawnbriar heal-upgradeable (NEXT heal axis)');
    eq(isUpgradeableKind('thornwake'), false, 'thornwake not upgradeable (no thorn axis)');
    // Dawnbriar preview == frozen play amount: base 5, +2 advantage
    // (grove vs stone), +2 Pearl, +1 upgrade, Glass halves.
    const d1 = freshCase();
    eq(previewOf(d1, 'dawnbriar').amount, 5, 'dawnbriar preview base NEXT 5');
    const dbCard = makeCard('dawnbriar');
    d1.player.hand = [dbCard];
    const dbRes = playCard(d1, d1.player, dbCard.uid);
    eq(dbRes.ok, true, 'dawnbriar plays');
    eq(d1.player.pendingNext.length, 1, 'dawnbriar schedules one gift');
    eq(d1.player.pendingNext[0].kind, 'heal', 'dawnbriar gift is heal');
    eq(d1.player.pendingNext[0].amount, 5, 'dawnbriar frozen heal 5 == preview');
    eq(d1.player.hand.length, 1, 'dawnbriar drew 1 immediately (secondary)');
    const d2 = freshCase();
    d2.rival.lastPlayedElement = 'stone';
    d2.player.relics = ['tidePearl'];
    eq(previewOf(d2, 'dawnbriar').amount, 9, 'dawnbriar preview buffed 9 (adv+pearl)');
    const d2Card = makeCard('dawnbriar');
    d2.player.hand = [d2Card];
    playCard(d2, d2.player, d2Card.uid);
    eq(d2.player.pendingNext[0].amount, 9, 'dawnbriar frozen heal matches buffed preview');
    const d3 = freshCase();
    d3.player.relics = ['glassTable'];
    const d3Card = makeCard('dawnbriar');
    d3Card.up = true;
    const d3Preview = previewCardImpact(d3, d3.player, d3Card);
    eq(d3Preview.amount, 3, 'dawnbriar preview glass+up: floor((5+1)/2)=3');
    d3.player.hand = [d3Card];
    playCard(d3, d3.player, d3Card.uid);
    eq(d3.player.pendingNext[0].amount, 3, 'dawnbriar frozen heal matches glass+up preview');
    // Thornwake: NEXT thorns preview == frozen gain; immediate +2 now.
    const t1 = freshCase();
    eq(previewOf(t1, 'thornwake').amount, 2, 'thornwake preview NEXT thorns 2');
    const twCard = makeCard('thornwake');
    t1.player.hand = [twCard];
    const twRes = playCard(t1, t1.player, twCard.uid);
    eq(twRes.ok, true, 'thornwake plays');
    eq(t1.player.thorns, 2, 'thornwake grows Thorns now (+2)');
    eq(t1.player.pendingNext[0].kind, 'thorns', 'thornwake schedules thorns gift');
    eq(t1.player.pendingNext[0].amount, 2, 'thornwake frozen gain == preview');
    const t2 = freshCase();
    t2.player.relics = ['thornCrown'];
    eq(previewOf(t2, 'thornwake').amount, 3, 'thornwake preview with Thorn Crown 3');
    const t2Card = makeCard('thornwake');
    t2.player.hand = [t2Card];
    playCard(t2, t2.player, t2Card.uid);
    eq(t2.player.pendingNext[0].amount, 3, 'thornwake frozen gain matches crowned preview');
    // Challenge-seed chain: fall 0 is the seed itself, later falls derive.
    eq(seedForFall(100, 0), 100, 'seedForFall fall 0 is the base seed');
    eq(seedForFall(100, 2), seedForFall(100, 2), 'seedForFall deterministic');
    eq(seedForFall(100, 1) !== 100, true, 'seedForFall fall 1 derives a new seed');
    eq(seedForFall(0, 0), 0, 'seedForFall zero base stays zero at fall 0');
    // Career: seededWins normalizes old saves to 0, honour derives.
    eq(normalizeCareer({}).seededWins, 0, 'old career seededWins defaults 0');
    eq(normalizeCareer({ seededWins: 2 }).seededWins, 2, 'seededWins kept when stored');
    eq(achievementsForCareer({ seededWins: 1 }).find((a) => a.id === 'seeded-win').unlocked, true, 'seeded-win honour at 1');
    eq(achievementsForCareer({}).find((a) => a.id === 'seeded-win').unlocked, false, 'seeded-win honour locked at 0');
    // Story: seeded line carries the seed, empty at 0.
    eq(seededLine(42).includes('42'), true, 'seededLine shows the seed');
    eq(seededLine(0), '', 'seededLine empty without a seed');
    eq(seededLine(42).length <= 80, true, 'seededLine within intro budget');
    // Wiring: challenge seed, copy link, sounds, pause button, hints.
    const main64 = readFileSync(new URL('../game/app/main.js', import.meta.url), 'utf8');
    eq(main64.includes('challengeSeed'), true, 'app parses the challenge seed');
    eq(main64.includes('seedForFall'), true, 'app derives falls via seedForFall');
    eq(main64.includes('function copySeedLink'), true, 'app has copySeedLink');
    eq(main64.includes('career.seededWins'), true, 'app counts seededWins on a win');
    eq(main64.includes("playSound('fuse')"), true, 'app plays the fuse sound on fusion');
    const fx64 = readFileSync(new URL('../game/fx/fx.js', import.meta.url), 'utf8');
    eq(fx64.includes("case 'seed'"), true, 'fx has the seed sound');
    eq(fx64.includes("case 'fuse'"), true, 'fx has the fuse sound');
    const in64 = readFileSync(new URL('../game/input/input.js', import.meta.url), 'utf8');
    eq(in64.includes("key === 'y'"), true, 'input binds Y to the seed link');
    eq(in64.includes('pause-copy-btn'), true, 'input binds the pause copy button');
    const html64 = readFileSync(new URL('../game/index.html', import.meta.url), 'utf8');
    eq(html64.includes('id="pause-copy-btn"'), true, 'pause screen has the copy button');
    const render64 = readFileSync(new URL('../game/render/render.js', import.meta.url), 'utf8');
    eq(render64.includes('pauseCopyBtn'), true, 'render caches the copy button element');
    const hintState = freshCase();
    eq(deploymentHint(hintState, hintState.player, makeCard('dawnbriar')).includes('next turn start'), true, 'dawnbriar deployment hint reads next-turn');
    eq(deploymentHint(hintState, hintState.player, makeCard('thornwake')).includes('next turn start'), true, 'thornwake deployment hint reads next-turn');
  }
  // round 65: Bulwark Heart boss relic, rival incoming intent,
  // warden-sweep honour, loop-recap roster fix, high contrast (K)
  {
    eq(BOSS_RELIC_IDS.length, 14, 'boss relic pool has fourteen (Runheart R85)');
    eq(BOSS_RELIC_IDS.includes('bulwarkHeart'), true, 'bulwarkHeart in boss pool');
    // Bulwark preview == play at the Stone Heart position.
    const b1 = freshCase();
    applyRelic(b1.player, 'bulwarkHeart');
    eq(previewOf(b1, 'stoneGuard').amount, 7, 'bulwark preview stoneGuard 6+1=7');
    const b1Card = makeCard('stoneGuard');
    b1.player.hand = [b1Card];
    playCard(b1, b1.player, b1Card.uid);
    eq(b1.player.shield, 7, 'bulwark actual shield 7 == preview');
    const b2 = freshCase();
    applyRelic(b2.player, 'stoneHeart');
    applyRelic(b2.player, 'bulwarkHeart');
    eq(previewOf(b2, 'stoneGuard').amount, 9, 'stone+bulwark stack preview 9');
    const b2Card = makeCard('stoneGuard');
    b2.player.hand = [b2Card];
    playCard(b2, b2.player, b2Card.uid);
    eq(b2.player.shield, 9, 'stone+bulwark actual shield 9');
    const b3 = freshCase();
    applyRelic(b3.player, 'bulwarkHeart');
    applyRelic(b3.player, 'ironTithe');
    eq(previewOf(b3, 'stoneGuard').amount, 5, 'bulwark+ironTithe preview 7-2=5 (floor order)');
    const b3Card = makeCard('stoneGuard');
    b3.player.hand = [b3Card];
    playCard(b3, b3.player, b3Card.uid);
    eq(b3.player.shield, 5, 'bulwark+ironTithe actual shield 5 == preview');
    const b4 = freshCase();
    applyRelic(b4.player, 'bulwarkHeart');
    eq(previewOf(b4, 'dawnward').amount, 6, 'dawnward preview NEXT 5+1 with bulwark');
    const b4Card = makeCard('dawnward');
    b4.player.hand = [b4Card];
    playCard(b4, b4.player, b4Card.uid);
    eq(b4.player.pendingNext[0].amount, 6, 'dawnward frozen shield 6 == preview');
    // Rival incoming intent: a lethal Slow Ember makes her brace.
    const i1 = freshCase();
    i1.player.pendingNext = [{ kind: 'damage', amount: 40, sourceKind: 'slowEmber' }];
    const iIntent = previewIntent(i1);
    eq(iIntent.kind, 'incoming', 'incoming intent warns vs lethal delayed hit');
    eq(iIntent.text.includes('40'), true, 'incoming intent states the amount');
    const i2 = freshCase();
    i2.player.pendingNext = [{ kind: 'damage', amount: 5, sourceKind: 'slowEmber' }];
    eq(previewIntent(i2).kind !== 'incoming', true, 'no incoming warning below lethal threshold');
    // Warden-sweep honour from the per-warden win map.
    const sevenWardens = { vesper: 1, bramble: 1, odile: 1, sable: 1, ivo: 1, kael: 1, mira: 1 };
    eq(achievementsForCareer({ wardenWins: sevenWardens }).find((a) => a.id === 'warden-sweep').unlocked, false, 'warden-sweep locked at 7 wardens');
    eq(achievementsForCareer({ wardenWins: { ...sevenWardens, fenna: 2 } }).find((a) => a.id === 'warden-sweep').unlocked, true, 'warden-sweep unlocked at all 8');
    // Loop recap roster-8 boundaries (boss stages 7/15/23).
    eq(loopRecapLine(8).includes('Loop 1'), true, 'loopRecap Loop 1 at best 8 (stage 7 boss beaten)');
    eq(loopRecapLine(15).includes('Loop 2'), false, 'loopRecap still Loop 1 at best 15');
    eq(loopRecapLine(16).includes('Loop 2'), true, 'loopRecap Loop 2 at best 16 (stage 15 boss beaten)');
    // Wiring: relic sound, contrast toggle (K), CSS class, help line.
    const fx65 = readFileSync(new URL('../game/fx/fx.js', import.meta.url), 'utf8');
    eq(fx65.includes("case 'relic'"), true, 'fx has the boss-relic sound');
    const main65 = readFileSync(new URL('../game/app/main.js', import.meta.url), 'utf8');
    eq(main65.includes("playSound('relic')"), true, 'app plays relic sound on boss relic pick');
    eq(main65.includes('function toggleContrast'), true, 'app owns the contrast toggle');
    eq(main65.includes('applyContrastMode'), true, 'app applies contrast via render');
    const in65 = readFileSync(new URL('../game/input/input.js', import.meta.url), 'utf8');
    eq(in65.includes("key === 'k'"), true, 'input binds K to contrast');
    const render65 = readFileSync(new URL('../game/render/render.js', import.meta.url), 'utf8');
    eq(render65.includes('hc-mode'), true, 'render toggles the hc-mode class');
    const css65 = readFileSync(new URL('../game/styles.css', import.meta.url), 'utf8');
    eq(css65.includes('hc-mode #game-root'), true, 'css carries the hc-mode contrast rule');
    const html65 = readFileSync(new URL('../game/index.html', import.meta.url), 'utf8');
    eq(html65.includes('<b>K</b> contrast'), true, 'help lists the K contrast key');
    eq(html65.includes('(11 normal + 14 boss)'), true, 'help relic counts updated (Ferryheart/Opener R71)');
  }
  // round 66: exhaust pile + Rootcall recycle, duel-save pile,
  // collection reclaim, rival draft exclusion, wiring
  {
    // Playing an exhaust card lands on the exhaust pile, not discard.
    const x1 = freshCase();
    const phCard = makeCard('phoenixSigil');
    x1.player.hand = [phCard];
    const phRes = playCard(x1, x1.player, phCard.uid);
    eq(phRes.ok, true, 'phoenixSigil plays');
    eq(x1.player.exhaust.length, 1, 'exhausted card lands on exhaust pile');
    eq(x1.player.exhaust[0].uid, phCard.uid, 'exhaust pile keeps the physical card');
    eq(x1.player.discard.some((c) => c.uid === phCard.uid), false, 'exhausted card not in discard');
    // Rootcall returns the newest exhausted card (flags intact).
    const x2 = freshCase();
    const spentCard = makeCard('heartthorn');
    spentCard.up = true;
    x2.player.exhaust = [makeCard('soulSpark'), spentCard];
    const rcCard = makeCard('rootcall');
    x2.player.hand = [rcCard];
    const rcRes = playCard(x2, x2.player, rcCard.uid);
    eq(rcRes.ok, true, 'rootcall plays with exhaust available');
    eq(x2.player.hand.some((c) => c.uid === spentCard.uid), true, 'rootcall returns newest exhausted to hand');
    eq(x2.player.hand.find((c) => c.uid === spentCard.uid).up, true, 'returned card keeps its upgrade flag');
    eq(x2.player.exhaust.length, 1, 'exhaust pile shrinks by the reclaim');
    eq(rcRes.events.some((e) => e.type === 'exhaust-returned' && e.cardName === 'Heartthorn'), true, 'rootcall emits exhaust-returned with the card name');
    // Empty pile: fallback draw, always playable, no preview number.
    const x3 = freshCase();
    eq(previewOf(x3, 'rootcall'), null, 'rootcall preview is null (never guesses)');
    const rc2 = makeCard('rootcall');
    x3.player.hand = [rc2];
    const deckBefore = x3.player.deck.length;
    const rc2Res = playCard(x3, x3.player, rc2.uid);
    eq(rc2Res.ok, true, 'rootcall plays with empty exhaust');
    eq(x3.player.hand.length, 1, 'rootcall fallback draws 1');
    eq(x3.player.deck.length, deckBefore - 1, 'rootcall fallback consumed a deck card');
    // Rootcall is draft-only (REWARD pool) and rival-excluded (main).
    let sawRootcall = false;
    for (let seed = 1; seed <= 600 && !sawRootcall; seed++) {
      if (draftChoices(createDuel(seed * 7 + 1)).includes('rootcall')) sawRootcall = true;
    }
    eq(sawRootcall, true, 'rootcall appears in the player draft pool');
    // Duel-save roundtrips the exhaust pile; old saves default [].
    const ds66 = createDuel(11);
    ds66.player.exhaust = [makeCard('phoenixSigil'), makeCard('heartthorn')];
    ds66.rival.exhaust = [makeCard('soulSpark')];
    const save66 = serializeDuelSave(ds66, {});
    eq(save66.player.exhaust.length, 2, 'duel save keeps player exhaust pile');
    eq(save66.rival.exhaust.length, 1, 'duel save keeps rival exhaust pile');
    const restored66 = duelSaveToState(save66);
    eq(restored66.player.exhaust.length, 2, 'duel save restores exhaust pile');
    eq(restored66.player.exhaust[0].kind, 'phoenixSigil', 'restored exhaust kind intact');
    const oldSave66 = JSON.parse(JSON.stringify(save66));
    delete oldSave66.player.exhaust;
    delete oldSave66.rival.exhaust;
    const old66 = deserializeDuelSave(oldSave66);
    eq(old66.player.exhaust.length, 0, 'pre-R66 save exhaust defaults to [] (player)');
    eq(old66.rival.exhaust.length, 0, 'pre-R66 save exhaust defaults to [] (rival)');
    // Story + deployment hint.
    eq(exhaustReturnLine('Phoenix Sigil').includes('Phoenix Sigil'), true, 'exhaustReturnLine names the card');
    eq(exhaustReturnLine(''), '', 'exhaustReturnLine empty without a name');
    const hint66 = freshCase();
    eq(deploymentHint(hint66, hint66.player, makeCard('rootcall')).includes('exhausted'), true, 'rootcall deployment hint explains the reclaim');
    // Wiring: collection reclaim, rival exclusion, event sound, pause
    // pile row, career line, deck-viewer signature.
    const main66 = readFileSync(new URL('../game/app/main.js', import.meta.url), 'utf8');
    eq(main66.includes('state.player.exhaust'), true, 'app reclaims exhaust into the between-falls collection');
    eq(main66.includes("'rootcall'"), true, 'app excludes rootcall from the rival draft');
    eq(main66.includes("case 'exhaust-returned'"), true, 'app narrates the exhaust return');
    eq(main66.includes('· exhaust '), true, 'app pause piles row shows exhaust count');
    eq(main66.includes('Seeded wins '), true, 'app career line shows seeded wins');
    const fx66 = readFileSync(new URL('../game/fx/fx.js', import.meta.url), 'utf8');
    eq(fx66.includes("case 'return'"), true, 'fx has the return sound');
    const render66 = readFileSync(new URL('../game/render/render.js', import.meta.url), 'utf8');
    eq(render66.includes('player.exhaust'), true, 'render deck viewer counts the exhaust pile');
    const html66 = readFileSync(new URL('../game/index.html', import.meta.url), 'utf8');
    eq(html66.includes('<b>Rootcall:</b>'), true, 'help lists Rootcall');
  }
  // round 67: Ossa mantle boss, Ascension 6, Deep Well relic,
  // Thorn Tithe mutator, codex filter key (F)
  {
    eq(loopBossForStage(63, 8).id, 'rhea', 'loop 7 boss still Rhea with 8-boss rotation');
    eq(LOOP_BOSSES.find((b) => b.id === 'ossa').trait, 'mantle', 'ossa trait is mantle');
    eq(BOSS_STORY.ossa.intro.length > 20, true, 'ossa story intro substantive');
    eq(BOSS_STORY.ossa.victory.length > 20, true, 'ossa story victory substantive');
    const ossaDuel = createDuel(11, { trait: 'mantle' });
    eq(ossaDuel.rival.shield, 4, 'mantle boss opens with shield 4');
    const m1 = freshCase();
    m1.rivalTrait = 'mantle';
    m1.rival.shield = 9;
    const mEvents = beginTurn(m1, m1.rival);
    eq(m1.rival.shield, 4, 'mantle re-forms +4 shield after the turn reset');
    eq(mEvents.some((e) => e.type === 'mantle' && e.amount === 4), true, 'mantle event carries the amount');
    eq(previewIntent(m1).kind, 'mantle', 'mantle intent warns about the rising shield');
    eq(previewIntent(m1).text.includes('shield 4'), true, 'mantle intent states the shield');
    // Deep Well: opening draw +1 for the holder, preview-safe.
    const w1 = freshCase();
    applyRelic(w1.player, 'deepWell');
    w1.player.hand = [];
    const wDeck = w1.player.deck.length;
    beginTurn(w1, w1.player);
    eq(w1.player.hand.length, 5, 'deepWell opening draw is 5');
    eq(w1.player.deck.length, wDeck - 5, 'deepWell draw consumed from deck');
    const w2 = freshCase();
    w2.player.hand = [];
    beginTurn(w2, w2.player);
    eq(w2.player.hand.length, 4, 'without deepWell the opening draw stays 4');
    // Thorn Tithe: +1 energy for the holder; her thorn bites −1.
    const tt1 = freshCase();
    applyRelic(tt1.player, 'thornTithe');
    const ttEvents = beginTurn(tt1, tt1.player);
    eq(tt1.player.energy, 4, 'thornTithe grants +1 energy (round 1: 3+1)');
    eq(ttEvents.some((e) => e.type === 'thorn-tithe'), true, 'thorn-tithe event fires');
    const tt2 = freshCase();
    tt2.rival.thorns = 3;
    const ttCard = makeCard('emberSnap');
    tt2.player.hand = [ttCard];
    playCard(tt2, tt2.player, ttCard.uid);
    eq(tt2.player.hp, 27, 'thorn bite 3 without the tithe');
    const tt3 = freshCase();
    tt3.rival.thorns = 3;
    applyRelic(tt3.rival, 'thornTithe');
    const tt3Card = makeCard('emberSnap');
    tt3.player.hand = [tt3Card];
    playCard(tt3, tt3.player, tt3Card.uid);
    eq(tt3.player.hp, 28, 'thorn bite 2 with thornTithe on the defender');
    // Ascension 6 honour from the derived clear level.
    eq(achievementsForCareer({ bestAscensionClear: 6 }).find((a) => a.id === 'ascension-6').unlocked, true, 'A6 honour unlocked at best clear 6');
    eq(achievementsForCareer({ bestAscensionClear: 5 }).find((a) => a.id === 'ascension-6').unlocked, false, 'A6 honour locked at best clear 5');
    // Wiring: mantle event/sound, thorn-tithe event, codex cycle (F),
    // ossa portrait + intent art, ascension-6 button, new relic/mutator.
    const main67 = readFileSync(new URL('../game/app/main.js', import.meta.url), 'utf8');
    eq(main67.includes("event.type === 'mantle'"), true, 'app narrates the mantle rise');
    eq(main67.includes("event.type === 'thorn-tithe'"), true, 'app narrates thorn tithe');
    eq(main67.includes('function cycleCodexFilter'), true, 'app cycles the codex filter');
    const fx67 = readFileSync(new URL('../game/fx/fx.js', import.meta.url), 'utf8');
    eq(fx67.includes("case 'mantle'"), true, 'fx has the mantle sound');
    const in67 = readFileSync(new URL('../game/input/input.js', import.meta.url), 'utf8');
    eq(in67.includes("key === 'f'"), true, 'input binds F to the codex cycle');
    const render67 = readFileSync(new URL('../game/render/render.js', import.meta.url), 'utf8');
    eq(render67.includes("'ossa'"), true, 'render toggles the ossa portrait class');
    eq(render67.includes("mantle: ['anchorstone', 'stone']"), true, 'render intent art for mantle');
    const html67 = readFileSync(new URL('../game/index.html', import.meta.url), 'utf8');
    eq(html67.includes('id="pv-ossa"'), true, 'ossa portrait variant exists');
    eq(html67.includes('data-asc="6"'), true, 'title offers Ascension 6');
    eq(html67.includes('Dreadful'), true, 'ascension 6 is named Dreadful');
    eq(html67.includes('Ossa mantle (+4)'), true, 'help lists the ossa boss (compressed R77)');
    eq(html67.includes('(11 normal + 14 boss)'), true, 'help relic counts include Deep Well + Sunheart + Ferryheart');
    const cards67 = readFileSync(new URL('../game/card/cards.js', import.meta.url), 'utf8');
    eq(cards67.includes('deepWell'), true, 'deepWell relic defined');
    eq(cards67.includes('thornTithe'), true, 'thornTithe mutator defined');
  }
  // round 68: Rootanchor retain verb, Sunheart boss relic, boss-5 honour
  {
    // Retain: armed at play, first 2 hand cards survive beginTurn.
    const r1 = freshCase();
    const raCard = makeCard('rootanchor');
    r1.player.hand = [raCard];
    const raRes = playCard(r1, r1.player, raCard.uid);
    eq(raRes.ok, true, 'rootanchor plays');
    eq(r1.player.retainNext, 2, 'rootanchor arms retainNext 2');
    eq(raRes.events.some((e) => e.type === 'retain-set'), true, 'retain-set event fires');
    const keepA = makeCard('emberSnap');
    const keepB = makeCard('stoneGuard');
    const dropC = makeCard('tideMend');
    const dropD = makeCard('galeStep');
    r1.player.hand = [keepA, keepB, dropC, dropD];
    const rEvents = beginTurn(r1, r1.player);
    eq(r1.player.hand.length, 6, 'retained 2 + fresh draw 4 = 6 cards');
    eq(r1.player.hand[0].uid, keepA.uid, 'first card retained in place');
    eq(r1.player.hand[1].uid, keepB.uid, 'second card retained in place');
    eq(r1.player.retainNext, 0, 'retain consumed at turn start');
    eq(r1.player.discard.some((c) => c.uid === dropC.uid), true, 'non-retained cards discard as usual');
    eq(rEvents.some((e) => e.type === 'retained' && e.amount === 2), true, 'retained event announces the keep');
    // Retain with a short hand keeps what exists.
    const r2 = freshCase();
    r2.player.retainNext = 2;
    const only = makeCard('galeStep');
    r2.player.hand = [only];
    beginTurn(r2, r2.player);
    eq(r2.player.hand.length, 5, 'short hand retains 1 + draws 4');
    eq(r2.player.hand[0].uid, only.uid, 'the single card is the retained one');
    // Rootanchor is draft-only and previews no number.
    eq(previewOf(freshCase(), 'rootanchor'), null, 'rootanchor preview null (timing verb)');
    let sawAnchor = false;
    for (let seed = 1; seed <= 600 && !sawAnchor; seed++) {
      if (draftChoices(createDuel(seed * 11 + 3)).includes('rootanchor')) sawAnchor = true;
    }
    eq(sawAnchor, true, 'rootanchor appears in the player draft pool');
    // Duel-save roundtrips retainNext; old saves default 0.
    const ds68 = createDuel(11);
    ds68.player.retainNext = 2;
    const save68 = serializeDuelSave(ds68, {});
    eq(save68.player.retainNext, 2, 'duel save keeps retainNext');
    eq(duelSaveToState(save68).player.retainNext, 2, 'duel save restores retainNext');
    const old68 = JSON.parse(JSON.stringify(save68));
    delete old68.player.retainNext;
    eq(deserializeDuelSave(old68).player.retainNext, 0, 'pre-R68 save retainNext defaults 0');
    // Sunheart: every charge gain +1 (Soul Spark and chains stack).
    const s1 = freshCase();
    applyRelic(s1.player, 'sunheart');
    const ssCard = makeCard('soulSpark');
    s1.player.hand = [ssCard];
    playCard(s1, s1.player, ssCard.uid);
    eq(s1.player.charge, 2, 'sunheart soulSpark charge 1+1=2');
    const s2 = freshCase();
    const ss2 = makeCard('soulSpark');
    s2.player.hand = [ss2];
    playCard(s2, s2.player, ss2.uid);
    eq(s2.player.charge, 1, 'plain soulSpark charge stays 1');
    const s3 = freshCase();
    applyRelic(s3.player, 'dawnFlask');
    applyRelic(s3.player, 'sunheart');
    const kCard = makeCard('kindling');
    const eCard = makeCard('emberSnap');
    s3.player.hand = [kCard, eCard];
    playCard(s3, s3.player, kCard.uid);
    playCard(s3, s3.player, eCard.uid);
    eq(s3.player.charge, 3, 'dawnFlask chain 2 + sunheart 1 caps at 3');
    // Boss-x5 honour derives from bossWins.
    eq(achievementsForCareer({ bossWins: 5 }).find((a) => a.id === 'boss-5').unlocked, true, 'boss-5 honour at 5 boss wins');
    eq(achievementsForCareer({ bossWins: 4 }).find((a) => a.id === 'boss-5').unlocked, false, 'boss-5 honour locked at 4');
    // Story + hint + wiring.
    eq(retainLine(2).includes('2 cards'), true, 'retainLine announces two cards');
    eq(retainLine(1).includes('1 card retained'), true, 'retainLine singular for one');
    eq(retainLine(0), '', 'retainLine empty at zero');
    const hint68 = freshCase();
    eq(deploymentHint(hint68, hint68.player, makeCard('rootanchor')).includes('retains 2'), true, 'rootanchor deployment hint');
    const main68 = readFileSync(new URL('../game/app/main.js', import.meta.url), 'utf8');
    eq(main68.includes("'rootanchor'"), true, 'app excludes rootanchor from the rival draft');
    eq(main68.includes("event.type === 'retained'"), true, 'app narrates the retain at turn start');
    eq(main68.includes("case 'retain-set'"), true, 'app narrates the retain arming');
    const fx68 = readFileSync(new URL('../game/fx/fx.js', import.meta.url), 'utf8');
    eq(fx68.includes("case 'retain'"), true, 'fx has the retain sound');
    const html68 = readFileSync(new URL('../game/index.html', import.meta.url), 'utf8');
    eq(html68.includes('<b>Rootanchor</b>'), true, 'help lists Rootanchor');
  }
  // round 69: fifth seats (Ember Vault/Drowned Bell/Starpool/Deepforge),
  // Mend Tithe mutator, Ascension 7, briar intent
  {
    for (const kind of ['ember-vault', 'drowned-bell', 'starpool', 'deepforge']) {
      eq(Boolean(LOCATIONS.find((l) => l.kind === kind)), true, 'location seat exists: ' + kind);
    }
    // Ember Vault: chain charge +1 (unbadged, preview-safe).
    const v1 = freshCase();
    v1.location = LOCATIONS.find((l) => l.kind === 'ember-vault');
    const vk = makeCard('kindling');
    const ve = makeCard('emberSnap');
    v1.player.hand = [vk, ve];
    playCard(v1, v1.player, vk.uid);
    playCard(v1, v1.player, ve.uid);
    eq(v1.player.charge, 2, 'ember-vault chain charge 1+1=2');
    const v2 = freshCase();
    const vk2 = makeCard('kindling');
    const ve2 = makeCard('emberSnap');
    v2.player.hand = [vk2, ve2];
    playCard(v2, v2.player, vk2.uid);
    playCard(v2, v2.player, ve2.uid);
    eq(v2.player.charge, 1, 'plain chain charge stays 1');
    // Drowned Bell: opening draw +1 for both sides.
    const db1 = freshCase();
    db1.location = LOCATIONS.find((l) => l.kind === 'drowned-bell');
    db1.player.hand = [];
    beginTurn(db1, db1.player);
    eq(db1.player.hand.length, 5, 'drowned-bell opening draw is 5');
    // Starpool: Grove Bloom draws +1 deeper.
    const sp1 = freshCase();
    sp1.location = LOCATIONS.find((l) => l.kind === 'starpool');
    const gb = makeCard('groveBloom');
    sp1.player.hand = [gb];
    const gbRes = playCard(sp1, sp1.player, gb.uid);
    eq(gbRes.events.some((e) => e.type === 'draw' && e.amount === 3), true, 'starpool groveBloom draws 3');
    eq(sp1.player.hand.length, 3, 'starpool hand grows by the bloom draw');
    // Deepforge: Stone shield +1 mirrored in preview (fresh + tithe floor).
    const df1 = freshCase();
    df1.location = LOCATIONS.find((l) => l.kind === 'deepforge');
    eq(previewOf(df1, 'stoneGuard').amount, 7, 'deepforge preview stoneGuard 6+1=7');
    const dfCard = makeCard('stoneGuard');
    df1.player.hand = [dfCard];
    playCard(df1, df1.player, dfCard.uid);
    eq(df1.player.shield, 7, 'deepforge actual shield 7 == preview');
    const df2 = freshCase();
    df2.location = LOCATIONS.find((l) => l.kind === 'deepforge');
    applyRelic(df2.player, 'ironTithe');
    eq(previewOf(df2, 'stoneGuard').amount, 5, 'deepforge+ironTithe preview 7-2=5');
    const df2Card = makeCard('stoneGuard');
    df2.player.hand = [df2Card];
    playCard(df2, df2.player, df2Card.uid);
    eq(df2.player.shield, 5, 'deepforge+ironTithe actual 5 == preview');
    const df3 = freshCase();
    df3.location = LOCATIONS.find((l) => l.kind === 'deepforge');
    eq(previewOf(df3, 'dawnward').amount, 6, 'dawnward preview NEXT 5+1 at deepforge');
    const df3Card = makeCard('dawnward');
    df3.player.hand = [df3Card];
    playCard(df3, df3.player, df3Card.uid);
    eq(df3.player.pendingNext[0].amount, 6, 'dawnward frozen shield 6 == preview at deepforge');
    // Mend Tithe: heal -1 in wrapper order (after up, before Glass).
    const mt1 = freshCase();
    mt1.player.hp = 10;
    applyRelic(mt1.player, 'mendTithe');
    eq(previewOf(mt1, 'tideMend').amount, 3, 'mendTithe preview tideMend 4-1=3');
    const mtCard = makeCard('tideMend');
    mt1.player.hand = [mtCard];
    const mtRes = playCard(mt1, mt1.player, mtCard.uid);
    eq(mtRes.events.some((e) => e.type === 'heal' && e.amount === 3), true, 'mendTithe actual heal 3 == preview');
    eq(mt1.player.hp, 13, 'mendTithe heal lands 10->13');
    const mt2 = freshCase();
    applyRelic(mt2.player, 'mendTithe');
    eq(previewOf(mt2, 'dawnseed').amount, 4, 'mendTithe preview dawnseed NEXT 5-1=4');
    const mt2Card = makeCard('dawnseed');
    mt2.player.hand = [mt2Card];
    playCard(mt2, mt2.player, mt2Card.uid);
    eq(mt2.player.pendingNext[0].amount, 4, 'mendTithe frozen dawnseed heal == preview');
    const mt3 = freshCase();
    mt3.player.hp = 10;
    applyRelic(mt3.player, 'mendTithe');
    applyRelic(mt3.player, 'glassTable');
    eq(previewOf(mt3, 'tideMend').amount, 1, 'mendTithe+glass preview floor((4-1)/2)=1');
    const mt3Card = makeCard('tideMend');
    mt3.player.hand = [mt3Card];
    const mt3Res = playCard(mt3, mt3.player, mt3Card.uid);
    eq(mt3Res.events.some((e) => e.type === 'heal' && e.amount === 1), true, 'mendTithe+glass actual heal 1 == preview');
    const mt4 = freshCase();
    applyRelic(mt4.player, 'mendTithe');
    const mtEvents = beginTurn(mt4, mt4.player);
    eq(mt4.player.energy, 4, 'mendTithe grants +1 energy (round 1: 3+1)');
    eq(mtEvents.some((e) => e.type === 'mend-tithe'), true, 'mend-tithe event fires');
    // Briar intent: thorn cash-in becomes readable.
    const bi1 = freshCase();
    bi1.rival.thorns = 3;
    bi1.rival.hand = [makeCard('thornbloom')];
    eq(previewIntent(bi1).kind, 'briar', 'briar intent warns vs thorn cash-in');
    eq(previewIntent(bi1).text.includes('Thorns'), true, 'briar intent names the thorns');
    // Ascension 7 honour + run-save acceptance.
    eq(achievementsForCareer({ bestAscensionClear: 7 }).find((a) => a.id === 'ascension-7').unlocked, true, 'A7 honour unlocked at best clear 7');
    eq(achievementsForCareer({ bestAscensionClear: 6 }).find((a) => a.id === 'ascension-7').unlocked, false, 'A7 honour locked at best clear 6');
    const asc7Save = deserializeRunSave(serializeRunSave({ ladderStage: 1, personaIdx: 0, hp: 20, cards: [{ kind: 'emberSnap' }], relics: [], ascension: 7, difficulty: 'adept' }, 7));
    eq(asc7Save !== null && asc7Save.ascension === 7, true, 'run-save accepts Ascension 7');
    // Wiring.
    const main69 = readFileSync(new URL('../game/app/main.js', import.meta.url), 'utf8');
    eq(main69.includes("event.type === 'mend-tithe'"), true, 'app narrates mend tithe');
    const render69 = readFileSync(new URL('../game/render/render.js', import.meta.url), 'utf8');
    eq(render69.includes("briar: ['heartthorn', 'grove']"), true, 'render intent art for briar');
    const html69 = readFileSync(new URL('../game/index.html', import.meta.url), 'utf8');
    eq(html69.includes('data-asc="7"'), true, 'title offers Ascension 7');
    eq(html69.includes('Ominous'), true, 'ascension 7 is named Ominous');
    eq(html69.includes('Mend Tithe (+1◆, heals −1)'), true, 'help lists Mend Tithe');
    const cards69 = readFileSync(new URL('../game/card/cards.js', import.meta.url), 'utf8');
    eq(cards69.includes('mendTithe'), true, 'mendTithe mutator defined');
    eq(cards69.includes("'deepforge'"), true, 'deepforge seat defined');
  }
  // round 70: Rune Anchor stone fusion, DE/EN chrome foundation,
  // daily-30 honour
  {
    eq(findFusionRecipe('runeWard', 'anchorstone'), 'runeAnchor', 'fusion recipe runeWard+anchorstone');
    eq(findFusionRecipe('anchorstone', 'runeWard'), 'runeAnchor', 'runeAnchor recipe order-insensitive');
    eq(CARD_LIBRARY.runeAnchor.element, 'stone', 'runeAnchor is stone');
    eq(CARD_LIBRARY.runeAnchor.components.join(','), 'runeWard,anchorstone', 'runeAnchor components declared');
    eq(isUpgradeableKind('runeAnchor'), false, 'runeAnchor not upgradeable (conditional like runeWard)');
    const raFused = fuseCardsInDeck([makeCard('runeWard'), makeCard('anchorstone'), makeCard('emberSnap')], 'runeAnchor');
    eq(raFused.ok, true, 'runeAnchor fusion cooks');
    eq(raFused.cards.length, 2, 'runeAnchor fusion shrinks deck by one');
    // Shield branch: preview == play (plain and advantage-buffed).
    const ra1 = freshCase();
    eq(previewOf(ra1, 'runeAnchor').label, '+SHIELD', 'runeAnchor bare preview is shield');
    eq(previewOf(ra1, 'runeAnchor').amount, 5, 'runeAnchor preview shield 5');
    const ra1Card = makeCard('runeAnchor');
    ra1.player.hand = [ra1Card];
    playCard(ra1, ra1.player, ra1Card.uid);
    eq(ra1.player.shield, 5, 'runeAnchor actual shield 5 == preview');
    const ra2 = freshCase();
    ra2.rival.lastPlayedElement = 'tide';
    eq(previewOf(ra2, 'runeAnchor').amount, 7, 'runeAnchor preview shield 5+2 advantage');
    const ra2Card = makeCard('runeAnchor');
    ra2.player.hand = [ra2Card];
    playCard(ra2, ra2.player, ra2Card.uid);
    eq(ra2.player.shield, 7, 'runeAnchor actual shield 7 == preview');
    // Ward branch: foe shielded -> primary hit preview == actual.
    const ra3 = freshCase();
    ra3.rival.shield = 4;
    eq(previewOf(ra3, 'runeAnchor').label, 'HITS', 'runeAnchor vs shield preview is hits');
    eq(previewOf(ra3, 'runeAnchor').amount, 3, 'runeAnchor preview hit 3');
    const ra3Card = makeCard('runeAnchor');
    ra3.player.hand = [ra3Card];
    const ra3Res = playCard(ra3, ra3.player, ra3Card.uid);
    eq(ra3Res.events.some((e) => e.type === 'damage' && e.amount === 3), true, 'runeAnchor actual hit 3 == preview');
    eq(ra3.player.shield, 5, 'runeAnchor still shields 5 on the hit branch');
    // i18n foundation: en/de key parity, honest chrome scope.
    const enKeys = Object.keys(LANG_STRINGS.en).sort();
    const deKeys = Object.keys(LANG_STRINGS.de).sort();
    eq(enKeys.length, 50, 'i18n chrome has 50 keys');
    eq(deKeys.join(','), enKeys.join(','), 'i18n en/de key parity');
    eq(Object.values(LANG_STRINGS.en).every((v) => typeof v === 'string' && v.length > 0), true, 'i18n en values non-empty');
    eq(Object.values(LANG_STRINGS.de).every((v) => typeof v === 'string' && v.length > 0), true, 'i18n de values non-empty');
    eq(LANG_STRINGS.en.beginBtn, 'Begin the duel', 'i18n en begin button matches the static HTML');
    eq(LANG_STRINGS.de.beginBtn, 'Duell beginnen', 'i18n de begin button translated');
    // Daily-30 honour derives from the streak.
    const streak30 = {};
    for (let d = 0; d < 30; d++) streak30[new Date(Date.UTC(2026, 0, 1 + d)).toISOString().slice(0, 10)] = true;
    eq(achievementsForCareer({ daily: streak30 }).find((a) => a.id === 'daily-30').unlocked, true, 'daily-30 honour at a 30-day streak');
    const streak14 = {};
    for (let d = 0; d < 14; d++) streak14[new Date(Date.UTC(2026, 0, 1 + d)).toISOString().slice(0, 10)] = true;
    eq(achievementsForCareer({ daily: streak14 }).find((a) => a.id === 'daily-30').unlocked, false, 'daily-30 honour locked at 14 days');
    // Wiring: toggle (button + L), apply path, keyed elements.
    const main70 = readFileSync(new URL('../game/app/main.js', import.meta.url), 'utf8');
    eq(main70.includes('function toggleLanguage'), true, 'app owns the language toggle');
    eq(main70.includes('emberfall-lang'), true, 'app persists the language pref');
    eq(main70.includes('applyLanguage'), true, 'app applies the language via render');
    const render70 = readFileSync(new URL('../game/render/render.js', import.meta.url), 'utf8');
    eq(render70.includes('function applyLanguage'), true, 'render applies data-lang-key strings');
    eq(render70.includes("langBtn: byId('lang-btn')"), true, 'render caches the lang button');
    const in70 = readFileSync(new URL('../game/input/input.js', import.meta.url), 'utf8');
    eq(in70.includes("key === 'l'"), true, 'input binds L to the language toggle');
    eq(in70.includes('lang-btn'), true, 'input binds the lang button');
    const html70 = readFileSync(new URL('../game/index.html', import.meta.url), 'utf8');
    eq(html70.includes('id="lang-btn"'), true, 'title card has the lang button');
    eq(html70.split('data-lang-key').length - 1 >= 49, true, 'at least 49 keyed chrome elements');
    eq(html70.includes('>Begin the duel</button>') || html70.includes('Begin the duel</button>'), true, 'static EN begin text retained for the default path');
  }
  // round 71: Reweave deck-top recycle, Ferryheart boss relic,
  // Opener's Charm, Iron Discard mutator, gauntlet-30 honour
  {
    // Reweave: newest discard (not itself) onto the deck top.
    const rw1 = freshCase();
    const discA = makeCard('emberSnap');
    const discB = makeCard('stoneGuard');
    rw1.player.discard = [discA, discB];
    const rwCard = makeCard('reweave');
    rw1.player.hand = [rwCard];
    const rwDeckBefore = rw1.player.deck.length;
    const rwRes = playCard(rw1, rw1.player, rwCard.uid);
    eq(rwRes.ok, true, 'reweave plays');
    eq(rw1.player.deck.length, rwDeckBefore + 1, 'reweave returns a card to the deck');
    eq(rw1.player.deck[rw1.player.deck.length - 1].uid, discB.uid, 'newest discard sits on the deck top (drawn next)');
    eq(rw1.player.discard.some((c) => c.uid === discB.uid), false, 'rewoven card left the discard pile');
    eq(rw1.player.discard.some((c) => c.uid === rwCard.uid), true, 'reweave itself stays in the discard');
    eq(rwRes.events.some((e) => e.type === 'rewoven' && e.cardName === 'Stone Guard'), true, 'rewoven event names the card');
    // Empty pile (only itself): fallback draw, preview stays null.
    const rw2 = freshCase();
    eq(previewOf(rw2, 'reweave'), null, 'reweave preview null (never guesses)');
    const rw2Card = makeCard('reweave');
    rw2.player.hand = [rw2Card];
    const rw2Res = playCard(rw2, rw2.player, rw2Card.uid);
    eq(rw2Res.ok, true, 'reweave plays with empty discard');
    eq(rw2.player.hand.length, 1, 'reweave fallback draws 1');
    let sawReweave = false;
    for (let seed = 1; seed <= 600 && !sawReweave; seed++) {
      if (draftChoices(createDuel(seed * 13 + 5)).includes('reweave')) sawReweave = true;
    }
    eq(sawReweave, true, 'reweave appears in the player draft pool');
    // Ferryheart: Ferryman position in healSide + wrapper.
    const fh1 = freshCase();
    fh1.player.hp = 10;
    applyRelic(fh1.player, 'ferryheart');
    eq(previewOf(fh1, 'tideMend').amount, 6, 'ferryheart preview tideMend 4+2 at HP 10');
    const fhCard = makeCard('tideMend');
    fh1.player.hand = [fhCard];
    const fhRes = playCard(fh1, fh1.player, fhCard.uid);
    eq(fhRes.events.some((e) => e.type === 'heal' && e.amount === 6), true, 'ferryheart actual heal 6 == preview');
    const fh2 = freshCase();
    fh2.player.hp = 20;
    applyRelic(fh2.player, 'ferryheart');
    eq(previewOf(fh2, 'tideMend').amount, 4, 'ferryheart idle above 15 HP (preview 4)');
    const fh3 = freshCase();
    fh3.player.hp = 10;
    applyRelic(fh3.player, 'ferryheart');
    fh3.location = LOCATIONS.find((l) => l.kind === 'ferryman-rest');
    eq(previewOf(fh3, 'tideMend').amount, 8, 'ferryheart stacks with the Ferryman seat (4+2+2)');
    // Opener's Charm: first card each turn costs 1 less.
    const oc1 = freshCase();
    const sg1 = makeCard('stoneGuard');
    eq(effectiveCost(oc1, oc1.player, sg1), 1, 'plain first stoneGuard costs 1 at ember-spring');
    applyRelic(oc1.player, 'openerCharm');
    eq(effectiveCost(oc1, oc1.player, sg1), 0, 'openerCharm makes the first card free');
    oc1.player.ctx.played = [{ kind: 'galeStep', element: 'tide' }];
    eq(effectiveCost(oc1, oc1.player, sg1), 1, 'openerCharm only discounts the first card');
    const oc2 = freshCase();
    oc2.rivalTrait = 'crowned';
    applyRelic(oc2.player, 'openerCharm');
    eq(effectiveCost(oc2, oc2.player, makeCard('stoneGuard')), 1, 'opener discount then crown tax: 1-1+1=1');
    // Iron Discard: +1 energy, opening draw 3.
    const id1 = freshCase();
    applyRelic(id1.player, 'ironDiscard');
    id1.player.hand = [];
    const idEvents = beginTurn(id1, id1.player);
    eq(id1.player.energy, 4, 'ironDiscard grants +1 energy (round 1: 3+1)');
    eq(idEvents.some((e) => e.type === 'iron-discard'), true, 'iron-discard event fires');
    eq(id1.player.hand.length, 3, 'ironDiscard opening draw is 3');
    const id2 = freshCase();
    applyRelic(id2.player, 'ironDiscard');
    applyRelic(id2.player, 'deepWell');
    id2.player.hand = [];
    beginTurn(id2, id2.player);
    eq(id2.player.hand.length, 4, 'deepWell +1 offsets ironDiscard at draw 4');
    // Gauntlet-30 honour.
    eq(achievementsForCareer({ bestLadder: 30 }).find((a) => a.id === 'gauntlet-30').unlocked, true, 'gauntlet-30 honour at best 30');
    eq(achievementsForCareer({ bestLadder: 29 }).find((a) => a.id === 'gauntlet-30').unlocked, false, 'gauntlet-30 honour locked at best 29');
    // Story + hint + wiring.
    eq(reweaveLine('Stone Guard').includes('Stone Guard'), true, 'reweaveLine names the card');
    eq(reweaveLine(''), '', 'reweaveLine empty without a name');
    const hint71 = freshCase();
    eq(deploymentHint(hint71, hint71.player, makeCard('reweave')).includes('deck top'), true, 'reweave deployment hint');
    const main71 = readFileSync(new URL('../game/app/main.js', import.meta.url), 'utf8');
    eq(main71.includes("'reweave'"), true, 'app excludes reweave from the rival draft');
    eq(main71.includes("case 'rewoven'"), true, 'app narrates the reweave');
    eq(main71.includes("event.type === 'iron-discard'"), true, 'app narrates iron discard');
    const fx71 = readFileSync(new URL('../game/fx/fx.js', import.meta.url), 'utf8');
    eq(fx71.includes("case 'weave'"), true, 'fx has the weave sound');
    const html71 = readFileSync(new URL('../game/index.html', import.meta.url), 'utf8');
    eq(html71.includes('Reweave discard'), true, 'help lists Reweave');
    eq(html71.includes('(11 normal + 14 boss)'), true, 'help relic counts updated (R71)');
  }
  // round 72: exhaust-scaling verbs Gravebloom + Cairn Mend
  {
    const gb0 = freshCase();
    eq(previewOf(gb0, 'gravebloom').amount, 2, 'gravebloom preview exhaust 0 = 2');
    eq(actualDamage(gb0, 'gravebloom'), 2, 'gravebloom actual exhaust 0 == preview');
    const gb1 = freshCase();
    gb1.player.exhaust = [makeCard('phoenixSigil'), makeCard('heartthorn'), makeCard('soulSpark')];
    eq(previewOf(gb1, 'gravebloom').amount, 5, 'gravebloom preview 2 + 3 exhausted');
    const gb1Card = gb1.player.hand[0];
    const gb1Res = playCard(gb1, gb1.player, gb1Card.uid);
    eq(gb1Res.events.some((e) => e.type === 'damage' && e.amount === 5), true, 'gravebloom actual == preview at exhaust 3');
    eq(gb1Res.events.some((e) => e.type === 'exhaust-bloom' && e.amount === 3), true, 'gravebloom emits exhaust-bloom +3');
    eq(gb1.player.exhaust.length, 3, 'gravebloom does not exhaust itself (count frozen)');
    const gb2 = freshCase();
    gb2.player.exhaust = Array.from({ length: 9 }, () => makeCard('soulSpark'));
    eq(previewOf(gb2, 'gravebloom').amount, 8, 'gravebloom bonus capped +6 at exhaust 9');
    const gb3 = freshCase();
    gb3.player.exhaust = [makeCard('phoenixSigil'), makeCard('heartthorn'), makeCard('soulSpark')];
    const gb3Card = makeCard('gravebloom'); gb3Card.up = true;
    gb3.player.hand = [gb3Card];
    eq(previewCardImpact(gb3, gb3.player, gb3Card).amount, 6, 'gravebloom upgrade preview 5+1');
    playCard(gb3, gb3.player, gb3Card.uid);
    eq(gb3.rival.hp, gb3.rival.maxHp - 6, 'gravebloom upgrade actual == preview');
    eq(upgradeSymbolForKind('gravebloom'), '▲', 'gravebloom is strike-upgradeable');
    const gb4 = freshCase();
    gb4.rival.lastPlayedElement = 'stone';
    eq(previewOf(gb4, 'gravebloom').amount, 4, 'gravebloom advantage preview 2+2');
    const cm1 = freshCase();
    cm1.player.hp = 10;
    cm1.player.exhaust = [makeCard('phoenixSigil'), makeCard('heartthorn'), makeCard('soulSpark')];
    const cm1Card = makeCard('cairnMend');
    cm1.player.hand = [cm1Card];
    eq(previewCardImpact(cm1, cm1.player, cm1Card).amount, 5, 'cairnMend preview 2 + 3 exhausted');
    const cm1Res = playCard(cm1, cm1.player, cm1Card.uid);
    eq(cm1.player.hp, 15, 'cairnMend actual heal == preview');
    eq(cm1Res.events.some((e) => e.type === 'exhaust-bloom' && e.amount === 3), true, 'cairnMend emits exhaust-bloom +3');
    eq(cm1.player.exhaust.length, 3, 'cairnMend does not exhaust itself');
    const cm2 = freshCase();
    cm2.player.hp = 10;
    eq(previewOf(cm2, 'cairnMend').amount, 2, 'cairnMend preview exhaust 0 = 2');
    const cmCard2 = makeCard('cairnMend'); cmCard2.up = true;
    cm2.player.hand = [cmCard2];
    eq(previewCardImpact(cm2, cm2.player, cmCard2).amount, 3, 'cairnMend upgrade preview 2+1');
    playCard(cm2, cm2.player, cmCard2.uid);
    eq(cm2.player.hp, 13, 'cairnMend upgrade actual == preview');
    eq(upgradeSymbolForKind('cairnMend'), '✚', 'cairnMend is heal-upgradeable');
    const cm3 = freshCase();
    cm3.player.hp = 10;
    applyRelic(cm3.player, 'tidePearl');
    cm3.player.exhaust = [makeCard('phoenixSigil'), makeCard('heartthorn')];
    eq(previewOf(cm3, 'cairnMend').amount, 6, 'cairnMend stacks Tide Pearl (2+2+2)');
    const rv72 = freshCase();
    rv72.rival.exhaust = [makeCard('phoenixSigil'), makeCard('heartthorn'), makeCard('soulSpark')];
    rv72.rival.energy = 6;
    const rvCard = makeCard('gravebloom');
    rv72.rival.hand = [rvCard];
    eq(previewCardImpact(rv72, rv72.rival, rvCard).amount, 5, 'rival gravebloom preview 5');
    playCard(rv72, rv72.rival, rvCard.uid);
    eq(rv72.player.hp, rv72.player.maxHp - 5, 'rival gravebloom actual == preview');
    let sawGrave = false; let sawCairn = false;
    for (let seed = 1; seed <= 120 && !(sawGrave && sawCairn); seed++) {
      const pool = draftChoices(createDuel(seed * 17 + 3));
      if (pool.includes('gravebloom')) sawGrave = true;
      if (pool.includes('cairnMend')) sawCairn = true;
    }
    eq(sawGrave, true, 'gravebloom appears in the draft pool');
    eq(sawCairn, true, 'cairnMend appears in the draft pool');
    eq(typeof CARD_ART.gravebloom === 'string' && CARD_ART.gravebloom.length > 10, true, 'gravebloom has card art');
    eq(typeof CARD_ART.cairnMend === 'string' && CARD_ART.cairnMend.length > 10, true, 'cairnMend has card art');
    eq(exhaustBloomLine(3).includes('+3'), true, 'exhaustBloomLine names the bonus');
    eq(exhaustBloomLine(0), '', 'exhaustBloomLine empty without a bonus');
    const hint72 = freshCase();
    hint72.player.exhaust = [makeCard('phoenixSigil')];
    eq(deploymentHint(hint72, hint72.player, makeCard('gravebloom')).includes('exhausted'), true, 'gravebloom deployment hint');
    eq(deploymentHint(hint72, hint72.player, makeCard('cairnMend')).includes('exhausted'), true, 'cairnMend deployment hint');
    const rival72 = readFileSync(new URL('../game/rival/rival.js', import.meta.url), 'utf8');
    eq(rival72.includes("case 'gravebloom'") && rival72.includes("case 'cairnMend'"), true, 'rival scores the round-72 scalers');
    const main72 = readFileSync(new URL('../game/app/main.js', import.meta.url), 'utf8');
    eq(main72.includes("case 'exhaust-bloom'"), true, 'app narrates the exhaust bloom');
    eq(main72.includes("'gravebloom'"), false, 'app does NOT exclude gravebloom from the rival draft');
    const fx72 = readFileSync(new URL('../game/fx/fx.js', import.meta.url), 'utf8');
    eq(fx72.includes("case 'bloom'"), true, 'fx has the bloom sound');
    const html72 = readFileSync(new URL('../game/index.html', import.meta.url), 'utf8');
    eq(html72.includes('+1/exh.'), true, 'help lists the exhaust scalers');
    eq(html72.includes('(11 normal + 14 boss)'), true, 'help relic counts unchanged (R72)');
  }
  // round 73: Galebreaker + Soul Cairn fusions, boss honours, end-seed
  {
    eq(findFusionRecipe('wardbreaker', 'galeStep'), 'galebreaker', 'fuse recipe wardbreaker+galeStep');
    eq(findFusionRecipe('galeStep', 'wardbreaker'), 'galebreaker', 'galebreaker recipe order-insensitive');
    eq(findFusionRecipe('soulSpark', 'cairnMend'), 'soulCairn', 'fuse recipe soulSpark+cairnMend');
    eq(findFusionRecipe('wardbreaker', 'soulSpark'), null, 'fusion cross-element rejected (R73)');
    // Galebreaker: strip, hit 3, chain draw.
    const gbk1 = freshCase();
    gbk1.rival.shield = 5;
    eq(previewOf(gbk1, 'galebreaker').amount, 3, 'galebreaker preview strips to hit 3');
    const gbk1Card = gbk1.player.hand[0];
    const gbk1Res = playCard(gbk1, gbk1.player, gbk1Card.uid);
    eq(gbk1.rival.shield, 0, 'galebreaker strips the ward');
    eq(gbk1Res.events.some((e) => e.type === 'damage' && e.amount === 3), true, 'galebreaker actual hit == preview');
    eq(gbk1.player.hand.length, 0, 'galebreaker no chain: no draw');
    const gbk2 = freshCase();
    gbk2.player.ctx.played = [playedOf('galeStep')];
    const gbk2Card = makeCard('galebreaker');
    gbk2.player.hand = [gbk2Card];
    playCard(gbk2, gbk2.player, gbk2Card.uid);
    eq(gbk2.player.hand.length, 1, 'galebreaker chain draws 1');
    const gbk3 = freshCase();
    gbk3.rival.lastPlayedElement = 'flame';
    eq(previewOf(gbk3, 'galebreaker').amount, 5, 'galebreaker advantage preview 3+2');
    eq(upgradeSymbolForKind('galebreaker'), '▲', 'galebreaker is strike-upgradeable');
    // Soul Cairn: shield+Sun badged, exhaust heal secondary, exhausts.
    const sc1 = freshCase();
    sc1.player.hp = 10;
    sc1.player.exhaust = [makeCard('phoenixSigil'), makeCard('heartthorn')];
    eq(previewOf(sc1, 'soulCairn').amount, 3, 'soulCairn shield preview 3');
    eq(previewOf(sc1, 'soulCairn').label, '+SHIELD', 'soulCairn preview label is shield');
    const sc1Card = sc1.player.hand[0];
    playCard(sc1, sc1.player, sc1Card.uid);
    eq(sc1.player.shield, 3, 'soulCairn actual shield == preview');
    eq(sc1.player.charge, 1, 'soulCairn grants Sun charge');
    eq(sc1.player.hp, 14, 'soulCairn heal secondary 2+2 exhausted == 4');
    eq(sc1.player.exhaust.some((c) => c.kind === 'soulCairn'), true, 'soulCairn exhausts itself');
    eq(sc1.player.exhaust.length, 3, 'soulCairn heal used the frozen pre-play count');
    eq(upgradeSymbolForKind('soulCairn'), '', 'soulCairn multi-effect stays un-upgradeable');
    eq(typeof CARD_ART.galebreaker === 'string' && CARD_ART.galebreaker.length > 10, true, 'galebreaker has card art');
    eq(typeof CARD_ART.soulCairn === 'string' && CARD_ART.soulCairn.length > 10, true, 'soulCairn has card art');
    // Boss honours: total and all-bosses sweep from existing fields.
    eq(achievementsForCareer({ bossWins: 8 }).find((a) => a.id === 'boss-8').unlocked, true, 'boss-8 honour at 8 boss wins');
    eq(achievementsForCareer({ bossWins: 7 }).find((a) => a.id === 'boss-8').unlocked, false, 'boss-8 honour locked at 7');
    const sweep8 = { maela: 1, mirren: 1, varro: 1, kettil: 1, ysolt: 1, maren: 1, rhea: 1, ossa: 1 };
    eq(achievementsForCareer({ bossWinsById: sweep8 }).find((a) => a.id === 'boss-sweep').unlocked, false, 'boss-sweep locked at 8 distinct bosses (nine R82)');
    const sweep9fixture = { ...sweep8, sef: 1 };
    eq(achievementsForCareer({ bossWinsById: sweep9fixture }).find((a) => a.id === 'boss-sweep').unlocked, true, 'boss-sweep honour at 9 distinct bosses (R82)');
    const sweep7 = { ...sweep8 }; delete sweep7.ossa;
    eq(achievementsForCareer({ bossWinsById: sweep7 }).find((a) => a.id === 'boss-sweep').unlocked, false, 'boss-sweep honour locked at 7 bosses');
    eq(achievementsForCareer({}).find((a) => a.id === 'boss-sweep').unlocked, false, 'boss-sweep locked on an old save');
    eq(loopBossMarksLine({ maela: 1, mirren: 2 }).includes('2/9'), true, 'loopBossMarksLine counts distinct bosses (nine R77)');
    eq(loopBossMarksLine({}), '', 'loopBossMarksLine empty without marks');
    eq(loopBossMarksLine(null), '', 'loopBossMarksLine empty without a map');
    // Hints + wiring + end-seed row.
    const hint73 = freshCase();
    hint73.rival.shield = 4;
    eq(deploymentHint(hint73, hint73.player, makeCard('galebreaker')).includes('strips 4'), true, 'galebreaker deployment hint');
    eq(deploymentHint(hint73, hint73.player, makeCard('soulCairn')).includes('heals'), true, 'soulCairn deployment hint');
    const render73 = readFileSync(new URL('../game/render/render.js', import.meta.url), 'utf8');
    eq(render73.includes('Challenge seed'), true, 'render end screen carries the challenge seed row');
    eq(render73.includes('challengeSeed > 0'), true, 'seed row only on challenge tables');
    const main73 = readFileSync(new URL('../game/app/main.js', import.meta.url), 'utf8');
    eq(main73.includes('renderEndOverlay(els, state, challengeSeed)'), true, 'app passes the challenge seed to the end screen');
    eq(main73.includes('loopBossMarksLine(career.bossWinsById)'), true, 'app shows gauntlet marks in the career line');
  }
  // round 74: Dim Tithe mutator, DE help body seam, aria-live intent
  {
    // Dim Tithe: hits -1 after Glass, before Weakness (preview=play).
    const dt1 = freshCase();
    applyRelic(dt1.player, 'dimTithe');
    eq(previewOf(dt1, 'emberSnap').amount, 2, 'dimTithe preview emberSnap 3-1=2');
    eq(actualDamage(dt1, 'emberSnap'), 2, 'dimTithe actual == preview');
    const dt2 = freshCase();
    applyRelic(dt2.player, 'dimTithe');
    applyRelic(dt2.player, 'glassTable');
    eq(previewOf(dt2, 'emberSnap').amount, 3, 'dimTithe+glass preview 3+1-1=3');
    eq(actualDamage(dt2, 'emberSnap'), 3, 'dimTithe+glass actual == preview');
    const dt3 = freshCase();
    applyRelic(dt3.player, 'dimTithe');
    dt3.player.weak = 1;
    eq(previewOf(dt3, 'emberSnap').amount, 0, 'dimTithe then weakness floors at 0 (3-1-3)');
    const dt4 = freshCase();
    applyRelic(dt4.player, 'dimTithe');
    eq(previewOf(dt4, 'slowEmber').amount, 5, 'dimTithe NEXT preview slowEmber 6-1=5');
    const dt4Card = makeCard('slowEmber');
    dt4.player.hand = [dt4Card];
    playCard(dt4, dt4.player, dt4Card.uid);
    eq(dt4.player.pendingNext[0].amount, 5, 'dimTithe frozen NEXT amount == preview');
    const dt5 = freshCase();
    applyRelic(dt5.player, 'dimTithe');
    dt5.player.hand = [];
    const dtEvents = beginTurn(dt5, dt5.player);
    eq(dt5.player.energy, 4, 'dimTithe grants +1 energy at turn start');
    eq(dtEvents.some((e) => e.type === 'dim-tithe'), true, 'dim-tithe event fires');
    eq(previewOf(freshCase(), 'emberSnap').amount, 3, 'emberSnap unaffected without dimTithe');
    // Help body seam: parity + HTML line count + render wiring.
    eq(HELP_STRINGS.en.length, HELP_STRINGS.de.length, 'help en/de parity');
    eq(HELP_STRINGS.en.every((s) => typeof s === 'string' && s.length > 0), true, 'help en lines non-empty');
    eq(HELP_STRINGS.de.every((s) => typeof s === 'string' && s.length > 0), true, 'help de lines non-empty');
    const html74 = readFileSync(new URL('../game/index.html', import.meta.url), 'utf8');
    const ul74 = html74.slice(html74.indexOf('<div id="element-spirits"'), html74.indexOf('</ul>', html74.indexOf('<div id="element-spirits"')));
    const liCount74 = ul74.split('<li>').length - 1;
    eq(liCount74, 45, 'help panel has 45 lines');
    eq(HELP_STRINGS.en.length, liCount74, 'help arrays match the HTML line count');
    eq(HELP_STRINGS.en[0].includes('The Rite'), true, 'help en[0] mirrors the static fallback');
    eq(HELP_STRINGS.de[0].includes('Der Ritus'), true, 'help de[0] is German');
    eq(HELP_STRINGS.de.some((s) => s.includes('Dim Tithe')), true, 'help de lists Dim Tithe');
    eq(html74.includes('id="intent-live"'), true, 'aria-live intent region exists');
    eq(html74.includes('aria-live="polite"'), true, 'intent region is polite live');
    eq(html74.includes('Dim Tithe (+1◆, hits −1)'), true, 'help lists Dim Tithe');
    const render74 = readFileSync(new URL('../game/render/render.js', import.meta.url), 'utf8');
    eq(render74.includes('#help-panel ul li'), true, 'render swaps help lines by index');
    eq(render74.includes("intentLive: byId('intent-live')"), true, 'render caches the live region');
    eq(render74.includes('function intentAnnouncementText'), true, 'render builds the announcement text');
    eq(render74.includes('previewIntent(state)'), true, 'announcement reads the same intent source');
    const input74 = readFileSync(new URL('../game/input/input.js', import.meta.url), 'utf8');
    eq(input74.includes("key === 'v'"), true, 'input binds V to the intent announcement');
    eq(input74.includes('onAnnounceIntent'), true, 'input forwards the announce handler');
    const main74 = readFileSync(new URL('../game/app/main.js', import.meta.url), 'utf8');
    eq(main74.includes('HELP_STRINGS'), true, 'app passes HELP_STRINGS to applyLanguage');
    eq(main74.includes("event.type === 'dim-tithe'"), true, 'app narrates Dim Tithe');
    eq(main74.includes('onAnnounceIntent'), true, 'app handles the V announcement');
    eq(intentAnnouncementText(freshCase()).includes('intends:'), true, 'announcement names the intent');
    eq(intentAnnouncementText(null), '', 'announcement empty without state');
  }
  // round 75: Dredge verb, Chainheart boss relic, DE relic/location
  // texts, middle-click detail, seeded-5 honour
  {
    // Dredge: oldest discard (not itself) back to hand.
    const dg1 = freshCase();
    const dgA = makeCard('emberSnap');
    const dgB = makeCard('stoneGuard');
    dg1.player.discard = [dgA, dgB];
    const dgCard = makeCard('dredge');
    dg1.player.hand = [dgCard];
    const dgRes = playCard(dg1, dg1.player, dgCard.uid);
    eq(dgRes.ok, true, 'dredge plays');
    eq(dg1.player.hand.some((c) => c.uid === dgA.uid), true, 'dredge returns the OLDEST discard to hand');
    eq(dg1.player.hand.some((c) => c.uid === dgB.uid), false, 'dredge does not return the newest discard');
    eq(dg1.player.discard.some((c) => c.uid === dgCard.uid), true, 'dredge itself stays in the discard');
    eq(dgRes.events.some((e) => e.type === 'dredged' && e.cardName === 'Ember Snap'), true, 'dredged event names the card');
    const dg2 = freshCase();
    eq(previewOf(dg2, 'dredge'), null, 'dredge preview null (never guesses)');
    const dg2Card = makeCard('dredge');
    dg2.player.hand = [dg2Card];
    playCard(dg2, dg2.player, dg2Card.uid);
    eq(dg2.player.hand.length, 1, 'dredge fallback draws 1 with empty discard');
    let sawDredge = false;
    for (let seed = 1; seed <= 600 && !sawDredge; seed++) {
      if (draftChoices(createDuel(seed * 19 + 7)).includes('dredge')) sawDredge = true;
    }
    eq(sawDredge, true, 'dredge appears in the player draft pool');
    eq(typeof CARD_ART.dredge === 'string' && CARD_ART.dredge.length > 10, true, 'dredge has card art');
    eq(dredgeLine('Ember Snap').includes('Ember Snap'), true, 'dredgeLine names the card');
    eq(dredgeLine(''), '', 'dredgeLine empty without a name');
    const hint75 = freshCase();
    eq(deploymentHint(hint75, hint75.player, makeCard('dredge')).includes('oldest discard'), true, 'dredge deployment hint');
    const main75 = readFileSync(new URL('../game/app/main.js', import.meta.url), 'utf8');
    eq(main75.includes("'dredge'"), true, 'app excludes dredge from the rival draft');
    eq(main75.includes("case 'dredged'"), true, 'app narrates the dredge');
    const fx75 = readFileSync(new URL('../game/fx/fx.js', import.meta.url), 'utf8');
    eq(fx75.includes("case 'dredge'"), true, 'fx has the dredge sound');
    // Chainheart: chain plays shield +1, unbadged (preview unchanged).
    const ch1 = freshCase();
    applyRelic(ch1.player, 'chainheart');
    eq(previewOf(ch1, 'emberSnap').amount, 3, 'chainheart does not change the hit preview');
    const chSnap = makeCard('emberSnap');
    const chWaltz = makeCard('cinderWaltz');
    ch1.player.hand = [chSnap, chWaltz];
    playCard(ch1, ch1.player, chSnap.uid);
    eq(ch1.player.shield, 0, 'first flame: no chain shield yet');
    playCard(ch1, ch1.player, chWaltz.uid);
    eq(ch1.player.shield, 1, 'chain play grants chainheart shield +1');
    const ch2 = freshCase();
    const chSnap2 = makeCard('emberSnap');
    const chWaltz2 = makeCard('cinderWaltz');
    ch2.player.hand = [chSnap2, chWaltz2];
    playCard(ch2, ch2.player, chSnap2.uid);
    playCard(ch2, ch2.player, chWaltz2.uid);
    eq(ch2.player.shield, 0, 'no chainheart: no chain shield');
    eq(BOSS_RELIC_IDS.includes('chainheart'), true, 'chainheart is a boss relic');
    eq(BOSS_RELIC_IDS.length, 14, 'fourteen boss relics (Runheart R85)');
    // DE relic/location texts: full key parity, fallbacks exact.
    eq(Object.keys(RELIC_TEXT_DE).length, Object.keys(RELIC_LIBRARY).length, 'DE relic texts cover the whole library');
    eq(Object.values(RELIC_TEXT_DE).every((s) => typeof s === 'string' && s.length > 0), true, 'DE relic texts non-empty');
    eq(relicTextFor(RELIC_LIBRARY.emberCharm, 'de').includes('härter'), true, 'relicTextFor de emberCharm');
    eq(relicTextFor(RELIC_LIBRARY.emberCharm, 'en'), RELIC_LIBRARY.emberCharm.text, 'relicTextFor en falls back to library');
    eq(relicTextFor(null, 'de'), '', 'relicTextFor null safe');
    eq(Object.keys(LOCATION_TEXT_DE).length, LOCATIONS.length, 'DE location texts cover every seat');
    eq(locationTextFor(LOCATIONS[0], 'de').length > 0 && locationTextFor(LOCATIONS[0], 'de') !== LOCATIONS[0].text, true, 'locationTextFor de differs from EN');
    eq(locationTextFor(LOCATIONS[0], 'en'), LOCATIONS[0].text, 'locationTextFor en falls back');
    eq(locationTextFor(null, 'de'), '', 'locationTextFor null safe');
    const render75 = readFileSync(new URL('../game/render/render.js', import.meta.url), 'utf8');
    eq(render75.includes('relicTextFor(def, ui.lang)'), true, 'render draft screens use DE relic texts');
    eq(render75.includes('locationTextFor(state.location, ui.lang)'), true, 'render banner uses DE location texts');
    eq(render75.includes("join(',') + '|' + (ui.lang || 'en')"), true, 'render relic cache key carries the language');
    eq(main75.includes('relicTextFor(def, ui.lang)'), true, 'app relic codex uses DE texts');
    eq(main75.includes('buildRelicCodex();'), true, 'app rebuilds the relic codex on language toggle');
    // Middle-click detail (input).
    const input75 = readFileSync(new URL('../game/input/input.js', import.meta.url), 'utf8');
    eq(input75.includes("'auxclick'"), true, 'input binds middle-click on hand cards');
    eq(input75.includes('event.button !== 1'), true, 'middle-click is button 1 only');
    eq(input75.includes('onDetailUid'), true, 'input forwards the detail handler');
    eq(main75.includes('openHandDetail(uid)'), true, 'app opens detail on middle-click');
    // Seeded-5 honour.
    eq(achievementsForCareer({ seededWins: 5 }).find((a) => a.id === 'seeded-5').unlocked, true, 'seeded-5 honour at 5 seeded wins');
    eq(achievementsForCareer({ seededWins: 4 }).find((a) => a.id === 'seeded-5').unlocked, false, 'seeded-5 honour locked at 4');
    const html75 = readFileSync(new URL('../game/index.html', import.meta.url), 'utf8');
    eq(html75.includes('Dredge:</b> oldest'), true, 'help lists Dredge');
    eq(html75.includes('(11 normal + 14 boss)'), true, 'help boss relic count updated (R75)');
  }
  // round 76: Rampart shield scaler, badge symbols, large-text mode
  {
    // Rampart: 2 +1 per 2 shield (max +6), frozen pre-play shield.
    const rp0 = freshCase();
    eq(previewOf(rp0, 'rampart').amount, 2, 'rampart preview shield 0 = 2');
    eq(actualDamage(rp0, 'rampart'), 2, 'rampart actual shield 0 == preview');
    const rp1 = freshCase();
    rp1.player.shield = 5;
    eq(previewOf(rp1, 'rampart').amount, 4, 'rampart preview shield 5 = 2+2');
    const rp1Card = rp1.player.hand[0];
    const rp1Res = playCard(rp1, rp1.player, rp1Card.uid);
    eq(rp1Res.events.some((e) => e.type === 'damage' && e.amount === 4), true, 'rampart actual == preview at shield 5');
    eq(rp1Res.events.some((e) => e.type === 'shield-bloom' && e.amount === 2), true, 'rampart emits shield-bloom +2');
    const rp2 = freshCase();
    rp2.player.shield = 20;
    eq(previewOf(rp2, 'rampart').amount, 8, 'rampart bonus capped +6 at shield 20');
    const rp3 = freshCase();
    rp3.player.shield = 5;
    const rp3Card = makeCard('rampart'); rp3Card.up = true;
    rp3.player.hand = [rp3Card];
    eq(previewCardImpact(rp3, rp3.player, rp3Card).amount, 5, 'rampart upgrade preview 4+1');
    playCard(rp3, rp3.player, rp3Card.uid);
    eq(rp3.rival.hp, rp3.rival.maxHp - 5, 'rampart upgrade actual == preview');
    eq(upgradeSymbolForKind('rampart'), '▲', 'rampart is strike-upgradeable');
    // Ward Lens shield lands AFTER the freeze: preview (pre-play
    // shield 4) stays exact although advantage grants +1 shield.
    const rp4 = freshCase();
    rp4.player.shield = 4;
    rp4.rival.lastPlayedElement = 'tide';
    applyRelic(rp4.player, 'wardLens');
    eq(previewOf(rp4, 'rampart').amount, 6, 'rampart preview 2+2shield+2adv (wardLens excluded)');
    const rp4Card = rp4.player.hand[0];
    const rp4Res = playCard(rp4, rp4.player, rp4Card.uid);
    eq(rp4Res.events.some((e) => e.type === 'damage' && e.amount === 6), true, 'rampart actual == preview despite Ward Lens shield');
    // Rival side plays it too, preview exact.
    const rp5 = freshCase();
    rp5.rival.shield = 6;
    rp5.rival.energy = 6;
    const rp5Card = makeCard('rampart');
    rp5.rival.hand = [rp5Card];
    eq(previewCardImpact(rp5, rp5.rival, rp5Card).amount, 5, 'rival rampart preview 2+3');
    playCard(rp5, rp5.rival, rp5Card.uid);
    eq(rp5.player.hp, rp5.player.maxHp - 5, 'rival rampart actual == preview');
    let sawRampart = false;
    for (let seed = 1; seed <= 120 && !sawRampart; seed++) {
      if (draftChoices(createDuel(seed * 23 + 11)).includes('rampart')) sawRampart = true;
    }
    eq(sawRampart, true, 'rampart appears in the draft pool');
    eq(typeof CARD_ART.rampart === 'string' && CARD_ART.rampart.length > 10, true, 'rampart has card art');
    eq(shieldBloomLine(3).includes('+3'), true, 'shieldBloomLine names the bonus');
    eq(shieldBloomLine(0), '', 'shieldBloomLine empty without a bonus');
    const hint76 = freshCase();
    hint76.player.shield = 7;
    eq(deploymentHint(hint76, hint76.player, makeCard('rampart')).includes('from your shield'), true, 'rampart deployment hint');
    const main76 = readFileSync(new URL('../game/app/main.js', import.meta.url), 'utf8');
    eq(main76.includes("case 'shield-bloom'"), true, 'app narrates the shield bloom');
    eq(main76.includes(", 'rampart']"), false, 'app does NOT exclude rampart from the rival draft');
    eq(main76.includes("'emberfall-text'"), true, 'app persists the large-text preference');
    eq(main76.includes('onToggleText'), true, 'app handles the B large-text toggle');
    const fx76 = readFileSync(new URL('../game/fx/fx.js', import.meta.url), 'utf8');
    eq(fx76.includes("case 'rampart'"), true, 'fx has the rampart sound');
    // Badge symbols + large-text wiring.
    eq(badgeSymbol('HITS'), '⚔', 'badge symbol for HITS');
    eq(badgeSymbol('HEALS'), '✚', 'badge symbol for HEALS');
    eq(badgeSymbol('NOPE'), '', 'badge symbol falls back bare');
    eq(cardHtml(makeCard('emberSnap'), { impact: { label: 'HITS', amount: 3 }, effectiveCost: 1 }).includes('⚔ HITS 3'), true, 'card badge carries its symbol');
    const render76 = readFileSync(new URL('../game/render/render.js', import.meta.url), 'utf8');
    eq(render76.includes("classList.toggle('large-text'"), true, 'render applies the large-text class');
    eq(render76.includes('function badgeSymbol'), true, 'render owns the badge symbols');
    const input76 = readFileSync(new URL('../game/input/input.js', import.meta.url), 'utf8');
    eq(input76.includes("key === 'b'"), true, 'input binds B to large text');
    eq(input76.includes('onToggleText'), true, 'input forwards the text handler');
    const styles76 = readFileSync(new URL('../game/styles.css', import.meta.url), 'utf8');
    eq(styles76.includes('.large-text .card-text'), true, 'styles carry the large-text overrides');
    eq(styles76.includes('font-size: 14.5px'), true, 'card text roomier by default');
    eq(styles76.includes('button:focus-visible, [tabindex]:focus-visible'), true, 'global keyboard focus ring');
    // Wins-50 honour.
    eq(achievementsForCareer({ wins: 50 }).find((a) => a.id === 'wins-50').unlocked, true, 'wins-50 honour at 50 wins');
    eq(achievementsForCareer({ wins: 49 }).find((a) => a.id === 'wins-50').unlocked, false, 'wins-50 honour locked at 49');
    const html76 = readFileSync(new URL('../game/index.html', import.meta.url), 'utf8');
    eq(html76.includes('Rampart: +1/2 shield'), true, 'help lists Rampart');
    eq(html76.includes('<b>B</b> text'), true, 'help lists the B text key');
  }
  // round 77: Sef drainward boss, Undertow verb, level titles, wheel
  {
    const sef = LOOP_BOSSES.find((b) => b.id === 'sef');
    eq(sef !== undefined && sef.trait === 'drainward' && sef.hp === 36, true, 'sef is the ninth loop boss');
    eq(loopBossForStage(79, 8).id, 'sef', 'loop 9 boss is Sef (stage 79)');
    eq(loopBossForStage(71, 8).id, 'ossa', 'loop 8 boss stays Ossa with nine bosses');
    eq(bossChapterForStage(79, 8).bossId, 'sef', 'sef chapter opens at stage 79');
    // Drainward: up to 3 player shield feeds the rival at her start.
    const dw1 = createDuel(3, { rivalName: 'Sef', personaId: 'sef', trait: 'drainward', rivalHp: 36 });
    dw1.player.shield = 5;
    dw1.rival.shield = 0;
    const dwEvents = beginTurn(dw1, dw1.rival);
    eq(dw1.player.shield, 2, 'drainward drains 3 of 5 player shield');
    eq(dw1.rival.shield, 3, 'drainward feeds the rival guard');
    eq(dwEvents.some((e) => e.type === 'drainward' && e.amount === 3), true, 'drainward event fires with the amount');
    const dw2 = createDuel(3, { rivalName: 'Sef', personaId: 'sef', trait: 'drainward', rivalHp: 36 });
    dw2.player.shield = 0;
    const dw2Events = beginTurn(dw2, dw2.rival);
    eq(dw2Events.some((e) => e.type === 'drainward'), false, 'drainward idle without player shield');
    const dwIntent = previewIntent(dw1);
    dw1.player.shield = 2;
    eq(previewIntent(dw1).kind, 'drainward', 'intent warns about the drain');
    eq(previewIntent(dw1).text.includes('drains'), true, 'drainward intent text');
    eq(previewIntent(dw1).text.length <= 44, true, 'drainward intent text short');
    // Undertow: deck top sinks, next card draws.
    const ut1 = freshCase();
    const utA = makeCard('emberSnap');
    const utB = makeCard('stoneGuard');
    const utC = makeCard('tideMend');
    ut1.player.deck = [utA, utB, utC];
    const utCard = makeCard('undertow');
    ut1.player.hand = [utCard];
    const utRes = playCard(ut1, ut1.player, utCard.uid);
    eq(utRes.ok, true, 'undertow plays');
    eq(ut1.player.hand.some((c) => c.uid === utB.uid), true, 'undertow draws the card under the top');
    eq(ut1.player.deck[0].uid, utC.uid, 'the sunk top card rests at the deck bottom');
    eq(utRes.events.some((e) => e.type === 'undertow'), true, 'undertow event fires');
    const ut2 = freshCase();
    eq(previewOf(ut2, 'undertow'), null, 'undertow preview null (never guesses)');
    const ut3 = freshCase();
    ut3.player.deck = [];
    const utD = makeCard('emberSnap');
    ut3.player.discard = [utD];
    const ut3Card = makeCard('undertow');
    ut3.player.hand = [ut3Card];
    playCard(ut3, ut3.player, ut3Card.uid);
    eq(ut3.player.hand.some((c) => c.uid === utD.uid), true, 'undertow on empty deck draws via reshuffle');
    let sawUndertow = false;
    for (let seed = 1; seed <= 400 && !sawUndertow; seed++) {
      if (draftChoices(createDuel(seed * 29 + 13)).includes('undertow')) sawUndertow = true;
    }
    eq(sawUndertow, true, 'undertow appears in the player draft pool');
    eq(typeof CARD_ART.undertow === 'string' && CARD_ART.undertow.length > 10, true, 'undertow has card art');
    eq(undertowLine().includes('Undertow'), true, 'undertowLine narrates the sink');
    const hint77 = freshCase();
    eq(deploymentHint(hint77, hint77.player, makeCard('undertow')).includes('sinks'), true, 'undertow deployment hint');
    const main77 = readFileSync(new URL('../game/app/main.js', import.meta.url), 'utf8');
    eq(main77.includes("'undertow']"), true, 'app excludes undertow from the rival draft');
    eq(main77.includes("case 'undertow'"), true, 'app narrates the undertow');
    eq(main77.includes("event.type === 'drainward'"), true, 'app narrates the drainward');
    eq(main77.includes('cycleHoverCard(dir)'), true, 'app cycles hover on wheel');
    const fx77 = readFileSync(new URL('../game/fx/fx.js', import.meta.url), 'utf8');
    eq(fx77.includes("case 'drainward'") && fx77.includes("case 'undertow'"), true, 'fx has drainward and undertow sounds');
    const render77 = readFileSync(new URL('../game/render/render.js', import.meta.url), 'utf8');
    eq(render77.includes("drainward: ['syphon', 'stone']"), true, 'render intent glyph for drainward');
    const input77 = readFileSync(new URL('../game/input/input.js', import.meta.url), 'utf8');
    eq(input77.includes("'wheel'"), true, 'input binds the mouse wheel on the hand');
    eq(input77.includes('onWheelDir'), true, 'input forwards the wheel direction');
    // Level titles + honour.
    eq(levelTitle(14), 'Emberheart Keeper', 'level 14 title unchanged');
    eq(levelTitle(15), 'Ember Saint', 'level 15 title');
    eq(levelTitle(20), 'Emberheart Saint', 'level 20 title');
    eq(levelTitle(99), 'Emberheart Saint', 'level 99 title caps at saint');
    eq(achievementsForCareer({ wins: 95 }).find((a) => a.id === 'level-20').unlocked, true, 'level-20 honour at 95 wins');
    eq(achievementsForCareer({ wins: 90 }).find((a) => a.id === 'level-20').unlocked, false, 'level-20 honour locked at level 19');
    const html77 = readFileSync(new URL('../game/index.html', import.meta.url), 'utf8');
    eq(html77.includes('Sef drainward'), true, 'help lists Sef');
  }
  // round 78: Prismward, Fenna deep-frost phase, Wardheart relic
  {
    // Prismward: 2 +2 per distinct element before it (max +6).
    const pw0 = freshCase();
    pw0.player.energy = 6;
    eq(previewOf(pw0, 'prismward').amount, 2, 'prismward preview distinct 0 = 2');
    const pw1 = freshCase();
    pw1.player.energy = 6;
    pw1.player.ctx.played = [playedOf('emberSnap'), playedOf('galeStep')];
    eq(previewOf(pw1, 'prismward').amount, 6, 'prismward preview 2 elements = 2+4');
    const pw1Card = pw1.player.hand[0];
    const pw1Res = playCard(pw1, pw1.player, pw1Card.uid);
    eq(pw1.player.shield, 6, 'prismward actual shield == preview 6');
    eq(pw1Res.events.some((e) => e.type === 'prism-bloom' && e.amount === 4), true, 'prismward emits prism-bloom +4');
    const pw2 = freshCase();
    pw2.player.energy = 6;
    pw2.player.ctx.played = [playedOf('emberSnap'), playedOf('galeStep'), playedOf('groveBloom'), playedOf('stoneGuard')];
    eq(previewOf(pw2, 'prismward').amount, 8, 'prismward bonus capped +6 at 4 elements');
    const pw3 = freshCase();
    pw3.player.energy = 6;
    applyRelic(pw3.player, 'ironTithe');
    pw3.player.ctx.played = [playedOf('emberSnap'), playedOf('galeStep')];
    eq(previewOf(pw3, 'prismward').amount, 4, 'prismward + ironTithe preview 6-2=4');
    playCard(pw3, pw3.player, pw3.player.hand[0].uid);
    eq(pw3.player.shield, 4, 'prismward + ironTithe actual == preview');
    eq(upgradeSymbolForKind('prismward'), '◆', 'prismward is shield-upgradeable');
    const pw4 = freshCase();
    pw4.player.energy = 6;
    const pw4Card = makeCard('prismward'); pw4Card.up = true;
    pw4.player.hand = [pw4Card];
    eq(previewCardImpact(pw4, pw4.player, pw4Card).amount, 3, 'prismward upgrade preview 2+1');
    playCard(pw4, pw4.player, pw4Card.uid);
    eq(pw4.player.shield, 3, 'prismward upgrade actual == preview');
    let sawPrismward = false;
    for (let seed = 1; seed <= 120 && !sawPrismward; seed++) {
      if (draftChoices(createDuel(seed * 31 + 17)).includes('prismward')) sawPrismward = true;
    }
    eq(sawPrismward, true, 'prismward appears in the draft pool');
    eq(typeof CARD_ART.prismward === 'string' && CARD_ART.prismward.length > 10, true, 'prismward has card art');
    eq(prismBloomLine(4).includes('+4'), true, 'prismBloomLine names the bonus');
    eq(prismBloomLine(0), '', 'prismBloomLine empty without a bonus');
    const hint78 = freshCase();
    hint78.player.ctx.played = [playedOf('emberSnap')];
    eq(deploymentHint(hint78, hint78.player, makeCard('prismward')).includes('elements played'), true, 'prismward deployment hint');
    const main78 = readFileSync(new URL('../game/app/main.js', import.meta.url), 'utf8');
    eq(main78.includes("case 'prism-bloom'"), true, 'app narrates the prism bloom');
    eq(main78.includes("state.player.relics.includes('wardheart')"), true, 'app grants wardheart starting shield');
    const fx78 = readFileSync(new URL('../game/fx/fx.js', import.meta.url), 'utf8');
    eq(fx78.includes("case 'prism'"), true, 'fx has the prism sound');
    // Fenna phase: opener tax only below half HP, only as opener.
    const fen1 = createDuel(5, { rivalName: 'Fenna', personaId: 'fenna', trait: 'frostbite', rivalHp: 28 });
    fen1.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    fen1.player.energy = 6;
    fen1.player.ctx.played = [];
    const fenGuard = makeCard('stoneGuard');
    eq(effectiveCost(fen1, fen1.player, fenGuard), 1, 'fenna full HP: no opener tax');
    fen1.rival.hp = 14;
    eq(effectiveCost(fen1, fen1.player, fenGuard), 2, 'fenna deep frost taxes the opener +1');
    fen1.player.ctx.played = [playedOf('galeStep')];
    eq(effectiveCost(fen1, fen1.player, fenGuard), 1, 'fenna tax hits only the opener');
    fen1.player.ctx.played = [];
    fen1.player.energy = 1;
    eq(canPlayCard(fen1, fen1.player, fenGuard), false, 'deep frost gates the opener at 1 energy');
    const fenIntent = previewIntent(fen1);
    eq(fenIntent.kind, 'frostbite', 'fenna phase intent kind stays frostbite');
    eq(fenIntent.text.includes('deep'), true, 'fenna phase intent warns deep');
    eq(fenIntent.text.length <= 44, true, 'fenna phase intent text short');
    fen1.rival.hp = 20;
    eq(previewIntent(fen1).text.includes('deep'), false, 'fenna intent normal above half HP');
    // Wardheart: ninth boss relic.
    eq(BOSS_RELIC_IDS.includes('wardheart'), true, 'wardheart is a boss relic');
    eq(BOSS_RELIC_IDS.length, 14, 'fourteen boss relics (Runheart R85)');
    eq(relicTextFor(RELIC_LIBRARY.wardheart, 'de').includes('+2 Schild'), true, 'wardheart DE text present');
    // Duels-100 honour.
    eq(achievementsForCareer({ duels: 100 }).find((a) => a.id === 'duels-100').unlocked, true, 'duels-100 honour at 100 duels');
    eq(achievementsForCareer({ duels: 99 }).find((a) => a.id === 'duels-100').unlocked, false, 'duels-100 honour locked at 99');
    // Input + design wiring.
    const input78 = readFileSync(new URL('../game/input/input.js', import.meta.url), 'utf8');
    eq(input78.includes('event.ctrlKey'), true, 'input binds Ctrl+Z undo');
    const styles78 = readFileSync(new URL('../game/styles.css', import.meta.url), 'utf8');
    eq(styles78.includes('transparent 0 9px'), true, 'HP bars carry tick stripes');
    const html78 = readFileSync(new URL('../game/index.html', import.meta.url), 'utf8');
    eq(html78.includes('(11 normal + 14 boss)'), true, 'help boss relic count updated (R78)');
  }
  // round 79: Attune verb, Bramble phase, Canopy Deep, Briar Tithe
  {
    // Attune: next non-Attune card costs 1 less, consumed on play.
    const at1 = freshCase();
    at1.player.energy = 3;
    const atCard = makeCard('attune');
    const atGuard = makeCard('stoneGuard');
    at1.player.hand = [atCard, atGuard];
    eq(effectiveCost(at1, at1.player, atGuard), 1, 'plain stoneGuard costs 1');
    const atRes = playCard(at1, at1.player, atCard.uid);
    eq(atRes.ok, true, 'attune plays for 0');
    eq(atRes.events.some((e) => e.type === 'attuned'), true, 'attuned event fires');
    eq(effectiveCost(at1, at1.player, atGuard), 0, 'attuned stoneGuard costs 0');
    playCard(at1, at1.player, atGuard.uid);
    eq(at1.player.ctx.attuned, false, 'attunement consumed by the next card');
    // Kindle-free plays do not waste the attunement.
    const at2 = freshCase();
    at2.player.energy = 6;
    at2.player.ctx.attuned = true;
    at2.player.ctx.kindled = true;
    const atSnap = makeCard('emberSnap');
    at2.player.hand = [atSnap];
    playCard(at2, at2.player, atSnap.uid);
    eq(at2.player.ctx.attuned, true, 'kindled flame play keeps the attunement');
    eq(effectiveCost(at2, at2.player, makeCard('stoneGuard')), 0, 'attunement still discounts afterwards');
    // Crown-free first card keeps it too.
    const at3 = freshCase();
    at3.player.energy = 6;
    applyRelic(at3.player, 'crownOfEmbers');
    at3.player.ctx.attuned = true;
    const at3Card = makeCard('stoneGuard');
    at3.player.hand = [at3Card];
    playCard(at3, at3.player, at3Card.uid);
    eq(at3.player.ctx.attuned, true, 'crown-free play keeps the attunement');
    // Preview amounts never move (costs only).
    const at4 = freshCase();
    at4.player.ctx.attuned = true;
    eq(previewOf(at4, 'emberSnap').amount, 3, 'attune does not change hit previews');
    eq(previewOf(at4, 'attune'), null, 'attune preview null (timing verb)');
    let sawAttune = false;
    for (let seed = 1; seed <= 120 && !sawAttune; seed++) {
      if (draftChoices(createDuel(seed * 37 + 19)).includes('attune')) sawAttune = true;
    }
    eq(sawAttune, true, 'attune appears in the draft pool');
    eq(typeof CARD_ART.attune === 'string' && CARD_ART.attune.length > 10, true, 'attune has card art');
    eq(attuneLine().includes('Attunement'), true, 'attuneLine narrates');
    const hint79 = freshCase();
    eq(deploymentHint(hint79, hint79.player, makeCard('attune')).includes('costs 1 less'), true, 'attune deployment hint');
    const main79 = readFileSync(new URL('../game/app/main.js', import.meta.url), 'utf8');
    eq(main79.includes("case 'attuned'"), true, 'app narrates the attunement');
    eq(main79.includes('onAnnounceStatus'), true, 'app handles the A status announcement');
    const fx79 = readFileSync(new URL('../game/fx/fx.js', import.meta.url), 'utf8');
    eq(fx79.includes("case 'attune'"), true, 'fx has the attune sound');
    // Bramble phase: thorns 2 below half HP.
    const br1 = createDuel(5, { rivalName: 'Bramble', personaId: 'bramble', trait: 'thorns', rivalHp: 36 });
    beginTurn(br1, br1.rival);
    eq(br1.rival.thorns, 1, 'bramble full HP: thorns 1 at turn start');
    br1.rival.hp = 18;
    beginTurn(br1, br1.rival);
    eq(br1.rival.thorns, 2, 'bramble phase: thorns 2 below half HP');
    eq(previewIntent(br1).kind, 'briar', 'bramble phase intent kind briar');
    eq(previewIntent(br1).text.includes('thickens'), true, 'bramble phase intent warns');
    br1.rival.hp = 30;
    eq(previewIntent(br1).text.includes('thickens'), false, 'bramble intent calm above half HP');
    // Canopy Deep: opening draw +1 at the grove seat.
    const cd1 = freshCase();
    cd1.location = LOCATIONS.find((l) => l.kind === 'canopy-deep');
    cd1.player.hand = [];
    beginTurn(cd1, cd1.player);
    eq(cd1.player.hand.length, 5, 'canopy deep opening draw is 5');
    const cd2 = freshCase();
    cd2.player.hand = [];
    beginTurn(cd2, cd2.player);
    eq(cd2.player.hand.length, 4, 'ember spring opening draw stays 4');
    eq(locationTextFor(LOCATIONS.find((l) => l.kind === 'canopy-deep'), 'de').includes('Start-Ziehen'), true, 'canopy deep DE text');
    // Briar Tithe: thorn growth -1 at every site, preview mirrored.
    const bt1 = freshCase();
    applyRelic(bt1.player, 'briarTithe');
    eq(previewOf(bt1, 'briarPatch').label, 'THORNS', 'briarPatch preview label with tithe');
    eq(previewOf(bt1, 'briarPatch').amount, 1, 'briarPatch preview thorns 2-1 with tithe');
    const bt1Card = bt1.player.hand[0];
    bt1.player.energy = 6;
    playCard(bt1, bt1.player, bt1Card.uid);
    eq(bt1.player.thorns, 1, 'briarPatch actual thorns grow 1 with tithe');
    const bt2 = freshCase();
    applyRelic(bt2.player, 'briarTithe');
    bt2.player.energy = 6;
    eq(previewOf(bt2, 'slowThorns').amount, 1, 'slowThorns NEXT preview 2-1 with tithe');
    const bt2Card = makeCard('slowThorns');
    bt2.player.hand = [bt2Card];
    playCard(bt2, bt2.player, bt2Card.uid);
    eq(bt2.player.pendingNext[0].amount, 1, 'slowThorns frozen amount == preview with tithe');
    const bt3 = freshCase();
    applyRelic(bt3.player, 'briarTithe');
    bt3.location = LOCATIONS.find((l) => l.kind === 'ember-orchard');
    bt3.player.hp = 10;
    bt3.player.energy = 6;
    const bt3Card = makeCard('emberMoss');
    bt3.player.hand = [bt3Card];
    playCard(bt3, bt3.player, bt3Card.uid);
    eq(bt3.player.thorns, 0, 'ember orchard growth cancelled by briar tithe');
    eq(bt3.player.hp, 15, 'orchard heal itself unchanged by briar tithe');
    const bt4 = freshCase();
    applyRelic(bt4.player, 'briarTithe');
    bt4.player.hand = [];
    const btEvents = beginTurn(bt4, bt4.player);
    eq(bt4.player.energy, 4, 'briar tithe grants +1 energy');
    eq(btEvents.some((e) => e.type === 'briar-tithe'), true, 'briar-tithe event fires');
    eq(MUTATOR_IDS.includes('briarTithe') && MUTATOR_IDS.length === 12, true, 'briar tithe tenth mutator (twelfth Burn Tithe R87)');
    eq(relicTextFor(RELIC_LIBRARY.briarTithe, 'de').includes('Dornenwachstum'), true, 'briar tithe DE text');
    eq(main79.includes("event.type === 'briar-tithe'"), true, 'app narrates briar tithe');
    // Status announcement + wins-100 honour + help.
    eq(statusAnnouncementText(freshCase()).includes('energy.'), true, 'status announcement reads the table');
    eq(statusAnnouncementText(null), '', 'status announcement empty without state');
    eq(achievementsForCareer({ wins: 100 }).find((a) => a.id === 'wins-100').unlocked, true, 'wins-100 honour at 100 wins');
    eq(achievementsForCareer({ wins: 99 }).find((a) => a.id === 'wins-100').unlocked, false, 'wins-100 honour locked at 99');
    const input79 = readFileSync(new URL('../game/input/input.js', import.meta.url), 'utf8');
    eq(input79.includes("key === 'a'"), true, 'input binds A to the status announcement');
    const html79 = readFileSync(new URL('../game/index.html', import.meta.url), 'utf8');
    eq(html79.includes('Briar Tithe (+1◆, thorns −1)'), true, 'help lists Briar Tithe');
    eq(html79.includes('<b>A</b> status'), true, 'help lists the A status key');
  }
  // round 80: Vesper phase, Feastbloom, Emberheart relic, Ebbwell
  {
    // Vesper phase: witch-fire +2 below half HP (both paths).
    const vs1 = createDuel(5, { rivalName: 'Vesper', personaId: 'vesper', trait: 'emberwitch', rivalHp: 30 });
    vs1.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    vs1.rival.energy = 6;
    const vsSnap = makeCard('emberSnap');
    vs1.rival.hand = [vsSnap];
    eq(previewCardImpact(vs1, vs1.rival, vsSnap).amount, 4, 'vesper full HP preview flame 3+1');
    eq(previewIntent(vs1).text.includes('Flame hits +1!'), true, 'vesper intent calm phase');
    vs1.rival.hp = 15;
    eq(previewCardImpact(vs1, vs1.rival, vsSnap).amount, 5, 'vesper phase preview flame 3+2');
    eq(previewIntent(vs1).text.includes('blazes'), true, 'vesper phase intent warns');
    eq(previewIntent(vs1).text.length <= 44, true, 'vesper phase intent text short');
    playCard(vs1, vs1.rival, vsSnap.uid);
    eq(vs1.player.hp, vs1.player.maxHp - 5, 'vesper phase actual == preview');
    // Feastbloom: heal 2 +1 per foe Burn (max +4), Pearl inside.
    const fb1 = freshCase();
    fb1.player.hp = 10;
    fb1.rival.burn = 3;
    eq(previewOf(fb1, 'feastbloom').amount, 5, 'feastbloom preview 2+3 foe burn');
    playCard(fb1, fb1.player, fb1.player.hand[0].uid);
    eq(fb1.player.hp, 15, 'feastbloom actual heal == preview');
    const fb2 = freshCase();
    fb2.player.hp = 10;
    fb2.rival.burn = 9;
    eq(previewOf(fb2, 'feastbloom').amount, 6, 'feastbloom bonus capped +4');
    const fb3 = freshCase();
    fb3.player.hp = 10;
    fb3.rival.burn = 3;
    fb3.rival.lastPlayedElement = 'stone';
    eq(previewOf(fb3, 'feastbloom').amount, 7, 'feastbloom advantage preview 5+2');
    const fb4 = freshCase();
    fb4.player.hp = 10;
    fb4.rival.burn = 3;
    applyRelic(fb4.player, 'tidePearl');
    fb4.location = LOCATIONS.find((l) => l.kind === 'grove-hollow');
    eq(previewOf(fb4, 'feastbloom').amount, 9, 'feastbloom preview stacks pearl+hollow 5+2+2');
    const fb4Res = playCard(fb4, fb4.player, fb4.player.hand[0].uid);
    eq(fb4.player.hp, 19, 'feastbloom actual == preview with pearl+hollow');
    eq(fb4Res.events.some((e) => e.type === 'feast-bloom' && e.amount === 3), true, 'feastbloom emits feast-bloom +3');
    eq(upgradeSymbolForKind('feastbloom'), '✚', 'feastbloom is heal-upgradeable');
    let sawFeast = false;
    for (let seed = 1; seed <= 300 && !sawFeast; seed++) {
      if (draftChoices(createDuel(seed * 41 + 23)).includes('feastbloom')) sawFeast = true;
    }
    eq(sawFeast, true, 'feastbloom appears in the draft pool');
    eq(typeof CARD_ART.feastbloom === 'string' && CARD_ART.feastbloom.length > 10, true, 'feastbloom has card art');
    eq(feastBloomLine(3).includes('+3'), true, 'feastBloomLine names the bonus');
    eq(feastBloomLine(0), '', 'feastBloomLine empty without a bonus');
    const hint80 = freshCase();
    hint80.rival.burn = 2;
    eq(deploymentHint(hint80, hint80.player, makeCard('feastbloom')).includes('foe Burning'), true, 'feastbloom deployment hint');
    const main80 = readFileSync(new URL('../game/app/main.js', import.meta.url), 'utf8');
    eq(main80.includes("case 'feast-bloom'"), true, 'app narrates the feast bloom');
    const fx80 = readFileSync(new URL('../game/fx/fx.js', import.meta.url), 'utf8');
    eq(fx80.includes("case 'feast'"), true, 'fx has the feast sound');
    // Emberheart: kindlePower stacks with Ember Charm (one site).
    const eh1 = freshCase();
    eh1.player.ctx.played = [playedOf('kindling')];
    eh1.player.ctx.kindled = true;
    applyRelic(eh1.player, 'emberheart');
    eq(previewOf(eh1, 'emberSnap').amount, 9, 'emberheart kindle preview 3+2chain+4');
    const eh1Res = playCard(eh1, eh1.player, eh1.player.hand[0].uid);
    eq(eh1Res.events.some((e) => e.type === 'damage' && e.amount === 9), true, 'emberheart actual == preview');
    const eh2 = freshCase();
    eh2.player.ctx.played = [playedOf('kindling')];
    eh2.player.ctx.kindled = true;
    applyRelic(eh2.player, 'emberheart');
    applyRelic(eh2.player, 'emberCharm');
    eq(previewOf(eh2, 'emberSnap').amount, 10, 'emberheart+charm stack in preview 3+2+5');
    eq(BOSS_RELIC_IDS.includes('emberheart'), true, 'emberheart is a boss relic');
    eq(BOSS_RELIC_IDS.length, 14, 'boss relic pool has fourteen (Runheart R85)');
    eq(relicTextFor(RELIC_LIBRARY.emberheart, 'de').includes('noch +1'), true, 'emberheart DE text');
    // Ebbwell: Dawnbriar draws +1 (NEXT heal badge unchanged).
    const eb1 = freshCase();
    eb1.location = LOCATIONS.find((l) => l.kind === 'ebbwell');
    eb1.player.deck = [makeCard('emberSnap'), makeCard('stoneGuard'), makeCard('tideMend')];
    const ebCard = makeCard('dawnbriar');
    eb1.player.hand = [ebCard];
    eq(previewCardImpact(eb1, eb1.player, ebCard).amount, 5, 'ebbwell leaves the NEXT heal badge at 5');
    playCard(eb1, eb1.player, ebCard.uid);
    eq(eb1.player.hand.length, 2, 'ebbwell dawnbriar draws 2');
    eq(eb1.player.pendingNext[0].amount, 5, 'ebbwell frozen heal unchanged');
    eq(locationTextFor(LOCATIONS.find((l) => l.kind === 'ebbwell'), 'de').includes('Dawnbriar zieht'), true, 'ebbwell DE text');
    // Ladder-2 honour + wiring.
    eq(achievementsForCareer({ ladderClears: 2 }).find((a) => a.id === 'ladder-2').unlocked, true, 'ladder-2 honour at 2 clears');
    eq(achievementsForCareer({ ladderClears: 1 }).find((a) => a.id === 'ladder-2').unlocked, false, 'ladder-2 honour locked at 1');
    const input80 = readFileSync(new URL('../game/input/input.js', import.meta.url), 'utf8');
    eq(input80.includes("key === 'Backspace'"), true, 'input binds Backspace undo');
    const styles80 = readFileSync(new URL('../game/styles.css', import.meta.url), 'utf8');
    eq(styles80.includes('.intent-incoming'), true, 'incoming intent has its own colour');
    eq(styles80.includes('.intent-drainward'), true, 'drainward intent has its own colour');
    const html80 = readFileSync(new URL('../game/index.html', import.meta.url), 'utf8');
    eq(html80.includes('(11 normal + 14 boss)'), true, 'help boss relic count updated (R80)');
  }
  // round 81: Bulwark Bloom, Odile phase, Ember Deep, Flamheart
  {
    // Bulwark Bloom: shield 2 +1/Thorn (max +4), preview == actual.
    const bw1 = freshCase();
    bw1.player.thorns = 3;
    eq(previewOf(bw1, 'bulwarkBloom').amount, 5, 'bulwarkBloom preview 2+3 thorns');
    const bw1Res = playCard(bw1, bw1.player, bw1.player.hand[0].uid);
    eq(bw1.player.shield, 5, 'bulwarkBloom actual shield == preview');
    eq(bw1Res.events.some((e) => e.type === 'thorn-bloom' && e.amount === 3), true, 'bulwarkBloom emits thorn-bloom +3');
    const bw2 = freshCase();
    bw2.player.thorns = 9;
    eq(previewOf(bw2, 'bulwarkBloom').amount, 6, 'bulwarkBloom thorn bonus capped +4');
    const bw3 = freshCase();
    bw3.rival.lastPlayedElement = 'stone';
    eq(previewOf(bw3, 'bulwarkBloom').amount, 4, 'bulwarkBloom advantage preview 2+2');
    const bw4 = freshCase();
    applyRelic(bw4.player, 'stoneHeart');
    eq(previewOf(bw4, 'bulwarkBloom').amount, 4, 'bulwarkBloom stoneHeart preview 2+2');
    playCard(bw4, bw4.player, bw4.player.hand[0].uid);
    eq(bw4.player.shield, 4, 'bulwarkBloom actual == preview with stoneHeart');
    const bw5 = freshCase();
    applyRelic(bw5.player, 'ironTithe');
    eq(previewOf(bw5, 'bulwarkBloom').amount, 0, 'bulwarkBloom iron tithe preview 2-2');
    playCard(bw5, bw5.player, bw5.player.hand[0].uid);
    eq(bw5.player.shield, 0, 'bulwarkBloom actual == preview with iron tithe');
    eq(upgradeSymbolForKind('bulwarkBloom'), '◆', 'bulwarkBloom is shield-upgradeable');
    let sawWall = false;
    for (let seed = 1; seed <= 300 && !sawWall; seed++) {
      if (draftChoices(createDuel(seed * 53 + 7)).includes('bulwarkBloom')) sawWall = true;
    }
    eq(sawWall, true, 'bulwarkBloom appears in the draft pool');
    eq(typeof CARD_ART.bulwarkBloom === 'string' && CARD_ART.bulwarkBloom.length > 10, true, 'bulwarkBloom has card art');
    eq(thornWallLine(3).includes('+3'), true, 'thornWallLine names the bonus');
    eq(thornWallLine(0), '', 'thornWallLine empty without a bonus');
    const hint81 = freshCase();
    hint81.player.thorns = 2;
    eq(deploymentHint(hint81, hint81.player, makeCard('bulwarkBloom')).includes('from 2 Thorns'), true, 'bulwarkBloom deployment hint');
    const main81 = readFileSync(new URL('../game/app/main.js', import.meta.url), 'utf8');
    eq(main81.includes("case 'thorn-bloom'"), true, 'app narrates the thorn bloom');
    const fx81 = readFileSync(new URL('../game/fx/fx.js', import.meta.url), 'utf8');
    eq(fx81.includes("case 'bulwark'"), true, 'fx has the bulwark sound');
    // Odile phase: ward re-forms +3 below half HP (was +2).
    const od1 = createDuel(5, { rivalName: 'Odile', personaId: 'odile', trait: 'warded', rivalHp: 24 });
    beginTurn(od1, od1.rival);
    eq(od1.rival.shield, 2, 'odile full HP: ward +2 at turn start');
    od1.rival.hp = 12;
    beginTurn(od1, od1.rival);
    eq(od1.rival.shield, 3, 'odile phase: ward +3 below half HP');
    eq(previewIntent(od1).kind, 'warded', 'odile phase intent kind warded');
    eq(previewIntent(od1).text.includes('wards deep'), true, 'odile phase intent warns');
    eq(previewIntent(od1).text.length <= 44, true, 'odile phase intent text short');
    od1.rival.hp = 20;
    eq(previewIntent(od1).text.includes('wards deep'), false, 'odile intent calm above half HP');
    // Ember Deep: opening draw +1 at the flame seat.
    const ed1 = freshCase();
    ed1.location = LOCATIONS.find((l) => l.kind === 'ember-deep');
    ed1.player.hand = [];
    beginTurn(ed1, ed1.player);
    eq(ed1.player.hand.length, 5, 'ember deep opening draw is 5');
    const ed2 = freshCase();
    ed2.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    ed2.player.hand = [];
    beginTurn(ed2, ed2.player);
    eq(ed2.player.hand.length, 4, 'ember spring opening draw stays 4');
    eq(locationTextFor(LOCATIONS.find((l) => l.kind === 'ember-deep'), 'de').includes('Start-Ziehen'), true, 'ember deep DE text');
    // Flamheart: Flame hits +1 (immediate, NEXT freeze, stacks).
    const fh1 = freshCase();
    applyRelic(fh1.player, 'flamheart');
    eq(previewOf(fh1, 'emberSnap').amount, 4, 'flamheart emberSnap preview 3+1');
    const fh1Res = playCard(fh1, fh1.player, fh1.player.hand[0].uid);
    eq(fh1Res.events.some((e) => e.type === 'damage' && e.amount === 4), true, 'flamheart actual == preview');
    const fh2 = freshCase();
    applyRelic(fh2.player, 'flamheart');
    eq(previewOf(fh2, 'burstbloom').amount, 5, 'flamheart does not buff grove hits');
    const fh3 = freshCase();
    applyRelic(fh3.player, 'flamheart');
    fh3.location = LOCATIONS.find((l) => l.kind === 'cinder-stage');
    eq(previewOf(fh3, 'emberSnap').amount, 5, 'flamheart+cinder stage preview 3+1+1');
    const fh4 = freshCase();
    applyRelic(fh4.player, 'flamheart');
    eq(previewOf(fh4, 'slowEmber').label, 'NEXT', 'slowEmber still NEXT with flamheart');
    eq(previewOf(fh4, 'slowEmber').amount, 7, 'flamheart slowEmber NEXT preview 6+1');
    fh4.player.energy = 6;
    playCard(fh4, fh4.player, fh4.player.hand[0].uid);
    eq(fh4.player.pendingNext[0].amount, 7, 'flamheart slowEmber frozen == preview');
    eq(BOSS_RELIC_IDS.includes('flamheart'), true, 'flamheart is a boss relic');
    eq(BOSS_RELIC_IDS.length, 14, 'boss relic pool has fourteen (Runheart R85)');
    eq(relicTextFor(RELIC_LIBRARY.flamheart, 'de').includes('Flammen-Treffer'), true, 'flamheart DE text');
    // Ladder-3 honour + design glyphs wiring.
    eq(achievementsForCareer({ ladderClears: 3 }).find((a) => a.id === 'ladder-3').unlocked, true, 'ladder-3 honour at 3 clears');
    eq(achievementsForCareer({ ladderClears: 2 }).find((a) => a.id === 'ladder-3').unlocked, false, 'ladder-3 honour locked at 2');
    const render81 = readFileSync(new URL('../game/render/render.js', import.meta.url), 'utf8');
    eq(render81.includes('PENDING_ART'), true, 'render pending glyph map exists');
    eq(render81.includes('pendingChipIcon'), true, 'render pending chips carry glyphs');
    eq(render81.includes("warded: ['tideMend', 'tide']"), true, 'render warded intent art');
    eq(render81.includes('location-icon'), true, 'render location banner glyph');
    const styles81 = readFileSync(new URL('../game/styles.css', import.meta.url), 'utf8');
    eq(styles81.includes('.intent-warded'), true, 'warded intent has its own colour');
    eq(styles81.includes('.location-icon'), true, 'location banner icon styled');
    const html81 = readFileSync(new URL('../game/index.html', import.meta.url), 'utf8');
    eq(html81.includes('Bulwark Bloom: thorns→shield'), true, 'help lists Bulwark Bloom');
    eq(html81.includes('Odile wards +3 late'), true, 'help lists the Odile phase');
    eq(html81.includes('(11 normal + 14 boss)'), true, 'help boss relic count updated (R81)');
  }
  // round 82: Ashen Ward, Sable phase, Dawndeep, Tideheart, boss-9
  {
    // Ashen Ward: shield 2 +1/discard (max +6), preview == actual.
    const aw1 = freshCase();
    aw1.player.discard = [makeCard('emberSnap'), makeCard('stoneGuard'), makeCard('tideMend')];
    eq(previewOf(aw1, 'ashenWard').amount, 5, 'ashenWard preview 2+3 discards');
    const aw1Res = playCard(aw1, aw1.player, aw1.player.hand[0].uid);
    eq(aw1.player.shield, 5, 'ashenWard actual shield == preview');
    eq(aw1Res.events.some((e) => e.type === 'ashen-ward' && e.amount === 3), true, 'ashenWard emits ashen-ward +3');
    const aw2 = freshCase();
    aw2.player.discard = Array.from({ length: 9 }, () => makeCard('emberSnap'));
    eq(previewOf(aw2, 'ashenWard').amount, 8, 'ashenWard discard bonus capped +6');
    const aw3 = freshCase();
    aw3.rival.lastPlayedElement = 'tide';
    eq(previewOf(aw3, 'ashenWard').amount, 4, 'ashenWard advantage preview 2+2');
    const aw4 = freshCase();
    applyRelic(aw4.player, 'stoneHeart');
    eq(previewOf(aw4, 'ashenWard').amount, 4, 'ashenWard stoneHeart preview 2+2');
    playCard(aw4, aw4.player, aw4.player.hand[0].uid);
    eq(aw4.player.shield, 4, 'ashenWard actual == preview with stoneHeart');
    eq(upgradeSymbolForKind('ashenWard'), '◆', 'ashenWard is shield-upgradeable');
    let sawWard = false;
    for (let seed = 1; seed <= 300 && !sawWard; seed++) {
      if (draftChoices(createDuel(seed * 59 + 11)).includes('ashenWard')) sawWard = true;
    }
    eq(sawWard, true, 'ashenWard appears in the draft pool');
    eq(typeof CARD_ART.ashenWard === 'string' && CARD_ART.ashenWard.length > 10, true, 'ashenWard has card art');
    eq(ashenWardLine(4).includes('+4'), true, 'ashenWardLine names the bonus');
    eq(ashenWardLine(0), '', 'ashenWardLine empty without a bonus');
    const hint82 = freshCase();
    hint82.player.discard = [makeCard('emberSnap'), makeCard('tideMend')];
    eq(deploymentHint(hint82, hint82.player, makeCard('ashenWard')).includes('from 2 discards'), true, 'ashenWard deployment hint');
    const main82 = readFileSync(new URL('../game/app/main.js', import.meta.url), 'utf8');
    eq(main82.includes("case 'ashen-ward'"), true, 'app narrates the ashen ward');
    const fx82 = readFileSync(new URL('../game/fx/fx.js', import.meta.url), 'utf8');
    eq(fx82.includes("case 'ashenward'"), true, 'fx has the ashenward sound');
    // Sable phase: smolder lays +2 Burning below half HP.
    const sb1 = createDuel(5, { rivalName: 'Sable', personaId: 'sable', trait: 'smolder', rivalHp: 30 });
    sb1.player.burn = 0;
    const sbEv1 = beginTurn(sb1, sb1.rival);
    eq(sb1.player.burn, 1, 'sable full HP: smolder +1 burning');
    eq(sbEv1.some((e) => e.type === 'smolder' && e.amount === 1), true, 'sable smolder event +1');
    sb1.rival.hp = 15;
    sb1.player.burn = 0;
    const sbEv2 = beginTurn(sb1, sb1.rival);
    eq(sb1.player.burn, 2, 'sable phase: smolder +2 burning below half HP');
    eq(sbEv2.some((e) => e.type === 'smolder' && e.amount === 2), true, 'sable phase smolder event +2');
    eq(previewIntent(sb1).kind, 'smolder', 'sable phase intent kind smolder');
    eq(previewIntent(sb1).text.includes('smolders deep'), true, 'sable phase intent warns');
    eq(previewIntent(sb1).text.length <= 44, true, 'sable phase intent text short');
    sb1.rival.hp = 30;
    eq(previewIntent(sb1).text.includes('smolders deep'), false, 'sable intent calm above half HP');
    // Dawndeep: Dawnward's frozen shield +1 at the stone seat.
    const dd1 = freshCase();
    dd1.location = LOCATIONS.find((l) => l.kind === 'dawndeep');
    eq(previewOf(dd1, 'dawnward').label, 'NEXT', 'dawnward still NEXT at dawndeep');
    eq(previewOf(dd1, 'dawnward').amount, 6, 'dawndeep dawnward NEXT preview 5+1');
    dd1.player.energy = 6;
    playCard(dd1, dd1.player, dd1.player.hand[0].uid);
    eq(dd1.player.pendingNext[0].kind, 'shield', 'dawndeep gift is shield');
    eq(dd1.player.pendingNext[0].amount, 6, 'dawndeep frozen shield == preview');
    const dd2 = freshCase();
    dd2.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    eq(previewOf(dd2, 'dawnward').amount, 5, 'dawnward NEXT stays 5 off-seat');
    eq(locationTextFor(LOCATIONS.find((l) => l.kind === 'dawndeep'), 'de').includes('Dawnward-Schild'), true, 'dawndeep DE text');
    // Tideheart: Tide healing +1 (grove heals untouched).
    const th1 = freshCase();
    th1.player.hp = 10;
    applyRelic(th1.player, 'tideheart');
    eq(previewOf(th1, 'tideMend').amount, 5, 'tideheart tideMend preview 4+1');
    playCard(th1, th1.player, th1.player.hand[0].uid);
    eq(th1.player.hp, 15, 'tideheart actual heal == preview');
    const th2 = freshCase();
    th2.player.hp = 10;
    applyRelic(th2.player, 'tideheart');
    applyRelic(th2.player, 'tidePearl');
    eq(previewOf(th2, 'tideMend').amount, 7, 'tideheart+pearl preview 4+2+1');
    playCard(th2, th2.player, th2.player.hand[0].uid);
    eq(th2.player.hp, 17, 'tideheart+pearl actual == preview');
    const th3 = freshCase();
    applyRelic(th3.player, 'tideheart');
    eq(previewOf(th3, 'emberMoss').amount, 5, 'tideheart does not buff grove heals');
    eq(BOSS_RELIC_IDS.includes('tideheart'), true, 'tideheart is a boss relic');
    eq(BOSS_RELIC_IDS.length, 14, 'boss relic pool has fourteen (Runheart R85)');
    eq(relicTextFor(RELIC_LIBRARY.tideheart, 'de').includes('Tide-Heilung'), true, 'tideheart DE text');
    // Boss-9 honour + sweep fix (nine distinct bosses since R77).
    eq(achievementsForCareer({ bossWins: 9 }).find((a) => a.id === 'boss-9').unlocked, true, 'boss-9 honour at 9 boss wins');
    eq(achievementsForCareer({ bossWins: 8 }).find((a) => a.id === 'boss-9').unlocked, false, 'boss-9 honour locked at 8');
    const sweep9 = { maela: 1, mirren: 1, varro: 1, kettil: 1, ysolt: 1, maren: 1, rhea: 1, ossa: 1, sef: 1 };
    eq(achievementsForCareer({ bossWinsById: sweep9 }).find((a) => a.id === 'boss-sweep').unlocked, true, 'boss-sweep at 9 distinct bosses (R82 fix)');
    const sweep8b = { ...sweep9 }; delete sweep8b.sef;
    eq(achievementsForCareer({ bossWinsById: sweep8b }).find((a) => a.id === 'boss-sweep').unlocked, false, 'boss-sweep locked at 8 distinct bosses (R82 fix)');
    // Design/help wiring.
    const render82 = readFileSync(new URL('../game/render/render.js', import.meta.url), 'utf8');
    eq(render82.includes("smolder: ['slowBurn', 'flame']"), true, 'render smolder intent art');
    const styles82 = readFileSync(new URL('../game/styles.css', import.meta.url), 'utf8');
    eq(styles82.includes('.intent-smolder'), true, 'smolder intent has its own colour');
    const html82 = readFileSync(new URL('../game/index.html', import.meta.url), 'utf8');
    eq(html82.includes('Ashen Ward: +1/discard shield'), true, 'help lists Ashen Ward');
    eq(html82.includes('Sable smolders +2 late'), true, 'help lists the Sable phase');
    eq(html82.includes('(11 normal + 14 boss)'), true, 'help boss relic count updated (R82)');
  }
  // round 83: Sunward, Kael surge phase, Kettil double bell, Slow Tithe
  {
    // Sunward: shield 2 +2/Sun charge, frozen pre-chain charge.
    const sw1 = freshCase();
    sw1.player.charge = 2;
    eq(previewOf(sw1, 'sunward').amount, 6, 'sunward preview 2+2x2 charge');
    const sw1Res = playCard(sw1, sw1.player, sw1.player.hand[0].uid);
    eq(sw1.player.shield, 6, 'sunward actual shield == preview');
    eq(sw1Res.events.some((e) => e.type === 'sun-ward' && e.amount === 4), true, 'sunward emits sun-ward +4');
    const sw2 = freshCase();
    sw2.player.charge = 1;
    sw2.player.ctx.played = [playedOf('stoneGuard')];
    sw2.player.energy = 6;
    eq(previewOf(sw2, 'sunward').amount, 4, 'sunward chain preview uses pre-play charge 1');
    playCard(sw2, sw2.player, sw2.player.hand[0].uid);
    eq(sw2.player.shield, 4, 'sunward actual == preview despite chain grant');
    eq(sw2.player.charge, 2, 'sunward chain still grants Sun after the freeze');
    const sw3 = freshCase();
    sw3.rival.lastPlayedElement = 'tide';
    eq(previewOf(sw3, 'sunward').amount, 4, 'sunward advantage preview 2+2');
    const sw4 = freshCase();
    applyRelic(sw4.player, 'stoneHeart');
    eq(previewOf(sw4, 'sunward').amount, 4, 'sunward stoneHeart preview 2+2');
    playCard(sw4, sw4.player, sw4.player.hand[0].uid);
    eq(sw4.player.shield, 4, 'sunward actual == preview with stoneHeart');
    eq(upgradeSymbolForKind('sunward'), '◆', 'sunward is shield-upgradeable');
    let sawSun = false;
    for (let seed = 1; seed <= 300 && !sawSun; seed++) {
      if (draftChoices(createDuel(seed * 61 + 3)).includes('sunward')) sawSun = true;
    }
    eq(sawSun, true, 'sunward appears in the draft pool');
    eq(typeof CARD_ART.sunward === 'string' && CARD_ART.sunward.length > 10, true, 'sunward has card art');
    eq(sunWardLine(4).includes('+4'), true, 'sunWardLine names the bonus');
    eq(sunWardLine(0), '', 'sunWardLine empty without a bonus');
    const hint83 = freshCase();
    hint83.player.charge = 2;
    eq(deploymentHint(hint83, hint83.player, makeCard('sunward')).includes('Sun charge (2/3)'), true, 'sunward deployment hint');
    const main83 = readFileSync(new URL('../game/app/main.js', import.meta.url), 'utf8');
    eq(main83.includes("case 'sun-ward'"), true, 'app narrates the sun ward');
    eq(main83.includes("event.type === 'slow-tithe'"), true, 'app narrates slow tithe');
    const fx83 = readFileSync(new URL('../game/fx/fx.js', import.meta.url), 'utf8');
    eq(fx83.includes("case 'sunward'"), true, 'fx has the sunward sound');
    // Kael phase: surge +2 energy below half HP.
    const kg1 = createDuel(5, { rivalName: 'Kael', personaId: 'kael', trait: 'surge', rivalHp: 26 });
    const kgEv1 = beginTurn(kg1, kg1.rival);
    eq(kg1.rival.energy, 4, 'kael full HP: surge +1 energy');
    eq(kgEv1.some((e) => e.type === 'surge' && e.amount === 1), true, 'kael surge event +1');
    kg1.rival.hp = 13;
    const kgEv2 = beginTurn(kg1, kg1.rival);
    eq(kg1.rival.energy, 5, 'kael phase: surge +2 energy below half HP');
    eq(kgEv2.some((e) => e.type === 'surge' && e.amount === 2), true, 'kael phase surge event +2');
    eq(previewIntent(kg1).kind, 'surge', 'kael phase intent kind surge');
    eq(previewIntent(kg1).text.includes('surges deep'), true, 'kael phase intent warns');
    eq(previewIntent(kg1).text.length <= 44, true, 'kael phase intent text short');
    kg1.rival.hp = 26;
    eq(previewIntent(kg1).text.includes('surges deep'), false, 'kael intent calm above half HP');
    // Kettil phase: the bell tolls twice below half HP.
    const kt1 = createDuel(5, { rivalName: 'Kettil', personaId: 'kettil', trait: 'bell', rivalHp: 36 });
    kt1.player.hand = [makeCard('emberSnap'), makeCard('stoneGuard'), makeCard('tideMend'), makeCard('groveBloom'), makeCard('burstbloom')];
    const ktEv1 = beginTurn(kt1, kt1.rival);
    eq(kt1.player.hand.length, 4, 'kettil full HP: bell discards one card');
    eq(ktEv1.filter((e) => e.type === 'bell').length, 1, 'kettil single toll event');
    kt1.rival.hp = 18;
    kt1.player.hand = [makeCard('emberSnap'), makeCard('stoneGuard'), makeCard('tideMend'), makeCard('groveBloom'), makeCard('burstbloom')];
    const ktEv2 = beginTurn(kt1, kt1.rival);
    eq(kt1.player.hand.length, 3, 'kettil phase: bell discards two cards');
    eq(ktEv2.filter((e) => e.type === 'bell').length, 2, 'kettil phase double toll events');
    eq(previewIntent(kt1).kind, 'bell', 'kettil phase intent kind bell');
    eq(previewIntent(kt1).text.includes('twice'), true, 'kettil phase intent warns');
    eq(previewIntent(kt1).text.length <= 44, true, 'kettil phase intent text short');
    kt1.rival.hp = 36;
    eq(previewIntent(kt1).text.includes('twice'), false, 'kettil intent calm above half HP');
    eq(previewIntent(kt1).text.includes('a card will fall'), true, 'kettil intent calm text');
    // Slow Tithe: +1 energy, first card +1 (kindled stays free).
    const st1 = freshCase();
    applyRelic(st1.player, 'slowTithe');
    eq(effectiveCost(st1, st1.player, makeCard('stoneGuard')), 2, 'slow tithe taxes the opener 1+1');
    st1.player.ctx.played = [playedOf('emberSnap')];
    eq(effectiveCost(st1, st1.player, makeCard('stoneGuard')), 1, 'slow tithe spares later cards');
    const st2 = freshCase();
    applyRelic(st2.player, 'slowTithe');
    st2.player.ctx.kindled = true;
    eq(effectiveCost(st2, st2.player, makeCard('emberSnap')), 0, 'slow tithe does not tax a kindled free play');
    const st3 = freshCase();
    applyRelic(st3.player, 'slowTithe');
    st3.player.hand = [];
    const stEvents = beginTurn(st3, st3.player);
    eq(st3.player.energy, 4, 'slow tithe grants +1 energy');
    eq(stEvents.some((e) => e.type === 'slow-tithe'), true, 'slow-tithe event fires');
    eq(MUTATOR_IDS.includes('slowTithe') && MUTATOR_IDS.length === 12, true, 'slow tithe eleventh mutator (twelfth Burn Tithe R87)');
    eq(relicTextFor(RELIC_LIBRARY.slowTithe, 'de').includes('erste Karte'), true, 'slow tithe DE text');
    // Ladder-4 honour + wiring.
    eq(achievementsForCareer({ ladderClears: 4 }).find((a) => a.id === 'ladder-4').unlocked, true, 'ladder-4 honour at 4 clears');
    eq(achievementsForCareer({ ladderClears: 3 }).find((a) => a.id === 'ladder-4').unlocked, false, 'ladder-4 honour locked at 3');
    const render83 = readFileSync(new URL('../game/render/render.js', import.meta.url), 'utf8');
    eq(render83.includes("surge: ['bankedSpark', 'flame']"), true, 'render surge intent art');
    const styles83 = readFileSync(new URL('../game/styles.css', import.meta.url), 'utf8');
    eq(styles83.includes('.intent-surge'), true, 'surge intent has its own colour');
    const html83 = readFileSync(new URL('../game/index.html', import.meta.url), 'utf8');
    eq(html83.includes('Sunward: +2/Sun shield'), true, 'help lists Sunward');
    eq(html83.includes('Kael surges +2 late'), true, 'help lists the Kael phase');
    eq(html83.includes('Kettil double-bell late'), true, 'help lists the Kettil phase');
    eq(html83.includes('Slow Tithe (+1◆, opener +1◆)'), true, 'help lists Slow Tithe');
  }
  // round 84: Wardmend, Mira phase, Sparkdeep, Groveheart, level-25
  {
    // Wardmend: heal 2 +1 per 2 shield (max +6), preview == actual.
    const wm1 = freshCase();
    wm1.player.hp = 10;
    wm1.player.shield = 5;
    eq(previewOf(wm1, 'wardmend').amount, 4, 'wardmend preview 2+2 from shield 5');
    const wm1Res = playCard(wm1, wm1.player, wm1.player.hand[0].uid);
    eq(wm1.player.hp, 14, 'wardmend actual heal == preview');
    eq(wm1Res.events.some((e) => e.type === 'shield-mend' && e.amount === 2), true, 'wardmend emits shield-mend +2');
    const wm2 = freshCase();
    wm2.player.shield = 20;
    eq(previewOf(wm2, 'wardmend').amount, 8, 'wardmend shield bonus capped +6');
    const wm3 = freshCase();
    wm3.rival.lastPlayedElement = 'stone';
    eq(previewOf(wm3, 'wardmend').amount, 4, 'wardmend advantage preview 2+2');
    const wm4 = freshCase();
    wm4.player.hp = 10;
    wm4.player.shield = 4;
    applyRelic(wm4.player, 'tidePearl');
    wm4.location = LOCATIONS.find((l) => l.kind === 'grove-hollow');
    eq(previewOf(wm4, 'wardmend').amount, 8, 'wardmend preview stacks hollow+pearl 2+2+2+2');
    playCard(wm4, wm4.player, wm4.player.hand[0].uid);
    eq(wm4.player.hp, 18, 'wardmend actual == preview with hollow+pearl');
    eq(upgradeSymbolForKind('wardmend'), '✚', 'wardmend is heal-upgradeable');
    let sawMend = false;
    for (let seed = 1; seed <= 300 && !sawMend; seed++) {
      if (draftChoices(createDuel(seed * 67 + 13)).includes('wardmend')) sawMend = true;
    }
    eq(sawMend, true, 'wardmend appears in the draft pool');
    eq(typeof CARD_ART.wardmend === 'string' && CARD_ART.wardmend.length > 10, true, 'wardmend has card art');
    eq(wardMendLine(3).includes('+3'), true, 'wardMendLine names the bonus');
    eq(wardMendLine(0), '', 'wardMendLine empty without a bonus');
    const hint84 = freshCase();
    hint84.player.shield = 4;
    eq(deploymentHint(hint84, hint84.player, makeCard('wardmend')).includes('from your shield (4)'), true, 'wardmend deployment hint');
    const main84 = readFileSync(new URL('../game/app/main.js', import.meta.url), 'utf8');
    eq(main84.includes("case 'shield-mend'"), true, 'app narrates the shield mend');
    const fx84 = readFileSync(new URL('../game/fx/fx.js', import.meta.url), 'utf8');
    eq(fx84.includes("case 'wardmend'"), true, 'fx has the wardmend sound');
    // Mira phase: feast doubles below half HP (+2 energy, +2 cards).
    const mf1 = createDuel(5, { rivalName: 'Mira', personaId: 'mira', trait: 'feast', rivalHp: 34 });
    mf1.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    beginTurn(mf1, mf1.rival);
    eq(mf1.rival.energy, 4, 'mira full HP: feast +1 energy');
    eq(mf1.rival.hand.length, 5, 'mira full HP: feast +1 card');
    mf1.rival.hp = 17;
    mf1.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    const mfEv = beginTurn(mf1, mf1.rival);
    eq(mf1.rival.energy, 5, 'mira phase: feast +2 energy below half HP');
    eq(mf1.rival.hand.length, 6, 'mira phase: feast +2 cards below half HP');
    eq(mfEv.some((e) => e.type === 'feast' && e.amount === 2), true, 'mira phase feast event +2');
    eq(previewIntent(mf1).kind, 'feast', 'mira phase intent kind feast');
    eq(previewIntent(mf1).text.includes('feasts deep'), true, 'mira phase intent warns');
    eq(previewIntent(mf1).text.length <= 44, true, 'mira phase intent text short');
    mf1.rival.hp = 34;
    eq(previewIntent(mf1).text.includes('feasts deep'), false, 'mira intent calm above half HP');
    // Sparkdeep: Banked Spark banks +1◆ more (badged + frozen).
    const sp1 = freshCase();
    sp1.location = LOCATIONS.find((l) => l.kind === 'sparkdeep');
    eq(previewOf(sp1, 'bankedSpark').label, 'NEXT', 'bankedSpark still NEXT at sparkdeep');
    eq(previewOf(sp1, 'bankedSpark').amount, 2, 'sparkdeep bankedSpark NEXT preview 1+1');
    sp1.player.energy = 6;
    playCard(sp1, sp1.player, sp1.player.hand[0].uid);
    eq(sp1.player.pendingNext[0].kind, 'energy', 'sparkdeep gift is energy');
    eq(sp1.player.pendingNext[0].amount, 2, 'sparkdeep frozen energy == preview');
    const sp2 = freshCase();
    sp2.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    eq(previewOf(sp2, 'bankedSpark').amount, 1, 'bankedSpark NEXT stays 1 off-seat');
    sp2.player.energy = 6;
    playCard(sp2, sp2.player, sp2.player.hand[0].uid);
    eq(sp2.player.pendingNext[0].amount, 1, 'bankedSpark frozen stays 1 off-seat');
    eq(locationTextFor(LOCATIONS.find((l) => l.kind === 'sparkdeep'), 'de').includes('Banked Spark'), true, 'sparkdeep DE text');
    // Groveheart: Grove hits +1 (flame hits untouched).
    const gh1 = freshCase();
    applyRelic(gh1.player, 'groveheart');
    eq(previewOf(gh1, 'burstbloom').amount, 6, 'groveheart burstbloom preview 5+1');
    const gh1Res = playCard(gh1, gh1.player, gh1.player.hand[0].uid);
    eq(gh1Res.events.some((e) => e.type === 'damage' && e.amount === 6), true, 'groveheart actual == preview');
    const gh2 = freshCase();
    applyRelic(gh2.player, 'groveheart');
    eq(previewOf(gh2, 'emberSnap').amount, 3, 'groveheart does not buff flame hits');
    const gh3 = freshCase();
    applyRelic(gh3.player, 'groveheart');
    gh3.location = LOCATIONS.find((l) => l.kind === 'grove-hollow');
    eq(previewOf(gh3, 'burstbloom').amount, 8, 'groveheart+hollow preview 5+2+1');
    eq(BOSS_RELIC_IDS.includes('groveheart'), true, 'groveheart is a boss relic');
    eq(BOSS_RELIC_IDS.length, 14, 'boss relic pool has fourteen (Runheart R85)');
    eq(relicTextFor(RELIC_LIBRARY.groveheart, 'de').includes('Grove-Treffer'), true, 'groveheart DE text');
    // Level-25 honour + wiring.
    eq(achievementsForCareer({ wins: 120 }).find((a) => a.id === 'level-25').unlocked, true, 'level-25 honour at 120 wins');
    eq(achievementsForCareer({ wins: 119 }).find((a) => a.id === 'level-25').unlocked, false, 'level-25 honour locked at 119 wins');
    const render84 = readFileSync(new URL('../game/render/render.js', import.meta.url), 'utf8');
    eq(render84.includes("feast: ['feastbloom', 'grove']"), true, 'render feast intent art');
    const styles84 = readFileSync(new URL('../game/styles.css', import.meta.url), 'utf8');
    eq(styles84.includes('.intent-feast'), true, 'feast intent has its own colour');
    const html84 = readFileSync(new URL('../game/index.html', import.meta.url), 'utf8');
    eq(html84.includes('Wardmend: heal off shield'), true, 'help lists Wardmend');
    eq(html84.includes('Mira feasts +2 late'), true, 'help lists the Mira phase');
    eq(html84.includes('(11 normal + 14 boss)'), true, 'help boss relic count updated (R84)');
  }
  // round 85: Pyre Ward, Ivo phase, three seventh seats, Runheart
  {
    // Pyre Ward: shield 2 +1/foe Burn (max +4), preview == actual.
    const pw1 = freshCase();
    pw1.rival.burn = 3;
    eq(previewOf(pw1, 'pyreWard').amount, 5, 'pyreWard preview 2+3 foe burn');
    const pw1Res = playCard(pw1, pw1.player, pw1.player.hand[0].uid);
    eq(pw1.player.shield, 5, 'pyreWard actual shield == preview');
    eq(pw1Res.events.some((e) => e.type === 'pyre-ward' && e.amount === 3), true, 'pyreWard emits pyre-ward +3');
    const pw2 = freshCase();
    pw2.rival.burn = 9;
    eq(previewOf(pw2, 'pyreWard').amount, 6, 'pyreWard foe-burn bonus capped +4');
    const pw3 = freshCase();
    pw3.rival.lastPlayedElement = 'grove';
    eq(previewOf(pw3, 'pyreWard').amount, 4, 'pyreWard advantage preview 2+2');
    const pw4 = freshCase();
    applyRelic(pw4.player, 'stoneHeart');
    eq(previewOf(pw4, 'pyreWard').amount, 4, 'pyreWard stoneHeart preview 2+2');
    playCard(pw4, pw4.player, pw4.player.hand[0].uid);
    eq(pw4.player.shield, 4, 'pyreWard actual == preview with stoneHeart');
    eq(upgradeSymbolForKind('pyreWard'), '◆', 'pyreWard is shield-upgradeable');
    let sawPyre = false;
    for (let seed = 1; seed <= 300 && !sawPyre; seed++) {
      if (draftChoices(createDuel(seed * 71 + 17)).includes('pyreWard')) sawPyre = true;
    }
    eq(sawPyre, true, 'pyreWard appears in the draft pool');
    eq(typeof CARD_ART.pyreWard === 'string' && CARD_ART.pyreWard.length > 10, true, 'pyreWard has card art');
    eq(pyreWardLine(3).includes('+3'), true, 'pyreWardLine names the bonus');
    eq(pyreWardLine(0), '', 'pyreWardLine empty without a bonus');
    const hint85 = freshCase();
    hint85.rival.burn = 2;
    eq(deploymentHint(hint85, hint85.player, makeCard('pyreWard')).includes('from foe Burning (2)'), true, 'pyreWard deployment hint');
    const main85 = readFileSync(new URL('../game/app/main.js', import.meta.url), 'utf8');
    eq(main85.includes("case 'pyre-ward'"), true, 'app narrates the pyre ward');
    eq(main85.includes("event.type === 'greedy-ward'"), true, 'app narrates the ivo phase');
    const fx85 = readFileSync(new URL('../game/fx/fx.js', import.meta.url), 'utf8');
    eq(fx85.includes("case 'pyreward'"), true, 'fx has the pyreward sound');
    // Ivo phase: +2 shield at turn start below half HP.
    const iv1 = createDuel(5, { rivalName: 'Ivo', personaId: 'ivo', trait: 'greedy', rivalHp: 28 });
    beginTurn(iv1, iv1.rival);
    eq(iv1.rival.shield, 0, 'ivo full HP: no gear shield');
    iv1.rival.hp = 14;
    const ivEv = beginTurn(iv1, iv1.rival);
    eq(iv1.rival.shield, 2, 'ivo phase: gears grind +2 shield below half HP');
    eq(ivEv.some((e) => e.type === 'greedy-ward' && e.amount === 2), true, 'ivo phase greedy-ward event');
    eq(previewIntent(iv1).kind, 'greedy', 'ivo phase intent kind greedy');
    eq(previewIntent(iv1).text.includes('gears up deep'), true, 'ivo phase intent warns');
    eq(previewIntent(iv1).text.length <= 44, true, 'ivo phase intent text short');
    iv1.rival.hp = 28;
    eq(previewIntent(iv1).text.includes('gears up deep'), false, 'ivo intent calm above half HP');
    // Briardeep: Thornwake gains +1 (badged + frozen).
    const bd1 = freshCase();
    bd1.location = LOCATIONS.find((l) => l.kind === 'briardeep');
    eq(previewOf(bd1, 'thornwake').label, 'NEXT', 'thornwake still NEXT at briardeep');
    eq(previewOf(bd1, 'thornwake').amount, 3, 'briardeep thornwake NEXT preview 2+1');
    bd1.player.energy = 6;
    playCard(bd1, bd1.player, bd1.player.hand[0].uid);
    eq(bd1.player.thorns, 3, 'briardeep immediate thorns == preview');
    eq(bd1.player.pendingNext[0].amount, 3, 'briardeep frozen thorns == preview');
    const bd2 = freshCase();
    bd2.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    eq(previewOf(bd2, 'thornwake').amount, 2, 'thornwake NEXT stays 2 off-seat');
    eq(locationTextFor(LOCATIONS.find((l) => l.kind === 'briardeep'), 'de').includes('Thornwake-Dornen'), true, 'briardeep DE text');
    // Cairndeep: Cairn Mend heals +1 (badged + frozen count).
    const cd1 = freshCase();
    cd1.location = LOCATIONS.find((l) => l.kind === 'cairndeep');
    cd1.player.hp = 10;
    cd1.player.exhaust = [makeCard('emberSnap'), makeCard('stoneGuard')];
    eq(previewOf(cd1, 'cairnMend').amount, 5, 'cairndeep cairnMend preview 2+2+1');
    playCard(cd1, cd1.player, cd1.player.hand[0].uid);
    eq(cd1.player.hp, 15, 'cairndeep actual heal == preview');
    const cd2 = freshCase();
    cd2.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    cd2.player.exhaust = [makeCard('emberSnap'), makeCard('stoneGuard')];
    eq(previewOf(cd2, 'cairnMend').amount, 4, 'cairnMend preview stays 4 off-seat');
    eq(locationTextFor(LOCATIONS.find((l) => l.kind === 'cairndeep'), 'de').includes('Cairn Mend heilt'), true, 'cairndeep DE text');
    // Chilldeep: Chill Mend ward +1 vs weakened foe (heal badge same).
    const ch1 = freshCase();
    ch1.location = LOCATIONS.find((l) => l.kind === 'chilldeep');
    ch1.player.hp = 10;
    ch1.rival.weak = 1;
    eq(previewOf(ch1, 'chillMend').label, 'HEALS', 'chillMend still HEALS at chilldeep');
    eq(previewOf(ch1, 'chillMend').amount, 4, 'chilldeep leaves the heal badge at 4');
    playCard(ch1, ch1.player, ch1.player.hand[0].uid);
    eq(ch1.player.hp, 14, 'chilldeep heal unchanged');
    eq(ch1.player.shield, 3, 'chilldeep weakened ward is 3');
    const ch2 = freshCase();
    ch2.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    ch2.rival.weak = 1;
    eq(previewOf(ch2, 'chillMend').amount, 4, 'chillMend heal badge stays 4 off-seat');
    playCard(ch2, ch2.player, ch2.player.hand[0].uid);
    eq(ch2.player.shield, 2, 'chilldeep off-seat ward stays 2');
    eq(locationTextFor(LOCATIONS.find((l) => l.kind === 'chilldeep'), 'de').includes('Chill Mend-Schild'), true, 'chilldeep DE text');
    // Runheart: Stone hits +1 (grove hits untouched).
    const rh1 = freshCase();
    applyRelic(rh1.player, 'runheart');
    rh1.rival.shield = 2;
    eq(previewOf(rh1, 'runeWard').amount, 3, 'runheart runeWard preview 2+1');
    const rh1Res = playCard(rh1, rh1.player, rh1.player.hand[0].uid);
    eq(rh1Res.events.some((e) => e.type === 'damage' && e.amount === 3), true, 'runheart actual == preview');
    const rh2 = freshCase();
    applyRelic(rh2.player, 'runheart');
    eq(previewOf(rh2, 'burstbloom').amount, 5, 'runheart does not buff grove hits');
    eq(BOSS_RELIC_IDS.includes('runheart'), true, 'runheart is a boss relic');
    eq(BOSS_RELIC_IDS.length, 14, 'boss relic pool has fourteen (Runheart R85)');
    eq(relicTextFor(RELIC_LIBRARY.runheart, 'de').includes('Stone-Treffer'), true, 'runheart DE text');
    // Wins-150 honour + wiring.
    eq(achievementsForCareer({ wins: 150 }).find((a) => a.id === 'wins-150').unlocked, true, 'wins-150 honour at 150 wins');
    eq(achievementsForCareer({ wins: 149 }).find((a) => a.id === 'wins-150').unlocked, false, 'wins-150 honour locked at 149');
    const render85 = readFileSync(new URL('../game/render/render.js', import.meta.url), 'utf8');
    eq(render85.includes("greedy: ['anchorstone', 'stone']"), true, 'render greedy intent art');
    const styles85 = readFileSync(new URL('../game/styles.css', import.meta.url), 'utf8');
    eq(styles85.includes('.intent-greedy'), true, 'greedy intent has its own colour');
    const html85 = readFileSync(new URL('../game/index.html', import.meta.url), 'utf8');
    eq(html85.includes('Pyre Ward: +1/foe Burn shield'), true, 'help lists Pyre Ward');
    eq(html85.includes('Ivo gears +2 late'), true, 'help lists the Ivo phase');
    eq(html85.includes('(11 normal + 14 boss)'), true, 'help boss relic count updated (R85)');
  }
  // round 86: Cairn Draw, Mirren+Rhea phases, Slowdeep, duels-200
  {
    // Cairn Draw: draw 1 +1/exhausted (max +3), preview == actual.
    const cd1 = freshCase();
    cd1.player.exhaust = [makeCard('emberSnap'), makeCard('stoneGuard')];
    eq(previewOf(cd1, 'cairnDraw').label, 'DRAWS', 'cairnDraw preview label is draws');
    eq(previewOf(cd1, 'cairnDraw').amount, 3, 'cairnDraw preview 1+2 exhausted');
    const cd1Res = playCard(cd1, cd1.player, cd1.player.hand[0].uid);
    eq(cd1.player.hand.length, 3, 'cairnDraw actual draws == preview');
    eq(cd1Res.events.some((e) => e.type === 'draw' && e.amount === 3), true, 'cairnDraw emits draw +3');
    const cd2 = freshCase();
    cd2.player.exhaust = Array.from({ length: 9 }, () => makeCard('emberSnap'));
    eq(previewOf(cd2, 'cairnDraw').amount, 4, 'cairnDraw exhausted bonus capped +3');
    const cd3 = freshCase();
    eq(previewOf(cd3, 'cairnDraw').amount, 1, 'cairnDraw plain draw without exhaust');
    eq(upgradeSymbolForKind('cairnDraw'), '', 'cairnDraw stays un-upgradeable (draw axis)');
    let sawCairnDraw = false;
    for (let seed = 1; seed <= 300 && !sawCairnDraw; seed++) {
      if (draftChoices(createDuel(seed * 73 + 19)).includes('cairnDraw')) sawCairnDraw = true;
    }
    eq(sawCairnDraw, true, 'cairnDraw appears in the draft pool');
    eq(typeof CARD_ART.cairnDraw === 'string' && CARD_ART.cairnDraw.length > 10, true, 'cairnDraw has card art');
    const hint86 = freshCase();
    hint86.player.exhaust = [makeCard('emberSnap'), makeCard('tideMend')];
    eq(deploymentHint(hint86, hint86.player, makeCard('cairnDraw')).includes('from 2 exhausted'), true, 'cairnDraw deployment hint');
    // Mirren phase: mirror ward +4 shield below half HP.
    const mr1 = createDuel(5, { rivalName: 'Mirren', personaId: 'mirren', trait: 'mirror', rivalHp: 34 });
    mr1.rival.lastPlayedElement = 'flame';
    mr1.player.lastPlayedElement = 'flame';
    beginTurn(mr1, mr1.rival);
    eq(mr1.rival.energy, 4, 'mirren full HP: mirror +1 energy');
    eq(mr1.rival.shield, 2, 'mirren full HP: mirror ward +2 shield');
    mr1.rival.hp = 17;
    mr1.rival.lastPlayedElement = 'flame';
    mr1.player.lastPlayedElement = 'flame';
    beginTurn(mr1, mr1.rival);
    eq(mr1.rival.energy, 4, 'mirren phase: mirror energy stays +1');
    eq(mr1.rival.shield, 4, 'mirren phase: mirror ward +4 shield below half HP');
    eq(previewIntent(mr1).kind, 'mirror', 'mirren phase intent kind mirror');
    eq(previewIntent(mr1).text.includes('mirrors deep'), true, 'mirren phase intent warns');
    eq(previewIntent(mr1).text.length <= 44, true, 'mirren phase intent text short');
    mr1.rival.hp = 34;
    eq(previewIntent(mr1).text.includes('mirrors Flame'), true, 'mirren intent calm text');
    eq(previewIntent(mr1).text.includes('deep'), false, 'mirren intent calm above half HP');
    // Rhea phase: echo bites +1 harder below half HP.
    const rh1 = createDuel(5, { rivalName: 'Rhea', personaId: 'rhea', trait: 'echo', rivalHp: 34 });
    rh1.player.lastTurnDamage = 7;
    rh1.player.shield = 0;
    const rhEv1 = beginTurn(rh1, rh1.rival);
    eq(rh1.player.hp, 27, 'rhea full HP: echo 3 of 7 damage');
    eq(rhEv1.some((e) => e.type === 'boss-echo' && e.amount === 3), true, 'rhea echo event +3');
    rh1.rival.hp = 17;
    rh1.player.hp = 30;
    rh1.player.shield = 0;
    rh1.player.lastTurnDamage = 7;
    const rhEv2 = beginTurn(rh1, rh1.rival);
    eq(rh1.player.hp, 26, 'rhea phase: echo 4 below half HP');
    eq(rhEv2.some((e) => e.type === 'boss-echo' && e.amount === 4), true, 'rhea phase echo event +4');
    rh1.player.hp = 30;
    rh1.player.lastTurnDamage = 7;
    eq(previewIntent(rh1).text.includes('≈4'), true, 'rhea phase intent warns approx 4');
    rh1.rival.hp = 34;
    eq(previewIntent(rh1).text.includes('≈3'), true, 'rhea intent calm approx 3');
    eq(previewIntent(rh1).text.includes('≈4'), false, 'rhea intent calm above half HP');
    // Slowdeep: Slowfire queues +1 Burning (HITS badge unchanged).
    const sd1 = freshCase();
    sd1.location = LOCATIONS.find((l) => l.kind === 'slowdeep');
    eq(previewOf(sd1, 'slowfireSigil').label, 'HITS', 'slowfire still HITS at slowdeep');
    eq(previewOf(sd1, 'slowfireSigil').amount, 3, 'slowdeep leaves the HITS badge at 3');
    sd1.player.energy = 6;
    playCard(sd1, sd1.player, sd1.player.hand[0].uid);
    eq(sd1.player.pendingNext[0].kind, 'burn', 'slowdeep gift is burn');
    eq(sd1.player.pendingNext[0].amount, 3, 'slowdeep queued burn is 3');
    const sd2 = freshCase();
    sd2.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    sd2.player.energy = 6;
    previewOf(sd2, 'slowfireSigil');
    playCard(sd2, sd2.player, sd2.player.hand[0].uid);
    eq(sd2.player.pendingNext[0].amount, 2, 'slowfire queued burn stays 2 off-seat');
    eq(locationTextFor(LOCATIONS.find((l) => l.kind === 'slowdeep'), 'de').includes('Slowfire-Brennen'), true, 'slowdeep DE text');
    // Duels-200 honour + wiring.
    eq(achievementsForCareer({ duels: 200 }).find((a) => a.id === 'duels-200').unlocked, true, 'duels-200 honour at 200 duels');
    eq(achievementsForCareer({ duels: 199 }).find((a) => a.id === 'duels-200').unlocked, false, 'duels-200 honour locked at 199');
    const html86 = readFileSync(new URL('../game/index.html', import.meta.url), 'utf8');
    eq(html86.includes('Cairn Draw: +1/exhausted draws'), true, 'help lists Cairn Draw');
    eq(html86.includes('Mirren mirror+shield late'), true, 'help lists the Mirren phase');
    eq(html86.includes('Rhea echo+1 late'), true, 'help lists the Rhea phase');
  }
  // round 87: Ysolt+Maren phases, Burn Tithe, three eighth seats
  {
    // Ysolt phase: hush also bites 2 HP below half HP.
    const ys1 = createDuel(5, { rivalName: 'Ysolt', personaId: 'ysolt', trait: 'hush', rivalHp: 34 });
    ys1.player.shield = 5;
    ys1.player.hp = 30;
    const ysEv1 = beginTurn(ys1, ys1.rival);
    eq(ys1.player.shield, 0, 'ysolt full HP: hush drops shield');
    eq(ys1.player.hp, 30, 'ysolt full HP: hush bites no HP');
    eq(ysEv1.some((e) => e.type === 'hush' && e.amount === 5 && e.bonus === 0), true, 'ysolt hush event bonus 0');
    ys1.rival.hp = 17;
    ys1.player.shield = 5;
    ys1.player.hp = 30;
    const ysEv2 = beginTurn(ys1, ys1.rival);
    eq(ys1.player.shield, 0, 'ysolt phase: hush still drops shield');
    eq(ys1.player.hp, 28, 'ysolt phase: hush bites 2 HP below half HP');
    eq(ysEv2.some((e) => e.type === 'hush' && e.bonus === 2), true, 'ysolt phase hush event bonus 2');
    ys1.player.shield = 5;
    eq(previewIntent(ys1).kind, 'hush', 'ysolt phase intent kind hush');
    eq(previewIntent(ys1).text.includes('hushes deep'), true, 'ysolt phase intent warns');
    eq(previewIntent(ys1).text.length <= 44, true, 'ysolt phase intent text short');
    ys1.rival.hp = 34;
    eq(previewIntent(ys1).text.includes('shield falls'), true, 'ysolt intent calm text');
    eq(previewIntent(ys1).text.includes('deep'), false, 'ysolt intent calm above half HP');
    // Maren phase: tithe collects 3 HP below half HP.
    const ma1 = createDuel(5, { rivalName: 'Maren', personaId: 'maren', trait: 'tithe', rivalHp: 32 });
    ma1.player.hp = 30;
    const maEv1 = beginTurn(ma1, ma1.rival);
    eq(ma1.player.hp, 28, 'maren full HP: tithe takes 2 HP');
    eq(maEv1.some((e) => e.type === 'tithe' && e.amount === 2), true, 'maren tithe event 2');
    ma1.rival.hp = 16;
    ma1.player.hp = 30;
    const maEv2 = beginTurn(ma1, ma1.rival);
    eq(ma1.player.hp, 27, 'maren phase: tithe takes 3 HP below half HP');
    eq(maEv2.some((e) => e.type === 'tithe' && e.amount === 3), true, 'maren phase tithe event 3');
    eq(previewIntent(ma1).text.includes('lose 3 HP'), true, 'maren phase intent warns 3');
    ma1.rival.hp = 32;
    eq(previewIntent(ma1).text.includes('lose 2 HP'), true, 'maren intent calm text 2');
    // Burn Tithe: +1 energy, own Burning ticks +1 harder.
    const bt1 = freshCase();
    applyRelic(bt1.player, 'burnTithe');
    bt1.player.burn = 2;
    bt1.player.hp = 30;
    const btEvents = beginTurn(bt1, bt1.player);
    eq(bt1.player.hp, 27, 'burn tithe: own burn ticks 2+1');
    eq(btEvents.some((e) => e.type === 'burn-tick' && e.amount === 3), true, 'burn tithe tick event 3');
    eq(bt1.player.energy, 4, 'burn tithe grants +1 energy');
    eq(btEvents.some((e) => e.type === 'burn-tithe'), true, 'burn-tithe event fires');
    const bt2 = freshCase();
    bt2.player.burn = 2;
    bt2.player.hp = 30;
    beginTurn(bt2, bt2.player);
    eq(bt2.player.hp, 28, 'burn tick stays 2 without burn tithe');
    eq(MUTATOR_IDS.includes('burnTithe') && MUTATOR_IDS.length === 12, true, 'burn tithe is the twelfth mutator');
    eq(relicTextFor(RELIC_LIBRARY.burnTithe, 'de').includes('eigenes Brennen'), true, 'burn tithe DE text');
    const main87 = readFileSync(new URL('../game/app/main.js', import.meta.url), 'utf8');
    eq(main87.includes("event.type === 'burn-tithe'"), true, 'app narrates burn tithe');
    eq(main87.includes('event.bonus'), true, 'app narrates the hush bite');
    // Mossdeep: Ember Moss heals +1 (badged + play).
    const md1 = freshCase();
    md1.location = LOCATIONS.find((l) => l.kind === 'mossdeep');
    md1.player.hp = 10;
    eq(previewOf(md1, 'emberMoss').amount, 6, 'mossdeep emberMoss preview 5+1');
    playCard(md1, md1.player, md1.player.hand[0].uid);
    eq(md1.player.hp, 16, 'mossdeep actual heal == preview');
    const md2 = freshCase();
    md2.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    eq(previewOf(md2, 'emberMoss').amount, 5, 'emberMoss preview stays 5 off-seat');
    eq(locationTextFor(LOCATIONS.find((l) => l.kind === 'mossdeep'), 'de').includes('Ember Moss heilt'), true, 'mossdeep DE text');
    // Guarddeep: Stone Guard shields +1 (badged + play).
    const gd1 = freshCase();
    gd1.location = LOCATIONS.find((l) => l.kind === 'guarddeep');
    eq(previewOf(gd1, 'stoneGuard').amount, 7, 'guarddeep stoneGuard preview 6+1');
    playCard(gd1, gd1.player, gd1.player.hand[0].uid);
    eq(gd1.player.shield, 7, 'guarddeep actual shield == preview');
    const gd2 = freshCase();
    gd2.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    eq(previewOf(gd2, 'stoneGuard').amount, 6, 'stoneGuard preview stays 6 off-seat');
    eq(locationTextFor(LOCATIONS.find((l) => l.kind === 'guarddeep'), 'de').includes('Stone Guard-Schild'), true, 'guarddeep DE text');
    // Lastdeep: Last Tide heals +1 (badged + play).
    const ld1 = freshCase();
    ld1.location = LOCATIONS.find((l) => l.kind === 'lastdeep');
    ld1.player.hp = 20;
    eq(previewOf(ld1, 'lastTide').amount, 5, 'lastdeep lastTide preview 4+1');
    playCard(ld1, ld1.player, ld1.player.hand[0].uid);
    eq(ld1.player.hp, 25, 'lastdeep actual heal == preview');
    const ld2 = freshCase();
    ld2.location = LOCATIONS.find((l) => l.kind === 'ember-spring');
    ld2.player.hp = 20;
    eq(previewOf(ld2, 'lastTide').amount, 4, 'lastTide preview stays 4 off-seat');
    eq(locationTextFor(LOCATIONS.find((l) => l.kind === 'lastdeep'), 'de').includes('Last Tide heilt'), true, 'lastdeep DE text');
    // Gauntlet-40 honour + wiring.
    eq(achievementsForCareer({ bestLadder: 40 }).find((a) => a.id === 'gauntlet-40').unlocked, true, 'gauntlet-40 honour at best ladder 40');
    eq(achievementsForCareer({ bestLadder: 39 }).find((a) => a.id === 'gauntlet-40').unlocked, false, 'gauntlet-40 honour locked at 39');
    const html87 = readFileSync(new URL('../game/index.html', import.meta.url), 'utf8');
    eq(html87.includes('Ysolt hush+2 late'), true, 'help lists the Ysolt phase');
    eq(html87.includes('Maren tithe 3 late'), true, 'help lists the Maren phase');
    eq(html87.includes('Burn Tithe (+1◆, own Burn ticks +1)'), true, 'help lists Burn Tithe');
  }
console.log(`ALL PASS (${assertions} assertions)`);
