# Rubik's Cube Solver — make.fun entry 3

[![make.fun · rubiks-cube-solver-01-run-20261206](https://make.fun/badge/rubiks-cube-solver-01-run-20261206.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/shincanx/rubiks-cube-solver-01-run-20261206-entry3/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/shincanx/rubiks-cube-solver-01-run-20261206-entry3/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)

Entry 3 for the make.fun bounty **[Build the best Rubik's Cube solver, 6 December 2026](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)** ($150, free entry).

## What it does

`main.ts` solves a set of 10 scrambled 3×3×3 cubes in a single run of at
most 60 seconds (Node 22, no dependencies). It reads each cube's 54-letter
facelet string from `/input/<id>/cube.txt` and writes a move string that
solves it to `/output/<id>/solution.txt`, as short as possible in the
half-turn metric (U, U2 and U' each count one move).

## How it works

A from-scratch Kociemba two-phase solver (cubie model, coordinate move
tables and pruning tables built at startup, IDA* in both phases, optimal
phase 2 per phase-1 prefix), with a two-pass node budget:

- **Pass 1** — phase-1 depth up to 12 on every cube, across three whole-cube
  axes (UD, FB, RL), plus an inverse-cube bonus pass with the leftover
  budget.
- **Pass 2** — the leftover node pool goes to phase-1 depth 13 on the
  worst cubes (20 moves or more), UD axis only, where a further move can
  still hide. Concentrating the budget on one axis per cube is what reaches
  the deep prefixes.

Every candidate solution is verified by replay on the original cube before
it is accepted. The search is budgeted by node count, never by wall clock,
so two runs write identical bytes.

## Practice-set results (kit scorer, local)

| instance | moves | par | points |
|----------|------:|----:|-------:|
| i001 | 19 | 16 | 767.313 |
| i002 | 20 | 14 | 592.000 |
| i003 | 19 | 15 | 698.615 |
| i004 | 20 | 14 | 592.000 |
| i005 | 19 | 16 | 767.313 |
| i006 | 20 | 14 | 592.000 |
| i007 | 20 | 16 | 712.000 |
| i008 | 18 | 15 | 755.556 |
| i009 | 19 | 15 | 698.615 |
| i010 | 16 | 15 | 903.125 |

**Score: 707,854** — 10/10 answered, ~38 s on the practice set, deterministic
(two independent runs byte-identical).

## Run it

```sh
MAKEFUN_INPUT_DIR=<input-dir> MAKEFUN_OUTPUT_DIR=<output-dir> node main.ts
```

## License

MIT — see `LICENSE`.
