# Ishara إشارة

Learn the Arabic sign alphabet by spelling a word with your hand: copy the 3D hand, and your camera checks each letter without the picture ever leaving your device.

**Try it: https://ishara-signs.vercel.app/** No account needed, and it works without a camera too.

![Spelling the word سلام: a real hand copies the 3D hand, a ring fills while the sign is held, and each letter turns green](docs/images/spell.gif)

**First visit?** Read the [guide](docs/GUIDE.md). **Want to run it?** See [quick start](#quick-start) or the [how-to recipes](docs/HOW-TO.md). **Curious about the code?** See the [architecture](docs/ARCHITECTURE.md). **Does it work well?** See the [results](docs/RESULTS.md).

The networks that read your hand were trained for this project and run inside the browser. The English alphabet is there too.

## Features

- **Practice.** Every letter of your word becomes a sign to copy. Hold it still for a moment and the letter turns green. If you hold a different sign, Ishara names the letter it saw.
- **Write.** Sign any letters and they become text you can edit, copy or hear. A quick sideways swipe of the hand deletes the last one.
- **Letters.** The whole alphabet, with a 3D hand you can turn to see each sign from every side.
- **How it works.** Watch the network's best guesses change as your hand moves, look inside its four layers, or replay how it learned.
- **Results.** The measured scores, including the letters it gets wrong.
- **An example on every camera screen.** No camera? Hand points from real photos the network never trained on are read live by the same network.
- **Made to fit you.** Choose how long a sign must be held and the skin tone of the teaching hand. Everything also works from the keyboard.

## Screenshots

| Watch it guess | Turn every letter around |
| --- | --- |
| ![The odds of the four best letters change as a hand changes its sign](docs/images/guess.gif) | ![The letter Ra is picked and its 3D hand is turned around](docs/images/letters.gif) |
| **Pick a word** | **Write with your hand** |
| ![Start screen with the word سلام typed and a 3D hand signing it](docs/images/start.jpg) | ![Two letters written on the page while a ring fills around the hand making the third](docs/images/write.jpg) |
| **See how it learned** | **Check the results** |
| ![A map where hands of the same letter gather together, beside a curve that ends at 93%](docs/images/learned.jpg) | ![The results page: 89 of 100 photos of new people read right, and a table of five models](docs/images/results.jpg) |

![Four phone screens: the start page, practising a letter, the alphabet and the network's guesses](docs/images/phone.jpg)

## Quick start

You need [Node.js](https://nodejs.org) 24 or newer.

```sh
git clone https://github.com/oussamatannir/ishara.git
cd ishara/web
npm ci
npm run dev
```

Then open http://localhost:5184/, type a word and press **Start**. Press Ctrl + C in the terminal to stop.

## How it works

There is no server. Everything below happens in the browser, many times a second.

```mermaid
flowchart TD
  C[Camera picture] --> M[MediaPipe finds 21 points of the hand]
  M --> N[Same size, same side, wrist at zero]
  X[Example hand, already as points] --> T
  N --> T[Trained network: 4 layers, 379,040 numbers]
  T --> O[Odds for each of the 32 letters]
  O --> H{Same letter held still?}
  H -- not yet --> W[Look at the next picture]
  H -- yes --> L[The letter counts]
```

Google's ready-made [MediaPipe](https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker) finds the hand. Everything after that is this project: a small transformer that reads the 21 joints like the words of a sentence. It is only 1.5 MB, so the site does its arithmetic in [about 170 lines of TypeScript](web/src/core/network.ts) instead of loading a machine learning library.

![One prediction moving through the four layers of the network, live from the camera](docs/images/network.gif)

| Folder | What it does |
| --- | --- |
| `web/` | The site: `src/core` reads the hand, `src/ui` draws the screens |
| `ml/` | The training code and its tests, in Python |
| `notebooks/` | The training as notebooks for Google Colab |
| `results/` | What the training measured, and data the site reads |
| `tools/` | Scripts that build the notebooks, the 3D hand and a shared test file |

Built with [TypeScript](https://www.typescriptlang.org), [Vite](https://vite.dev), [three.js](https://threejs.org), [MediaPipe](https://github.com/google-ai-edge/mediapipe) and [PyTorch](https://pytorch.org). [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) follows one picture through the code and gives the reasons behind the main choices.

## How well it reads

| Alphabet | Photos of new people | Read right |
| --- | --- | --- |
| Arabic, 32 signs | 7,653 | 88.8% ± 0.2 |
| English, 24 signs | 6,000, from three people | 85.2% ± 2.5 |

Each test set was scored once, after every choice was made. ± is the spread between three training runs. Some letters fail: Arabic و, and English X, M and D. [docs/RESULTS.md](docs/RESULTS.md) explains why, compares other models and shows how the test was kept honest.

## Tests

Run these in the `web` folder:

```sh
npm test                          # the logic and the networks

npx playwright install chromium   # once
npm run build
npm run e2e                       # the site in a browser
```

The first command runs 182 tests. They check the TypeScript network against PyTorch's answers for real hands, and the scores in these pages against the saved results. The browser tests play the site at laptop and phone size with a pretend camera, and fail if a page logs an error, contacts another site or sends anything. The training code has [33 tests of its own](docs/HOW-TO.md#run-the-python-tests). [GitHub Actions](.github/workflows/test.yml) runs all three on every push.

## Limits

- It reads single letters, not words or grammar. It is a practice aid, not an interpreter.
- It has not been reviewed by a deaf signer. That is the most useful next step.
- Sign alphabets differ between countries, and the photo sets do not agree on every detail.
- The angle matters. A sign seen from the side or from behind can be misread, so copy the hand as it is shown.
- ء has no sign in the data and is skipped. أ إ آ use the sign for ا, and ؤ the sign for و. J and Z are movements, so they are left out.
- The camera needs about 10 MB of files the first time.
- It has been tested in desktop Chromium, including at phone size, but not yet in Safari or on a real phone.

## Credits

Made by [Oussama Tannir](https://github.com/oussamatannir).

## More

- [Guide](docs/GUIDE.md): every screen, with pictures
- [How-to recipes](docs/HOW-TO.md): install, run, test, add a word, train again, fix common problems
- [Architecture](docs/ARCHITECTURE.md): the parts, the data between them, and why
- [Results](docs/RESULTS.md): scores, comparisons and weak letters
- [Notices](NOTICES.md): sources and licences of the photo sets, hand model, 3D hand and fonts
- [Security](SECURITY.md): how to report a problem privately
- [MIT licence](LICENSE): free to use, change and share
