# Results

How well the networks read hands, how that was measured, and which letters fail. Every number in the tables comes from the files in [results](../results), and [a test](../web/tests/results.test.ts) fails if a table and a file disagree. The site shows the same numbers under **Results**.

- [The Arabic alphabet](#the-arabic-alphabet)
- [Keeping the test honest](#keeping-the-test-honest)
- [The English alphabet](#the-english-alphabet)

## The Arabic alphabet

ArSL21L was split into 9,812 photos for training, 2,241 for choosing and 2,149 for testing. The second photo set, AASL, has 7,653 photos.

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

## Keeping the test honest

The training set has no names, only bursts of photos of the same person in the same room. A random split puts near copies on both sides. So photos are first grouped by place and clothes, with the hand greyed out, and each group stays on one side ([scenes.py](../ml/ishara_ml/scenes.py)). The second set was collected by other people in another country and was never used for training or for any choice.

## The English alphabet

The same network design, trained again on other photos: Cabana and ASL Now for training, Rasband (one person) to choose the best version, and SignAlphaSet (three people) for the final test, scored once. J and Z are drawn in the air, so a single picture cannot hold them, and 24 letters remain.

| Model | Photos used to choose | Final test, new people |
|---|---|---|
| Nearest neighbour | 72.5% | 74.5% |
| Logistic regression | 76.3% | 72.2% |
| **Points network** | **81.4% ± 1.1** | **85.2% ± 2.5** |

The hand finder often mixes up left and right when it sees a hand from the side. That made H unreadable at first: it was read as U every time. Flipping half of the hands during training fixed it, and raised the F1 score on the choosing photos from 0.76 to 0.80.

Read the final number with care: the test has only three people, and the three runs differ by 2.5 points. 21 of the 24 letters are above 64%. Three fail: X (3%), M (23%) and D (32%). The test people sign D from the front with closed fingers and X from the side with a round thumb, and the training photos do it the other way round. M and S are both closed fists that differ only in where the thumb sits, which 21 points hardly show.

## If you train it again

Both final test sets have now been used. A score on them after further changes would no longer be a fair test, so compare new versions on the validation photos and bring a new photo set for the last check.
