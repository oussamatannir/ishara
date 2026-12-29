# How-to recipes

Unless a recipe says otherwise, commands start in the `ishara/web` folder.

- [Install and run it](#install-and-run-it)
- [Run the finished site](#run-the-finished-site)
- [Run the logic tests](#run-the-logic-tests)
- [Run the browser tests](#run-the-browser-tests)
- [Run the Python tests](#run-the-python-tests)
- [Link to a screen](#link-to-a-screen)
- [Add a suggested word](#add-a-suggested-word)
- [Train the networks again](#train-the-networks-again)
- [Put a new network on the site](#put-a-new-network-on-the-site)
- [Rebuild the 3D hand](#rebuild-the-3d-hand)
- [Put it online](#put-it-online)
- [Fix common problems](#fix-common-problems)

## Install and run it

Needs [Node.js](https://nodejs.org) 24 or newer.

```sh
git clone https://github.com/oussamatannir/ishara.git
cd ishara/web
npm ci
npm run dev
```

Open http://localhost:5184/. The page updates by itself when you change a file. Press Ctrl + C to stop.

## Run the finished site

This is the version visitors get, with its security headers.

```sh
npm run build
npm run preview
```

Open http://localhost:5185/.

## Run the logic tests

```sh
npm test
```

They end with `182 passed`. To run one file:

```sh
npx vitest run tests/network.test.ts
```

## Run the browser tests

They use [Playwright](https://playwright.dev) with its own Chromium and a pretend camera, and start the finished site themselves.

```sh
npx playwright install chromium
npm run build
npm run e2e
```

The first line is needed only once. The tests end with `32 passed` and `2 skipped`: the skipped one checks the 404 page, which only exists online. To run one size, use `laptop` or `phone`:

```sh
npm run e2e -- --project=phone
```

**To test a site that is already online**, set `SITE` to its address:

| Terminal | Command |
| --- | --- |
| macOS or Linux | `export SITE=https://ishara-signs.vercel.app/` |
| PowerShell | `$env:SITE = 'https://ishara-signs.vercel.app/'` |

Every test then downloads the hand reader again. On a slow connection, add `--workers=2`.

## Run the Python tests

Needs [uv](https://docs.astral.sh/uv/), which also installs Python if it is missing. Start in the `ishara` folder:

```sh
cd ml
uv run pytest
```

The first run downloads PyTorch and takes a while. The tests end with `33 passed`. They need no photos and no graphics card.

## Link to a screen

Add one of these to the address of the site: `#spell`, `#write`, `#letters`, `#inside`, `#results`. For example:

```
https://ishara-signs.vercel.app/#letters
```

## Add a suggested word

1. Open `src/core/alphabet.ts` and find the two lines that start with `words:`. The first is Arabic, the second English.
2. Add your word, for example `"كتاب"` or `"book"`. Use at most 12 letters.
3. Run `npm run dev` and look at the start screen. The note under the box tells you if a letter has no sign.

The first word in each list is the one the examples use.

## Train the networks again

This needs a graphics card, so the notebooks are made for [Google Colab](https://colab.research.google.com), which offers one for free.

1. In Colab, choose **File**, **Upload notebook**, and pick `notebooks/train.ipynb` (Arabic) or `notebooks/train_english.ipynb`.
2. Choose **Runtime**, **Change runtime type**, and pick a GPU.
3. Choose **Runtime**, **Run all**. The notebook downloads the photo sets, runs the Python tests, trains and measures.
4. At the end, your browser downloads a zip with the results.

**To change the training**, edit the files in `ml/ishara_ml`, not the notebooks. Then build the notebooks again, from the `ishara` folder:

```sh
python tools/build_notebook.py
```

Both final test sets have been used, so a new score on them is not a fair test any more. [Results](RESULTS.md#if-you-train-it-again) says what to do instead.

## Put a new network on the site

Copy the files from the zip:

| From the zip | To |
| --- | --- |
| `ishara.bin` | `web/public/model/ishara.bin` |
| `english/english.bin` | `web/public/model/english.bin` |
| Every `.json` file | The same place inside `results/` |

Then run `npm test`. It checks that the site gives the same answers as PyTorch, and names every number in [RESULTS.md](RESULTS.md) and the README that no longer fits.

## Rebuild the 3D hand

Only needed after a change to `tools/make_hand.py`. From the `ishara` folder:

```sh
uv run --project ml python tools/make_hand.py
```

It writes `web/public/hand/` and `web/src/core/hand-model.json`.

## Put it online

Any host for plain files works, as long as the site is at the top of its address and uses https. Browsers allow the camera only over https or on your own computer.

1. Run `npm run build`.
2. Upload everything inside `dist`.

`vercel.json` lists the security headers of the live site. On another host, set the same headers there.

## Fix common problems

| Problem | Try this |
| --- | --- |
| **The camera is blocked** | Allow it from the camera icon in the address bar, then press **Try again**. |
| **Another app is using the camera** | Close the video call or camera app, then press **Try again**. |
| **The hand reader didn't load** | Check your connection and press **Try again**. Parts that already arrived are kept. |
| My sign is not recognised | Show the whole hand, facing the camera like the 3D hand, in good light. Then hold it still. |
| Letters are accepted too quickly or too slowly | Move the slider **Hold each sign for**. |
| **Read aloud** says there is no voice | Install an Arabic voice in your system's language settings. Ishara only uses voices on your device, because others send the text to a server. |
| "Port 5184 is already in use" | `npm run dev` is still running somewhere. Stop it with Ctrl + C. |
| "Executable doesn't exist" in the browser tests | Run `npx playwright install chromium`. |
| The browser tests show an old version | Stop `npm run preview`, run `npm run build` and try again. |
| `npm ci` warns about the engine | Check `node -v`. It should be 24 or newer. |
