# Emberfall Duel

An original browser card duel built for make.fun's "Make the best card
game" bounty, framed as the Rite of Eight Sparks: eight Wardens guard
the last Sparks of the Emberfall, and every Ladder fall you win claims
a Spark toward lighting the Emberheart (see the spark gallery in the
help panel). The first duel opens as a short guided lesson. You face
one of the eight Wardens across a lamplit table —
Vesper the Ember Witch (her Flame hits +1), Bramble the Thorn Knight (a thorn every turn),
Odile the Tide Oracle (warded every turn, +3 shield below half HP), Sable the Ashen Monk (you
burn a little more each turn, +2 below half HP), Ivo the Gear King (arrives with a relic, +2 shield below half HP),
Kael the Storm Herald (+1 energy every turn, +2 below half HP), Mira the Hollow Saint
(+1 energy and +1 card every turn, doubled below half HP) or Fenna the Frost Warden
(your turns start 1 energy colder) — in a single duel, the
date-seeded Daily Duel, or the Ladder: all eight in order, each fall opening with its story chapter (who the Warden is and why they guard their Spark) and closing with a victory line as the Emberheart slowly relights, with deck, foil
and relics kept between falls, a shop
service between fights (mend, recruit a foil, take a relic, or prune a
card from your deck), and each later rival stronger — clear the Ladder
and the Gauntlet loops the roster with ever-rising stakes:
chain cards of the same element for bonuses, kindle a Flame strike so the
next one is free and harder, set Burning, raise Stone shields, mend with
the Tide, and counter her plan by reading her intent banner. Exact
hit/heal numbers preview on every card before you commit, and hovering a hand card fills a deployment bar with its live cost, preview and sequencing hint (kindle first, openers, thorn setups); every Warden and loop boss has their own portrait silhouette, the four elements each have a named table spirit (Kindra, Ondine, Brael, Petra) whose face and advantage arrow read at a glance, and status/intent signs lead with symbols — the help panel opens with a symbol legend so most of the table can be read without prose; Thornwick
bites attackers back, Ashen Archive feeds on your discard pile, Phoenix Sigil burns once and exhausts out of the game, Thornbloom converts your Thorns into damage, Heartthorn exhausts for 2 per Thorn,
Highwater scales with hand size, Ember Tide bridges Tide and Burning, Soul Spark shields and charges Sun Charge (exhaust), Shield Syphon empties their guard, Witherbloom
cashes in Burning and Molten Core stacks shield with thorns; Rune Ward
answers a shield wall and Ember Moss mends clean; Gale Bloom pays off a
Stone opener and Frost Snare snuffs Burning. Between Ladder falls, the shop’s Fuse service merges two same-element cards into one of seventeen stronger fused cards (Kindled Ember, Ash Phoenix, Tidal Requital, Stonewall Anchor, Briarwick, Frost Dagger, Veiled Kindle, Heartwick, Ember Waltz, Slowfire Sigil, Molten Wall, Tidal Syphon, Dawnbriar — Grove Bloom × Dawnseed: draw 1 now, heal 5 next turn — Thornwake — Briar Patch × Slow Thorns: Thorns now and next turn — Rune Anchor — Rune Ward × Anchorstone: shield 5, or hit 3 through a raised ward — Galebreaker — Wardbreaker × Gale Step: strip shield, hit 3, chain draws — and Soul Cairn — Soul Spark × Cairn Mend: shield 3 + Sun, exhaust-scaling heal, exhausts) — both ingredients are consumed, so the deck shrinks by one per fusion, and fused cards never appear in drafts or recruits. The shop's Upgrade service instead marks one card (foil copies first): ▲ strikes hit +1 harder, ◆ shield cards gain +1 shield (after Rune Circle and Iron Tithe), ✚ heal cards heal +1 (after Tide Pearl, before Glass Table halving) — shown as the matching gold badge and mirrored exactly in the preview number; conditional and multi-effect cards are not upgradeable; a second shop visit can take a marked card to level 2 (▲▲/◆◆/✚✚, +2 in total). Draft-only cards add new verbs: Dulling Mist weakens the rival's next hit by 3 per stack (the violet Weakened chip), Ember Tithe cashes in your own Burning and re-burns you, and Rainbow Prism pays per different element played this turn. Ember Cut is played by discarding another hand card — it hits 3 + that card's cost (with the usual hit modifiers after the choice); the hand shows no damage number for it until a specific card is armed as the discard, so the preview never guesses your throw, and each candidate then shows its exact CUT number. Tithe Cut is the heal-axis mirror (discard 1: heal 3 + its cost, shown per candidate as HEALS; the rival never drafts either cut). Rootcall is the exhaust-recycle verb: exhausted cards (Phoenix Sigil, Heartthorn, Soul Spark, Ash Phoenix) rest on their own pile for the duel — out of the discard reshuffle — until Rootcall returns the newest, physical card to hand (else it draws 1); between falls they rejoin the collection, so the run save needs no exhaust field and the duel save carries the pile with pre-R66 saves defaulting to empty. Rootanchor adds the Retain verb: the first 2 unplayed cards survive your next turn-start discard (the duel save carries the count; older saves default to 0). Reweave threads the newest discard card back onto your deck top (drawn next; empty pile draws 1 instead). Two further draft-only cards add the Desperate verb (at HP ≤10): Last Ember hits +4 harder and burns 3, Last Tide heals +3 more — the preview reads live HP, so its number is exact in both states. Dawnseed and Dawnward instead schedule a delayed gift: played now, their amount freezes (with Pearl/Stone Heart, Rune Circle, Iron Tithe, Glass Table and upgrade modifiers as they stand at play time) and lands at the start of your next turn after the burn tick and shield fade — the hand badge reads NEXT with that exact number, and a NEXT chip on the portrait shows what is coming. Echo Sigil copies the damage of the first card you played this turn at half (raw through shield, no extra modifiers), Tide Tithe completes the Tithe family on the heal axis, Slow Study schedules a delayed draw for next turn, Grove Tithe pays shield per self-Burning (and re-burns you), Slow Ember schedules a frozen hit that lands next turn through shield, and the codex gains an element filter; the game code now lives in per-component folders under `game/` (card, career, engine, rival, render, story, fx, input, app), with a CI workflow running the parse-check, the suite and the dossier determinism check on every push. Seven relics (Ember Charm,
Stone Heart, Tide Pearl, Thorn Crown, Ash Vial, Ward Lens, Mirror Charm — reflections deal +2 more — Deep Well, +1 opening draw every turn, and Opener's Charm, your first card each turn costs 1 less) deepen drafts. Five seats per element rotate at the table (Cinder Stage Flame +1, Ashen Court late Flame +1, Moonlit Tide reflections +3, Ferryman's Rest heals +2 at HP ≤15, Thorn Garden Thorns +1, Bramble Court Thorns +1 with shield, Rune Circle Stone shield +1, Thornforge Stone shield +1 with Thorns, Wyrmrest Burning ticks +1, Moonwell Slow Study draws +1, Ember Orchard played heals grow 1 Thorn, Gravemound Thorn bites +1, Ember Vault chain charge +1, Drowned Bell opening draw +1, Starpool Grove Bloom draw +1, Deepforge Stone shield +1, Canopy Deep opening draw +1, Ebbwell Dawnbriar draws +1, Ember Deep opening draw +1, Dawndeep Dawnward shield +1, Sparkdeep Banked Spark +1◆, Briardeep Thornwake Thorns +1, Cairndeep Cairn Mend heals +1, Chilldeep Chill Mend shield +1, Slowdeep Slowfire Burn +1, Mossdeep Ember Moss heals +1, Guarddeep Stone Guard shield +1, Lastdeep Last Tide heals +1), and after every loop boss the Gauntlet offers a mutator (Glass Table, Ember Debt, Iron Tithe, Sun Tithe, Pale Tithe, Thorn Tithe, Mend Tithe, Iron Discard, Dim Tithe, Briar Tithe, Slow Tithe or Burn Tithe — +1 energy each turn, but your hits deal 1 less) for the rest of the run. Banked Spark is a draft-only 0-cost bank: +1 energy at your next turn start, previewed as NEXT 1. Slow Chill and Slow Thorns extend the delayed family to status gifts — weaken the foe next turn, or grow Thorns next turn (Thorn Crown and the thorn seats already counted in the frozen NEXT number) — and the help panel now carries a relic codex listing every relic and mutator with sigil and effect. Chill Mend is a frost-synergy mend: heal 4 (previewed exactly), plus 2 shield if the foe is Weakened. Slow Burn completes the delayed family on the foe side (Burning 2 next turn). Ashen Mend is the discard-scaling heal (2 +1 per discard, max +6, upgradeable). Ashen Ward (round 82) is its shield twin: shield 2 +1 per discard (max +6). Sunward (round 83) shields 2 +2 per Sun charge, read before the chain grant. Wardmend (round 84) heals 2 +1 per 2 shield (max +6). Pyre Ward (round 85) shields 2 +1 per foe Burning (max +4). Cairn Draw (round 86) draws 1 +1 per exhausted card (max +3). Gravebloom and Cairn Mend (round 72) are the exhaust-axis mirrors: hit/heal 2 +1 per card resting on your exhaust pile (max +6, previewed exactly, upgradeable) — the rival drafts them too. Rampart (round 76) is the shield-axis scaler: hit 2 +1 per 2 shield (max +6, previewed exactly, upgradeable). Prismward (round 78) is Rainbow Prism's shield twin: shield 2 +2 per element played (max +6). Attune (round 79) is a 0-cost timing verb: the next card this turn costs 1 less. Feastbloom (round 80) heals 2 +1 per foe Burning (max +4). Bulwark Bloom (round 81) gains shield 2 +1 per Thorn (max +4). Each roster loop also has one elite fall a few seats before its boss: +8 HP, and beating it spoils a relic draft on the victory screen. The Briar Lens relic makes Thornbloom and Heartthorn deal +2 (previewed exactly), and the Ash Lens does the same for Ashen Archive and Ash Phoenix. Optional Ascension levels (0-7, Ominous at the top: rival +28 HP)
sharpen the rival (with a starting relic for you at Keen and above), and
every Gauntlet loop of eight ends against one of eight rotating loop bosses — Maela (enrage below half HP), Mirren (mirrors your last element, +4 shield below half HP), Varro (two starting relics, +1 tax on your first card) Kettil (his bell discards one of your cards each turn, two below half HP) Ysolt (her hush drops your standing shield at her turn start, +2 HP bite below half HP) Maren (her tithe takes 2 HP each turn, 3 below half HP) and Rhea (her echo returns half your last turn's damage, +1 below half HP) Ossa (her mantle re-forms +4 shield every turn) and Sef (her drainward pulls up to 3 of your shield into her guard each turn) — and a boss victory drafts a boss relic (Dawn Flask, Ledger of Ash, Briar Heart, Crown of Embers — your first card each duel costs 0 — Bulwark Heart, every shield gain +1, and Sunheart, Sun Charge gains +1 faster, Ferryheart, heals +2 while HP is 15 or less, and Chainheart, chain plays grant +1 shield, Wardheart, +2 starting shield, Emberheart, kindled hits +1 harder still, Flamheart, Flame hits +1 harder, Tideheart, Tide healing +1 more, Groveheart, Grove hits +1 harder, and Runheart, Stone hits +1 harder) instead of only a crown. A Ladder/Gauntlet run between falls is also saved in the browser (`emberfall-run-save`, versioned) — deck with foil, relics, HP, stage, ascension and difficulty — and resumes from the title screen after a reload via “Continue the Ladder”; dying or starting a fresh Ladder clears it, and a corrupt save is discarded without touching the career. A duel in progress also auto-saves at the start of your turn under a separate versioned key (`emberfall-duel-save`) — same hand, piles, pending gifts and rng stream — and resumes from the title screen via “Resume duel” or Pause → “Save duel & title”; only turn-start snapshots are written, finishing a duel or starting a new one replaces it, and a corrupt duel save is discarded without touching the career. Claimed
Sparks resonate: every three Sparks in your career add +1 starting shield (max +3); career wins also raise your Level (every 5 wins) for up to +2 more. The help panel shows your full career record plus an
Honours grid (symbol + short name, gold when earned): thirty honours
derived purely from the career record — first win, 10/25/50 duels, 25 wins, Level 5/10,
Ladder clear, Gauntlet depth (8/15/22/30), boss wins (1/3/5), 3/7 Sparks, A1-A7 clears,
3/7/14/30-day Daily streaks, a seeded-table win and the all-eight-Wardens sweep — with the additive `bossWins` and
`seededWins` counters loading old saves without them as 0. A challenge link (`?seed=N`, copied with Y or the pause button) deals the first duel at exactly seed N and derives later falls deterministically, so friends climb the same ladder of tables. The title screen, pause labels and help headings also switch between English and German (DE/EN button on the title card, or L; persisted) — card, relic, location and log texts remain English for now, the honest scope of this first language step. Every
second round both duelists draft a passive relic, drafted cards turn
foil, and every card kind carries its own sigil art (see the in-game
codex under ?).

- Playable with mouse (click a card, or drag it up to the rival/table to deploy it) or keyboard (1-5 to play, ArrowLeft/ArrowRight cycle the deployment-bar read, Space/E to
  end your turn, R to restart, H help, M mute; right-click a card for
  its detail view). Esc/P pauses your turn
  with a stats sheet; C cycles animation quality, S cycles the
  soundtrack (hum + melody / hum / melody); K toggles high-contrast mode (persisted); T cycles the optional
  turn timer (off / 30 / 60 / 90s — freezes while paused, inspecting
  a card or reading help, auto-ends your turn at zero); U undoes your last play.
  Before your first turn you may mulligan up to 2 cards (click them to
  mark them, then Redraw or Keep hand) — once per duel. Once per turn,
  Discard (button or D) swaps a hand card for a drawn replacement. Hit bursts carry the
landing card's element (flame rises, tide splashes, grove drifts,
stone chips), and deals land slower in full-animation mode. G cycles
game speed (1×/2×/4× turn pacing). O cycles hand display order
(draw / cheapest / by element); number keys follow the display.
  Render caches keep the log, energy gems, status chips, chain meter
  and intent banner stable between refreshes instead of rebuilding
  their DOM every time. The preview hotpath was micro-benchmarked in Node (60k `previewCardImpact` calls ≈20–30 ms before and after the Set-lookup refactor for the upgradeable-kind checks — measured neutral, kept as a constructive reduction, no speed claim).
- The game is plain static files in `game/` — no build step, no network.
- `main.ts` hands the game in: it copies `game/` and `screenshots/` to
  the output directory and writes `dossier.json`.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 in a desktop browser.

To build the hand-in locally:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```
