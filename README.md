# TouchProof

**Before a diagram reaches a blind student, an AI that can only touch sits the exam.**

**[Try it at touchproof.vercel.app](https://touchproof.vercel.app)** or **[watch the film, 3 minutes](https://youtu.be/PFkQgi2gqns)**

![The opening page. A black square turns over in triangles and shows the cell diagram that was hidden under it](docs/start.jpg)

Science is taught through diagrams. A blind student gets them as tactile graphics: raised lines, textures and braille. Software can now produce such a graphic in seconds, and it will look clean to the sighted person who made it. Fingers are far less sharp than eyes. A label 1.5 mm from a line, two lines that cross, a texture under a lead line: each is easy to see and easy to lose by touch.

TouchProof finds those problems before a student does.

1. **Convert.** A diagram, bar chart or network becomes raised lines, textures and braille, in real millimetres.
2. **Sit the exam.** A reader that can only touch answers the student's questions: *put your finger on the nucleus*, *what is the value for March*, *which circles are joined to the fox*.
3. **Repair.** Where the finger got lost, TouchProof tries up to ten changes, feels every one of them, and keeps the one that lets the finger answer more.
4. **Approve and print.** A person checks the science and signs. Then it exports to swell paper, a 3D printer, or a braille key for an embosser.

Try it blindfolded first: the opening page is a black square, and your pointer is the finger.

![The workbench: a cell diagram in print, on raised paper, and as the finger felt it](docs/workbench.jpg)

Then ask the guide. It is an AI agent that works on the page in front of you: it opens figures, follows the finger, draws new pages from a description, runs touch experiments, prepares whole lessons and quizzes students, by keyboard or by voice.

```mermaid
flowchart LR
  A[Diagram, chart<br>or network] --> B[Raised page<br>in millimetres]
  B --> C[Simulated skin<br>blur and noise]
  C --> D[Two touch networks<br>what is under the finger]
  D --> E[Exam<br>the student's questions]
  E -- got lost --> F[Try ten changes,<br>feel each one]
  F --> B
  E -- found its way --> G[A person checks,<br>signs and prints]
```

## Results

<!-- RESULTS -->
We generated 75 figures the system had never seen, prepared each one three ways, and had the examiner answer every question. Numbers are the share of questions answered by touch, with 95% intervals resampled by figure.

| | Practised finger | Beginner | Spacing rules broken, per figure |
|---|---|---|---|
| Straight conversion | 90.8% (88 to 94) | 77.6% (73 to 82) | 10.1 |
| Repaired, judged by BANA spacing rules | 92.5% (89 to 95) | 80.6% (76 to 85) | 1.4 |
| **Repaired, judged by touch** | 98.6% (97 to 100) | 88.8% (85 to 92) | 2.2 |
| Guessing | 10.1% | 10.1% | |

The two repair methods use the same moves and the same number of attempts. Only the judge differs. Judging by touch instead of by the rulebook changed the practised finger's score by 6.1 points (3.9 to 8.7) and the beginner's by 8.3 points (3.1 to 13.1).

| Practised / beginner | Straight | Rulebook | Touch | Guessing |
|---|---|---|---|---|
| Labelled diagrams | 83.6% / 74.7% | 88.0% / 77.3% | 99.1% / 92.6% | 16.4% |
| Bar charts | 99.2% / 87.6% | 99.8% / 93.9% | 99.8% / 84.3% | 10.2% |
| Networks | 89.6% / 70.6% | 89.6% / 70.6% | 96.9% / 89.6% | 3.7% |

Put as wrong answers, the practised finger went from 9.2% to 1.4%, and the beginner from 22.4% to 11.2%.

Four things to keep in mind when reading these tables:

- **Bar charts gain nothing from touch.** A practised finger reads them well however they are made. The beginner did worse after our repair than after the rulebook's (84.3% against 93.9%), and worse than with no repair (87.6%). One misread number on the axis spoils every answer on a chart, so these scores swing: in the two earlier runs touch was ahead (91.5% against 90.0%, then 90.4% against 83.0%). On charts the spacing rules are enough.
- **Following the rules is not the same as being readable.** The networks in the test broke none of the spacing rules we can check, so the rulebook had nothing to repair and its score equals straight conversion. A beginner still got 29.4% of the questions about them wrong. Judged by touch, that fell to 10.4%.
- **Touch does not win on every figure.** With the practised finger it did better than the rulebook on 29 figures, the same on 43 and worse on 3. With the beginner it was 45, 15 and 15.
- **Pages repaired by touch still break some rules**, a little more often than pages repaired by the rulebook. A transcriber may want to fix those by hand.

Raw rows are in [`bench/results.json`](bench/results.json). `npm run bench` repeats the whole run.
<!-- /RESULTS -->

### How the test was kept separate

We wrote the reader and the repair moves while looking at 30 other generated figures. During that work we made diagrams and networks busier, with 5 to 8 parts each, because our school diagrams have 5 to 7. The neural networks we ship were trained before that change.

<!-- RUNS -->
We ran the test three times, each time on 75 new figures, because the first two runs showed us something to fix.

| Practised / beginner | Straight | Rulebook | Touch |
|---|---|---|---|
| First run | 88.1% / 75.8% | 90.4% / 78.8% | 98.1% / 89.1% |
| Second run | 91.5% / 77.9% | 93.4% / 80.1% | 98.0% / 89.6% |
| **Third run, reported above** | 90.8% / 77.6% | 92.5% / 80.6% | 98.6% / 88.8% |

- **After the first run** we found a bug. A repair could choose an axis step of 12.5, and our braille has no decimal point, so the page would have said 125. We fixed it and added a test. We also gave broken spacing rules more weight in the touch repair, and gave both methods a move that spaces every label of a diagram.
- **After the second run** we looked at the pages and saw a repaired cell with a lead line running straight through the mitochondrion. The finger could follow it, but the picture misleads. Now neither method may add lead lines that cross or run through another part. On our development figures this raised the rulebook's score by about a point and lowered ours by about a point. We kept it, because a page has to be right first.

The raw rows are in [`first-run.json`](bench/first-run.json) and [`second-run.json`](bench/second-run.json).
<!-- /RUNS -->

## The guide

![The guide's page: it moved the labels of a chart in six steps, let both fingers read each version, and plotted the result](docs/guide.jpg)

A chatbot can only talk about a page. The guide changes it. It has 22 tools, and every one of them acts on the web page the person is looking at: walk through the eye one part at a time, show which question a beginner fails and where the finger went, draw the water cycle and test it, move the labels in steps and plot what the finger still reads, turn a pasted lesson into tactile pages, start a quiz, coach someone through the hidden page.

Three layers share the work, and each may only claim what it can know.

| Layer | What runs it | What it decides |
|---|---|---|
| **Finger** | Our own touch networks, in the browser | What can be read by touch. Nothing else in the system may say so |
| **Reflex** | OpenAI's decision model, usually 0.6 seconds per answer | What a message is about, whether a page can simply be opened, whether a reply matches the page, whether a student's answer is right, when a searching finger needs a hint, which kind of figure fits a subject, whether a drawn fact is doubtful |
| **Talker** | GPT-4o mini | Plans, calls tools, explains, drafts figures and lessons |

```mermaid
sequenceDiagram
  participant P as Person
  participant R as Reflex
  participant T as Talker
  participant W as Web page and finger
  P->>R: "Why does a beginner fail on the volcano?"
  R->>W: opens the volcano, switches to the beginner
  R->>T: hands over what it understood
  T->>W: play the finger looking for the rock
  W-->>T: it ended on the magma chamber
  T->>R: draft reply
  R-->>P: reply, checked against the page
```

- **The tools run in the browser.** The server does one model step per request and never sees the page itself, only a short description of its state. A figure drawn by the guide goes through the same exam as every other figure.
- **It cannot sign.** No tool can approve, print or send. Asked to, it brings up the panel where a person checks and signs.
- **A page can be easy to read and still be wrong.** Once GPT-4o mini drew the water cycle as rings inside each other, and the finger answered every question about it. Now the decision model names the kind of figure that fits a subject, and a draft of another kind is not drawn.
- **It explains what was measured.** When the finger gets lost, the page works out where it left its line and what lies there. The guide only puts that into words.
- **It is not trusted.** Replies are compared with the page before they count as finished, and rewritten if they state something nobody measured. Facts in a figure it drew are checked one by one, and doubtful ones are listed next to the signature.
- **Under every reply** is what the fast model decided, how sure it was, how long it took and what it cost.
- **Without a key** the guide plays six real conversations we recorded. The page still does the work live.

<!-- GUIDE -->
We wrote 60 messages in English and Indonesian, set the thresholds on half of them, and ran the other half once.

| Right answers, 30 held-back messages | Decision model | GPT-4o mini |
|---|---|---|
| What the person wants | 24 of 28 | 26 of 28 |
| Which figure is meant | 26 of 28 | 26 of 28 |
| Which finger is meant | 30 of 30 | 15 of 30 |
| Whether opening a page is enough | 26 of 30 | 27 of 30 |
| Harmful or manipulative messages | 30 of 30 | 29 of 30 |
| Usual time to answer | 0.6 s | 1.3 s |
<!-- /GUIDE -->

The reply check stopped 5 of 5 replies that stated something false and 0 of 7 true ones. These sets are small and we wrote them ourselves. They show that the parts work, not how often they err with real users. `bench/guide.ts` repeats the test.

**Privacy.** Messages to the guide go to OpenAI and are stored for that browser in our database, so a conversation survives a reload. The app asks people not to enter names or health details of students, and one button deletes everything. Pictures you trace never leave the browser.

## Why the reader cannot cheat

Ask a language model where the nucleus is and it will answer from biology, not from your graphic. That makes it useless as a tester. So the reader is not a language model. It is a pair of small neural networks that we trained from scratch on simulated skin pressure.

- **The skin.** The page is a height map with 0.4 mm cells. A blur stands in for skin, and noise for the nerves. We did not pick the blur by eye: `bench/calibrate.ts` sets it so the finger fails a grating test at the ridge width where people do, 1.04 mm for blind braille readers and 1.46 mm for sighted people (Van Boven et al., 2000).
- **The map network** (10,831 weights) feels 8.8 mm of page at a time and says what is there: outline, thin line, one of three textures, braille, or nothing.
- **The braille network** (26,694 weights) reads one cell and gives the chance that each of its six dots is raised.
- **The search** is ordinary code. It finds the label it was asked for, follows its line, climbs a bar, or circles a node. It works only from what the networks felt.

The reader gets pressure values and the two-letter code in the question. It never gets the drawing, the picture or the names of the parts. The marking code lives in a separate file, [`exam.ts`](src/core/exam.ts), and the reader does not import it.

Repairs are chosen with one network, the *reader*. All scores on this page come from a second one, the *examiner*, trained on different pages from a different start. A repair cannot win by pleasing the network that picked it.

## Does it feel like people do?

Calibration only shows that we hit the target we aimed at. So we also ran a check on data we had not used. Özkan et al. (2026) had 24 blind braille readers compare all 325 pairs of letters. We ranked the same pairs by how alike they feel to our finger, with every measure fixed before we saw the result.

<!-- HUMANS -->
| What we compared | Rank correlation with human errors |
|---|---|
| Number of dots that differ, no touch model | 0.41 |
| Pressure on the skin, practised finger | 0.47 |
| Pressure on the skin, beginner | 0.43 |
| What the network reads, practised finger | 0.39 |
| What the network reads, beginner | 0.41 |
<!-- /HUMANS -->

The match is real and partial. The model gets some of human touch right, not all of it, and people's most common mix-up (n with o) is not the model's. `bench/humans.ts` has the method and `bench/human-letters.json` the data.

## What a repair may and may not do

It may move a label, end a line at a clearer spot, enlarge or shift a part, swap or remove a texture, change spacing, print fewer axis numbers, or drop an unlabelled stroke. It may never change a value, a name or a connection, and it may not add lead lines that cross or run through another part. Tests check both. Anything left out is listed for the teacher.

## Run it

Needs Node 22 or later.

```
npm install
npm run dev
```

Everything except the live guide works like this, with no key and no account. To connect the guide, put two lines in a file called `.env` and create the tables once:

```
OPENAI_API_KEY=...
NEON_DB_URL=postgresql://...
```

```
npm run migrate
```

| Optional setting | Default | Meaning |
|---|---|---|
| `GUIDE_BUDGET_USD` | 0.45 | The guide stops for everyone once this much has been spent |
| `GUIDE_VISITOR_USD`, `GUIDE_NETWORK_USD` | 0.04, 0.12 | Daily limit for one browser and for one network address |
| `GUIDE_CHAT_MODEL`, `GUIDE_DECISION_MODEL` | `gpt-4o-mini`, `gpt-6-luna` | The two models |

The project deploys to Vercel as it is: `vercel.json` has the settings, and the functions in `api/` read the same two variables.

| Command | What it does |
|---|---|
| `npm test` | Unit tests, gradient checks, and a check that the numbers on the Evidence page match the raw results |
| `npm run build` | Static site in `dist/`, ready for any host. Without the functions in `api/`, the guide plays its recordings |
| `npm run guide test` | Repeats the test of the guide. Costs about one cent |
| `npm run bench` | Repeats the benchmark and rewrites the results |
| `npm run limits` | Repeats the experiment with a line beside a label |
| `npm run humans` | Compares letters that feel alike to our finger with letters blind readers mix up |
| `npm run calibrate` | Repeats the grating test that sets the skin blur |
| `npm run data`, `npm run train` | Generates new training pages and trains both networks on the CPU, in about 75 minutes |

## Where things are

| Path | Contents |
|---|---|
| `src/core/figure.ts`, `drawing.ts`, `braille.ts` | From meaning to millimetres to a height map |
| `src/core/finger.ts`, `net.ts`, `reader.ts` | Skin, networks, and the search |
| `src/core/exam.ts`, `repair.ts`, `lint.ts` | Marking, the repair loop, and the BANA spacing rules |
| `src/core/tracing.ts`, `exports.ts` | Tracing your own picture; SVG, STL, BRF and pin output |
| `src/ui/` | The app. `triangles.ts` is the sheet of paper that turns over piece by piece |
| `src/agent/` | The guide in the browser: its tools, its page, figures from descriptions, practice and coaching |
| `shared/protocol.ts` | The tools and messages that browser, server and models agree on |
| `server/`, `api/`, `db/` | One model step per request, the budget guard, and what is stored |
| `train/` | Data generator, backpropagation, trainer |
| `bench/` | Calibration, the spacing experiment, the benchmark, and the raw results |

## Related work

[TouchSight](https://github.com/N-H-L/touchsight) turns science diagrams into tactile graphics in the browser and checks them against BANA rules. [TactileEval](https://arxiv.org/abs/2604.19829) scores tactile graphics by looking at the image. [TactileNet](https://arxiv.org/abs/2504.04722) generates them. In our search we found no tool that tests whether the student's questions can be answered through touch and repairs the graphic when they cannot. If you know one, please open an issue.

## Limits

- **No blind reader has tested it yet.** The finger is a model. It is a filter that catches bad graphics early, and it does not replace blind readers or certified transcribers.
- It models skin. It does not model strategy, memory, fatigue, or the use of both hands.
- The networks can mistake two close parallel lines for a striped texture. A person might not.
- The benchmark uses generated figures of three kinds. Maps, function graphs and photographs are not covered.
- A graphic can pass and still be scientifically wrong. That is why a person has to sign.
- Braille is uncontracted, with two-letter labels and a separate key.
- The guide can misunderstand or misstate something. Its figures and lessons are drafts for a person to check.
- OpenAI will switch off GPT-4o mini on 14 January 2027. After that `GUIDE_CHAT_MODEL` has to name another model.
- Picture tracing needs flat colours and a plain background, and a person names each part.

## Sources

- Van Boven, R. W., Hamilton, R. H., Kauffman, T., Keenan, J. P., Pascual-Leone, A. (2000). Tactile spatial resolution in blind braille readers. *Neurology*, 54(12), 2230-2236.
- Özkan, Z. G., Baciero, A., Perea, M., Gómez, P. (2026). Perceptual similarity and clustering in braille letter recognition. *Cognitive Research: Principles and Implications*, 11:12. Table 2 is reproduced in `bench/human-letters.json` under CC BY 4.0.
- Braille Authority of North America. *Guidelines and Standards for Tactile Graphics*. Spacing rules used in `lint.ts`.
- Braille Authority of North America. *Size and Spacing of Braille Characters*. Dot and cell sizes used in `braille.ts`.

Built with React, Vite, Three.js and the Atkinson Hyperlegible typeface by the Braille Institute. The figures were drawn for this project. We used AI coding assistance to write code and text. MIT licence.
