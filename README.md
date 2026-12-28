# Ishara إشارة

**Spell your name in the Arabic sign alphabet.** Type a word, copy the 3D hand on screen, and your camera checks each letter. The networks that read your hand were trained for this project and run inside the browser, so the camera picture never leaves your device. The English alphabet is there too.

**Try it: [ishara-signs.vercel.app](https://ishara-signs.vercel.app/)** (free, no account, works with or without a camera)

![Spelling the word سلام: a hand copies the 3D hand, and each letter turns green](docs/spell.gif)

| Watch it guess | Every letter from every side |
|---|---|
| ![The odds of the best letters change as the hand changes its sign](docs/guess.gif) | ![Turning the 3D hand on the letters page](docs/letters.gif) |

| Pick a word | On a phone |
|---|---|
| ![Start screen: a 3D hand signs the word as you type it](docs/start.jpg) | <img src="docs/phone.jpg" width="200" alt="Ishara on a phone screen"> |

## What it does

- **Practice**: every letter of your word becomes a sign to copy, shown by a 3D hand. Hold it still for a moment and the letter turns green.
- **Write**: sign any letters and they become text you can edit, copy or hear. A small guide next to the page shows the sign for any letter you look up. A quick sideways swipe of the hand deletes the last letter.
- **Letters**: the whole alphabet, with a hand you can turn to see each sign from every side.
- **How it works**: watch the network's best guesses race while you move your hand, dive deeper into the network itself as it passes information between the joints, or replay how it learned.
- **Results**: the measured scores, including the letters it gets wrong.

It can be made to fit you: how long a sign must be held (0.3 to 3 seconds), the skin tone of the teaching hand, and keyboard keys for everything. No camera? Every screen can play an example: hand points from real photos the network never trained on, read live by the same network. If it misreads one, the example corrects itself with the teaching hand.

## How it works

```
camera picture → 21 hand points → same size and side → our network → 32 odds → held still → letter
                 (MediaPipe)      (normalise)          (transformer)
```

![One prediction moving through the four layers of the network, live from the camera](docs/network.gif)

Google's ready-made MediaPipe finds the hand. Everything after that is this project: a small transformer that treats the 21 joints as 21 words of a sentence. It has 379,040 numbers (1.5 MB), small enough that the website does its arithmetic in [about 170 lines of TypeScript](web/src/core/network.ts) instead of loading a machine learning runtime. A test compares that code with PyTorch's answers for real hands.

## Results

| Model | Reads | Own photo set, new scenes | Second photo set, new people |
|---|---|---|---|
| Nearest neighbour | 21 points | 82.4% | 82.3% |
| Logistic regression | 21 points | 87.4% | 87.2% |
| **Points network** | 21 points | **89.5% ± 0.2** | **88.8% ± 0.2** |
| Photo network | picture of the hand | 87.8% ± 0.3 | 87.0% ± 0.7 |
| Joint network | both | 89.6% ± 0.4 | 89.4% ± 0.9 |

Accuracy; a photo where no hand is found counts as wrong. Networks were trained three times, ± is the spread. The points network was chosen on validation photos before the second set was scored, and the second set was scored once.

The network lost almost nothing on new people: 89.5% on its own test photos, 88.8% on the second set. The joint network scored a little higher on the second set, but within the spread of its runs, and it would need the picture as well as the points. It was not chosen on validation, so it is not the one on the site. One letter fails: و was read right in only 9% of the photos, because the second set turns the hand down for it while the training photos keep it upright. Every other letter is above 76%.

What made a difference, for the points network on its own photo set:

| Change | Accuracy |
|---|---|
| As built | 89.5% ± 0.2 |
| No random variation in training | 89.3% ± 0.2 |
| Points not normalised | 87.2% ± 0.5 |
| Careless random split | 94.9% ± 0.1 |

Putting every hand at the same size and side is worth 2.3 points. Random turns and stretches during training made no clear difference. The careless split looks 5.4 points better, but only because photos taken seconds apart land on both sides of the test. It is shown here as a warning, not a result.

### Keeping the test honest

The training set has no names, only bursts of photos of the same person in the same room. A random split puts near copies on both sides. So photos are first grouped by place and clothes, with the hand greyed out, and each group stays on one side ([scenes.py](ml/ishara_ml/scenes.py)). The second set was collected by other people in another country and was never used for training or for any choice.

## The English alphabet

The same network design, trained again on other photos: Cabana and ASL Now for training, Rasband (one person) to choose the best version, and SignAlphaSet (three people) for the final test, scored once. J and Z are drawn in the air, so a single picture cannot hold them, and 24 letters remain.

| Model | Photos used to choose | Final test, new people |
|---|---|---|
| Nearest neighbour | 72.5% | 74.5% |
| Logistic regression | 76.3% | 72.2% |
| **Points network** | **81.4% ± 1.1** | **85.2% ± 2.5** |

The hand finder often mixes up left and right when it sees a hand from the side. That made H unreadable at first: it was read as U every time. Flipping half of the hands during training fixed it, and raised the F1 score on the choosing photos from 0.76 to 0.80.

Read the final number with care: the test has only three people, and the three runs differ by 2.5 points. 21 of the 24 letters are above 64%. Three fail: X (3%), M (23%) and D (32%). The test people sign D from the front with closed fingers and X from the side with a round thumb, and the training photos do it the other way round. M and S are both closed fists that differ only in where the thumb sits, which 21 points hardly show.

## Limits

- Single letters only, not words or grammar. It is a practice aid, not an interpreter.
- Sign alphabets differ between countries, and the two photo sets do not agree on every detail.
- The angle matters. The network learned from hands held towards a camera, so a sign seen from the side or from behind can be misread. Copy the hand as it is shown.
- It has not been reviewed by a deaf signer. That is the most useful next step.
- ء has no sign in the data and is skipped. أ إ آ use the sign for ا, and ؤ the sign for و.

## Run it

```bash
cd web
npm ci
npm run dev
```

Then open http://localhost:5184. Tests: `npm test` for the logic, `npm run build && npm run e2e` for the browser tests (they need `npx playwright install chromium` once). The website is only the files in `web/dist`: no server, database, account or key.

To train it again, open [notebooks/train.ipynb](notebooks/train.ipynb) in Google Colab with a GPU and run it from top to bottom. It downloads both photo sets, runs the Python tests, trains every model and writes the files in [results](results). [notebooks/train_english.ipynb](notebooks/train_english.ipynb) does the same for English, and records the learning shown on the site. The notebooks are generated from [ml/ishara_ml](ml/ishara_ml) by `tools/build_notebook.py`.

## Credits

- Arabic training photos: [ArSL21L](https://data.mendeley.com/datasets/8hrn3bvdvk/1), CC BY 4.0. Final test photos: [AASL](https://www.kaggle.com/datasets/muhammadalbrham/rgb-arabic-alphabets-sign-language-dataset), used for testing only.
- English training: [Cabana 2025](https://data.mendeley.com/datasets/jdyksv2jhh/1), CC BY 4.0, and the hand points of [ASL Now](https://huggingface.co/datasets/sid220/asl-now-fingerspelling), MIT. Choosing: [Rasband](https://www.kaggle.com/datasets/danrasband/asl-alphabet-test), CC0. Final test: [SignAlphaSet](https://data.mendeley.com/datasets/8fmvr9m98w/3), CC BY 4.0.
- The teaching hand and the example hands follow points measured from these photos. No photo from any set is in this repository. The hand in the recordings above is the author's, with the room behind it replaced.
- 3D hand: the hand and skin of the [MakeHuman](https://github.com/makehumancommunity/makehuman) base model, CC0, smoothed and posed for this site. Drawn with [three.js](https://github.com/mrdoob/three.js), MIT.
- [MediaPipe](https://github.com/google-ai-edge/mediapipe) hand landmarker, Apache 2.0. Fonts: Familjen Grotesk, Instrument Sans and IBM Plex Sans Arabic, SIL Open Font License.

Made by [Oussama Tannir](https://github.com/oussamatannir). Code under the [MIT licence](LICENSE).
