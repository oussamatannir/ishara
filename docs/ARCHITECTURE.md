# Architecture

The [README](../README.md#how-it-works) has the overview. This page covers the parts, how one camera picture becomes a letter, how the networks were trained, and the reasons behind the main choices.

## The parts

| Part | Job |
| --- | --- |
| `web/src/core/engine.ts` | Starts and stops the camera and turns each picture into odds |
| `web/src/core/reader.ts`, `reader.worker.ts` | Finds the 21 points with MediaPipe, in a background thread |
| `web/src/core/fetching.ts` | Downloads large files in pieces and tries again after a lost connection |
| `web/src/core/normalise.ts` | Brings every hand to the same place, size and side |
| `web/src/core/network.ts` | The network's arithmetic |
| `web/src/core/hold.ts`, `practice.ts`, `swipe.ts` | When a sign counts, which letter is next, and what a swipe is |
| `web/src/core/letters.ts`, `alphabet.ts` | Turns a word into signs, and everything that differs between Arabic and English |
| `web/src/core/pose.ts` | Turns 21 points into bends of the 3D hand |
| `web/src/ui/` | The screens, in plain TypeScript. `stage.ts` is the camera panel they share |
| `ml/ishara_ml/` | Reading photos, splitting them, training, scoring and exporting |
| `results/` | The bridge between the two: written by the training, read by the site |

## From picture to letter

```mermaid
flowchart TD
  V[Camera picture] --> W[Background thread: MediaPipe]
  W -- no hand --> V
  W -- 21 points, left or right --> N[normalise.ts]
  N -- 63 numbers --> K[network.ts]
  K -- odds for each letter --> S{Best guess at least 50%?}
  S -- no --> V
  S -- yes --> H{hold.ts: held long enough?}
  H -- no --> V
  H -- yes --> U[The screen accepts the letter]
```

1. **Find the hand.** The page passes one picture at a time to the background thread, so slow computers read fewer pictures instead of falling behind.
2. **Normalise.** The wrist moves to zero, the palm gets length 1 and left hands are mirrored. The rotation stays, because the direction of a hand carries meaning.
3. **Read.** The network gives every letter its odds.
4. **Hold.** A sign counts once at least 80% of the last pictures agree on it for the chosen time. One wrong picture does not spoil it. Losing the hand does.

An example enters at the third step: its points are already normalised, and the same network reads them.

## The network

The 21 joints are read like the words of a sentence, by a small transformer.

| | |
| --- | --- |
| In | 21 joints with x, y and z, plus one summary token |
| Inside | 4 layers, 4 attention heads, 96 numbers per joint |
| Out | Odds for 32 Arabic signs, or 24 English ones |
| Size | 379,040 numbers for Arabic, 1.5 MB |

`network.ts` writes this arithmetic out by hand. [network.test.ts](../web/tests/network.test.ts) compares its answers with those PyTorch gave for the same hands. For **Dive deeper**, the same code also returns what each joint read from the others, so the drawing shows the real calculation.

## The training

```mermaid
flowchart TD
  P[Photo sets] --> R[prepare.py: 21 points, a hand crop and the scene of every photo]
  R --> G[scenes.py: photos of the same place and clothes stay together]
  G --> T[train.py: two simple methods and three networks]
  T --> C[Choose on validation photos]
  C --> F[One final test on a second photo set]
  C --> E[export.py: weights, teaching hands and examples]
  E --> O[(results/ and web/public/model/)]
  F --> O
```

The steps are functions in `pipeline.py`. `tools/build_notebook.py` packs the package, its tests and the steps into notebooks for Google Colab, so they run without cloning the repository. The notebooks are generated: change `ml/ishara_ml` instead.

[RESULTS.md](RESULTS.md) covers the scores and how the test was kept fair.

## Why it is built this way

| Choice | Reason |
| --- | --- |
| Everything runs in the browser | The camera picture never has to leave the device, and there is no server to run or protect. |
| Points instead of pictures | Rooms, light and skin are left out before the network sees anything. It was also the best on the photos used for choosing. |
| Own arithmetic instead of a machine learning library | A runtime would be about ten times larger than the network itself. |
| The hand finder runs on the processor | A graphics card would be faster later on, but it froze the page for ten seconds on the first visit. |
| It runs in a background thread | The page stays smooth while a picture is read. Browsers that cannot do this use the page itself. |
| Large files travel in pieces of 512 KB | After a lost connection, only the missing pieces are fetched. |
| Photos are split by scene, not at random | Photos taken seconds apart would otherwise land on both sides of the test and flatter the score by 5.4 points. |
| The site reads `results/` directly | The Results screen has no number typed by hand. |
| One shared file of test points | Python and TypeScript must normalise a hand in the same way. Both are tested against `shared/points-fixture.json`. |
| A drawn hand as a spare | Where 3D graphics are missing, a flat hand shows the same sign. |

## Privacy and security

- Camera pictures stay in memory and are thrown away after reading. No sound is recorded.
- The security headers in [vercel.json](../web/vercel.json) allow requests only to the site itself. The browser tests fail if a page contacts another server or sends anything.
- The hand finder is served by the site too, not by Google.
- Typed words are shown as text, never as HTML.
- Settings are kept in the browser's local storage. There are no cookies and no accounts.

## Tests

| Where | What |
| --- | --- |
| `web/tests/` | The logic, both networks against PyTorch, and the scores in the docs against `results/` |
| `web/e2e/` | The site in a browser at two sizes, with a pretend, blocked or missing camera and a broken connection |
| `ml/tests/` | Points, splitting, reading archives, training on made-up data |

`npm run preview` sends the same headers as the live site, so the browser tests run under the real rules.
