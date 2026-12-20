# Emberfall Duel

An original browser card duel built for make.fun's "Make the best card
game" bounty. You face Vesper, the Ember Witch, across a lamplit table:
chain cards of the same element for bonuses, kindle a Flame strike so the
next one is free and harder, set Burning, raise Stone shields, mend with
the Tide, and counter her plan by reading her intent banner. Exact
hit/heal numbers preview on every card before you commit; Thornwick
bites attackers back and Shield Syphon empties their guard, and every
card kind carries its own sigil art.

- Playable with mouse (click a card) or keyboard (1-5 to play, Space to
  end your turn, R to restart, H help, M mute).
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
