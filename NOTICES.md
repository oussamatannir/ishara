# Notices

The [MIT licence](LICENSE) covers the code and text of this project. The material below comes from other sources and keeps its own terms.

**No photo from any set is in this repository.** The networks learned from photos, and a few files in `results/` hold hand points measured from them: 21 positions per hand, moved and scaled to one size.

## Photo sets

| Set | By | Licence | Used for |
| --- | --- | --- | --- |
| [ArSL21L](https://data.mendeley.com/datasets/8hrn3bvdvk/1), 2022 | Munkhjargal Gochoo | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Training the Arabic network, its teaching hands and examples |
| [American Sign Language Alphabet Dataset](https://data.mendeley.com/datasets/jdyksv2jhh/1), 2025 | Elisa Cabana Garceran del Vall | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Training the English network, its teaching hands |
| [ASL Now](https://huggingface.co/datasets/sid220/asl-now-fingerspelling) | sid220 | MIT | Training the English network |
| [ASL Alphabet Test](https://www.kaggle.com/datasets/danrasband/asl-alphabet-test) | Dan Rasband | CC0 | Choosing the English network, its examples |
| [SignAlphaSet](https://data.mendeley.com/datasets/8fmvr9m98w/3), 2025 | Bindu Garg, Manisha Kasar, Achyut Kashyap, Amber Vats, Gunjan Sharma, Aditya Hange | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Final test of the English network only |
| [RGB Arabic Alphabets Sign Language Dataset (AASL)](https://www.kaggle.com/datasets/muhammadalbrham/rgb-arabic-alphabets-sign-language-dataset) | Mohammad Albarham | CC BY-SA 4.0 | Final test of the Arabic network only. Nothing from it is stored here except scores |

Changes made to all of them: only the hand points were kept, then moved, scaled and, for left hands, mirrored.

## Hand finder

`web/model/hand_landmarker.task` is Google's [MediaPipe hand landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker), unchanged, under the [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0).

## 3D hand

The shape and skin in `assets/hand/` and `web/public/hand/` come from the [MakeHuman](https://github.com/makehumancommunity/makehuman) base model, under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). They were cut out, smoothed and recoloured by `tools/make_hand.py`.

## Fonts

[Familjen Grotesk](https://fonts.google.com/specimen/Familjen+Grotesk), [Instrument Sans](https://github.com/Instrument/instrument-sans) and [IBM Plex Sans Arabic](https://github.com/IBM/plex), under the [SIL Open Font License 1.1](https://openfontlicense.org). They are installed as packages and not copied into this repository.

## Libraries

The site contains [three.js](https://github.com/mrdoob/three.js) (MIT) and [MediaPipe Tasks](https://github.com/google-ai-edge/mediapipe) (Apache 2.0). `npm ci` downloads them, and `npm run build` writes the licence texts of everything the site hands to visitors to `dist/licences.txt`.

## Pictures

The pictures and GIFs in `docs/images/` were made for this project. In the camera recordings, the room behind the hand is replaced by a plain background.
