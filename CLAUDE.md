# pts: notes for Claude

This file is the hand-off between chats. A new chat is often given only "the pts repo", so
everything needed to work on the site without asking the owner should be here.

**Keep this file current.** Update it in the same commit whenever something here changes or
a new chat would otherwise have to rediscover it: a new file or module, a new convention, a
decision the owner made (especially "don't do X" or "X is off for now"), a new external
service or setting, a known issue found or fixed. Edit the section it belongs to; replace
stale lines instead of appending history. Keep it short: what's true now, not a diary.

## Owner and how to work

- Owner: Toby (GitHub `lightningale23`), a high school Science Bowl player. Friends use the
  site and send feedback, often as screenshots.
- Repo `lightningale23/pts` (public), branch `main`, published by GitHub Pages at
  https://lightningale23.github.io/pts/. Static ES-module site, **no build step**.
- **Always commit and push finished work to `main`** (no PRs) unless told otherwise. Another
  chat may have pushed in between: `git pull --rebase origin main` before pushing.
- Run `npm test` (node --test, Node 18+) before every push. Add tests for checker, speech
  text or engine changes (`tests/*.test.js`).
- Reports to the owner: short, results first, no recap of steps. Plain words for players
  (the owner says "neg", not "incorrect interrupt").
- The repo is public. Never put the owner's email or other private details in it. Claude
  can't push secrets (API keys, TURN passwords); when one is needed, tell the owner exactly
  what to paste where and let them commit it (that's how the relay credentials in
  `js/config.js` got there).

## Changelog (required)

Every change players would notice (new questions count) gets:
1. a one-line, plain-language entry for players in `data/changelog.json` under today's date
   (newest day first, newest item first within the day), and
2. a `Changelog: ...` line in the commit message.

The help page (collapsed at the bottom) shows the JSON plus `Changelog:` lines from commits
*newer than the last commit that changed the JSON* (GitHub API, `CONFIG.repo`; `js/changelog.js`).
So the JSON is what players see; a commit line only fills in until the JSON is next edited.
Internal, dev-page or data-only changes players won't notice need no entry.

Avoiding duplicates (owner, 2026-11-24: the help page showed 19 changes twice, once as the JSON
entry and once as a reworded commit line):
- The `Changelog:` line is the JSON entry **copied word for word**, never a shorter version.
  Any line of the message starting with `Changelog:` counts, so don't start the title with it.
- Before adding an entry, read today's and yesterday's items. If one already covers the change
  (a follow-up fix, a second pass, the same feature finished), **edit that item** instead of
  adding another; one change, one entry.
- Work spread over several commits (a long rating run, a batch of fixes) gets no progress
  entries ("the first 200 are done"); one entry when it's finished, replacing any earlier one.
- Never edit the JSON without carrying over a `Changelog:` line from a commit since its last
  edit that isn't in it yet (after the JSON changes, those lines stop showing).
- `tests/changelog.test.js` fails on the same entry twice (any day) or a date out of order.

## Layout

| Path | What it is |
|---|---|
| `index.html`, `css/style.css` | The whole site UI (hash routes: practice, read, rooms, questions, saved, stats, help); see Phones and small screens, Desktop layout |
| `js/config.js` | Site settings: banks, competitions (SB/OSB), PeerJS prefix, relay servers, presence URL, `repo`, `respellings` |
| `js/app.js` | Pages, routing, keyboard, wiring |
| `js/questions.js` | Loading banks, `normalizeRow` (IDs), subcategory list, filters, ordering, bonus pairing |
| `js/rounds.js` | Round stages (RR / early, mid, late DE) and the order of rounds (`compareRounds`, `comparePacketOrder`) |
| `js/sets.js` | Shown set names (number, year held) and packet links (see Set names and packet links) |
| `js/engine.js` | `GameEngine`: reading, buzzing, timers, scoring, negs, overrides |
| `js/game-view.js` | Reading stage, buzzer lamp/timer ring, after-question view, Search Google button (`googleButton`, also on Questions and Saved cards; `searchText`: the whole question and choices, brackets and guides kept, no length cap) |
| `js/reader.js`, `js/reader-game.js` | The Read page (reading out loud to people in person): the page, and its order / marks / scores (see Read page) |
| `js/list.js` | `#list`: a shared packet as a plain list (see Read page) |
| `js/live.js`, `js/live-game.js` | Live buzzer rooms (see Live rooms): the host's connections and the players' page; the rules (`LiveRoom`) |
| `js/checker.js`, `js/mathval.js` | Answer checking; math answers evaluated and compared by value |
| `js/text.js` | Tokenizing questions for display and for speech (math, degrees, charges, READ guides); `plainText`/`plainMath` turn math into plain text without dropping anything (summaries, reports, Search Google) |
| `js/speech.js` | Listen mode (Web Speech API), voice pace calibration, end of reading |
| `js/net.js` | Rooms over WebRTC (PeerJS 1.5.5); relay (TURN) handling |
| `js/settings.js`, `js/stats.js`, `js/bookmarks.js` | Settings (`DEFAULTS`, the tabbed panel; see Settings panel), stats page, saved questions |
| `js/difficulty.js`, `data/difficulty.csv`, `js/english-words.js`, `importer/difficulty/`, `data/ai-difficulty.csv` | Difficulty: the stored ratings, the old fallback model and its word list (importer tools and tests only), the rating tools and rubric, the unused AI ladder's numbers (see Difficulty) |
| `js/gestures.js` | Touch shortcuts on the question (see Touch shortcuts) |
| `js/changelog.js`, `js/presence.js` | Help-page changelog; "● N online" badge |
| `js/account.js`, `js/sync.js`, `privacy.html`, `terms.html` | Accounts: signing in, the Account page, keeping devices in step; what's kept and the terms (Google's Branding page links both) (see Accounts) |
| `js/picture.js`, `js/gif.js` | Profile pictures: choosing, cropping, shrinking (GIF writer), and the round avatars in rooms (see Accounts) |
| `js/report.js` | The Report form on questions and the Share link (see Question reports) |
| `js/export.js` | Download questions as PDF / Word / text / CSV / flashcards (see Downloading questions) |
| `dev.html`, `js/dev.js`, `js/dev-gate.js` | Unlinked troubleshooting page behind a password (see below) |
| `rate.html`, `js/rate.js` | Unlinked difficulty grid: a question per subject per 0.25 of rating, marked easier / OK / harder (see Difficulty) |
| `js/review.js`, `review/` | Review queue of left-out questions (see Review queue) |
| `js/review-autofill.js` | Review tab auto-fill: fix suggestions and the bank model behind them (see Review queue) |
| `data/questions.csv` | Science Bowl tournament bank (~61.8k questions, ~110 sets) |
| `data/doe-questions.csv` | Department of Energy rounds (~27.9k, sets named `DOE ...`), out of games unless turned on (see DOE and practice banks) |
| `data/practice-questions.csv` | Practice question banks (~24k, sets named `Practice: ...`), out of games unless turned on (see DOE and practice banks) |
| `data/osb-questions.csv` | Ocean Science Bowl bank (~2.7k) |
| `data/secret-questions.csv` | Joke and philosophy questions, loaded only after the Konami code on Help (see Importing packets) |
| `data/visual-bonuses.csv`, `data/visuals/` | SB visual bonuses (bank columns + `image`) and their pictures (`<id>.webp`); see Visual bonuses |
| `data/extra-words.txt`, `importer/extra_words.mjs` | Answer-checker words from the DOE and practice banks (see Speed and memory) |
| `importer/subcategories/`, `importer/subcategory_rules.py` | Subcategories: what goes where, hand-checked questions, the whole-bank sorter, the Claude sorter (see Question banks) |
| `data/pronunciations.csv` | Respellings for hard terms (unused while respellings are off) |
| `data/changelog.json` | Changelog entries |
| `importer/` | Packet readers and bank tools (see Importing); `visual_bonuses.py` finds visual bonus pictures; `sbreader.py` turns a sbreader.org set's JSON into bank rows, `isobowl.py` an isobowl.com tournament's |
| `worker/presence/` | Cloudflare Worker for the online badge, question reports, the dev page password and accounts |
| `importer/guess_stats.mjs` | One-off guessing stats for players (owner, 2026-12-04; the results went to the owner as a PDF, not kept in the repo): W/X/Y/Z answer shares, select-all ("identify all") and ordering answer patterns, by subject, ending in a cheat sheet; prints markdown (`--out FILE`) |
| `importer/lost2/` | LOST2 2021's proofread packet text (from the scan) and `fixes.py` (dropped / corrected questions with reasons) |
| `importer/answers/` | Answer-key check: API batch script and hand-checked fixes, applied 2026-12-25 (see Question banks) |
| `.github/workflows/apply-review.yml` | Adds questions approved on the Review tab to the bank |
| `.github/workflows/apply-edits.yml`, `importer/apply_edits.py` | Applies bank edits made on the Edit tab (see Editing the bank) |
| `tests/` | node:test suites |
| `sw.js` | Service worker: the site works offline after one visit (see Working offline) |
| `offline/` | Builds the offline app (see Offline app) |

`README.md` is the public overview: what the site does, the code and bank layout, how questions get
in, and a note on the unused Google Sheet / AI importer parts. Keep it in step when features change.

## Question banks

- Columns: `id,set,year,level,round,num,type,subject,format,question,w,x,y,z,answer,accept,reject,notes,subcategory`
- **Never change an existing row's `id`** or drop the column: players' stats and saved
  questions point at IDs. New rows get the ID the site derives (`importer/ids.mjs`, a hash
  of set|round|num|type|question in `normalizeRow`); `merge_into_bank.py` does this.
  Fixing question text in place is fine; the stored ID stays.
- `type` TOSS-UP / BONUS; `format` Short Answer / Multiple Choice; `level` HS / MS.
- SB subjects: Biology, Chemistry, Physics, Mathematics, Earth and Space, Energy, and Computer Science (some sets).
  General Science is still excluded via `CONFIG.excludeSubjects`, but no bank row uses it any more: owner, 2026-12-04,
  the 575 theme-slot questions (Prometheus "Longtermism" / "X-Risk", BASED "Y-Risk" / "Estimation", BASH "Synergy",
  CLASH "Duality", "Bums Special", NSI "Estimation") moved to their real subject; ones with none went to Computer
  Science (computing, AI) or Energy (the rest: ethics, decision theory, trivia, jokes). Notes keep `packet subject: X`.
  A new import's own category (QSTART_OTHER_RE in `packet_reader.py`) still lands in General Science: sort it the same way.
  OSB: Biology, Chemistry, Geology, Physical Oceanography, Technology, Social Sciences, Geography.
  DASONI Standard/Competitive 2022's "Energy" slot is a Davidson-team theme with every subject in it: the 100 not about
  energy moved to their real subject (2026-11-30, report #41; `packet subject: Energy` in notes); 14 stay in Energy.
  Clements 2025's "Energy" slot is the same ("Scientists at <DOE lab> are..." on any topic): 28 math, biology, chemistry,
  classical physics and astronomy ones moved (2026-12-05, report #61); computing, nuclear/particle, materials stay in Energy.
  The practice banks' subject is their source's group, which misfiles some: 2026-12-20 (report #67) 18 clear ones
  moved (a sound question in Stuyvesant's Earth and Space, glycolysis in its Chemistry...; `packet subject: X` in notes).
  Stuyvesant's specific-heat questions stay in Earth and Space (NY Regents Earth Science reference tables).
  2026-12-25 (issue #73): 289 more moved across the SB banks (`packet subject: X` in notes). MOOSE and Deadbird have no
  Chemistry (their Physics slot is physical science): 79 chemistry ones moved; Evan Zhong Study Sets' "Biology" (water
  chapter) had 57. Found with a cross-validated text classifier on the five core subjects, then read by hand; only clear
  ones moved. Left on purpose: overlaps a subject really asks (gas laws and thermodynamics in Physics, photons and quantum
  in Chemistry, biochemistry in Chemistry, astrophysics in Physics), algorithm questions in Mathematics (Computer Science
  only comes up when ticked), the Energy subject and the one-subject tournaments (NCB...).
- Multiple choice: options in `w`..`z`, answer `W) TEXT`. `mcKey` (`js/questions.js`) splits it; a dash after the letter
  is a minus sign when the option starts with one ("Z) -2"; it used to be eaten as a separator, report #40, ~90 answers).
- `subcategory` (Genetics & Molecular Biology, Optics, Calculus...): packets don't print it. Sorted again on 2027-01-01 (owner:
  "improve the subcategory categorization ... looking at what categories the questions actually use") with a new list, drawn from
  reading ~2,800 questions; `importer/subcategories/README.md` says what goes where. On 781 random hand-checked questions: 88% right
  before, 93% now (SB; OSB 90 → 95%), Computer Science and Chemistry the weakest (~90%).
  - **New questions**: `importer/tag_subcategories.py BANK --write` (run by `merge_into_bank.py`, apply_edits, visual_bonuses; needs
    scikit-learn) learns from the bank's stored subcategories and fills only empty rows, so hand fixes stay; ~94% right SB, ~86% OSB.
  - **Then Claude**, like the difficulty ratings (owner, 2027-01-01): `node importer/subcategories/sort_cc.mjs --set "NAME"`, then
    `tag_subcategories.py BANK --claude --write`. It needs a signed-in Claude Code (the owner's computer, not the cloud container).
    Without `--set` it does `unsure.txt`, the ~9,600 questions the sorter was least sure of (tournament ones first); not run yet.
    Try `--sample` first: it should beat 93%.
  - **A wrong one** (report, screenshot): fix the cell in the bank and add the question to `importer/subcategories/checked.csv`.
  - The names live in `SUBCATEGORY_ORDER` (`js/questions.js`) and `NAMES` (`importer/subcategory_rules.py`); tests keep them in step
    with each other and the banks. Renaming or splitting one needs an entry in `RENAMED` / `SPLIT` and a higher `SUBCATS_V`, so
    players' saved picks carry over (`currentSubcats`). `resort.py` sorts whole banks again, for when the list changes; rerun
    `--claude --write` after it. General Science, OSB Geography and Theme have none.
- Math in LaTeX inside `$...$` (`$x^{2}$`, `$\text{CH}_{4}$`, `$\sqrt[3]{2}$`). A literal dollar sign is
  `\$` ("costs \$5"); a bare `$` pair would turn the text between into math. Math written right
  against a word ("N$_{2}$", "[A]$^{2}$") is shown attached to it (the `glue` token flag in `js/text.js`).
  Listen mode reads LaTeX structures as words (`sayStructure`: fractions, roots, limits, integrals,
  sums, binomials); keep new LaTeX within what KaTeX 0.16 renders **without mhchem** (not loaded): formulas are
  `$\text{H}_{2}\text{O}$`, arrows `\to` / `\rightleftharpoons`, never `\ce{...}` (`fix_latex.py` converts it; a test checks).
  2026-12-24: ~4,000 rows' Unicode math was rewritten as LaTeX (PR #72 by ovo-amo, AI-drafted; its `\ce`, reading guides
  and `1hk4p6n` were fixed here). Check such rewrites with the site's own checker and voice, not only KaTeX: keep
  reading guides plain text, and close `$` before a `;` in `accept`.
- `importer/fix_latex.py BANK [--write]` repairs reader LaTeX it can recognize (dollar amounts,
  unicode in math, split superscripts, charges cut off from formulas, Greek look-alike capitals);
  imports run it. Math a reader flattened (`x6-64`, bounds turned into a `\frac`, a √ that moved)
  has to be fixed by hand from the question's read guide.
  2026-12-25: a second friend-made cleanup (4,871 cells: typos, lists, LaTeX) went in after the same checks. Lists are
  `1) ...` one per line, but **keep `I) II) III)` when the answer says "II only"**; the site's checker takes either.
- `accept` / `reject`: alternates split on `;` **and** `|`, so never put absolute-value bars
  there.
- `notes`: `writer: AB`, `reader note: ...`, `replacement question`, `packet answer: ...` (below), anything not the answer.
- `importer/clean_questions.py BANK [--write]` tidies question text: leading round or difficulty numbers
  ("[11]"; SBL 2020 printed a difficulty on every question, report #80), empty brackets, reader notes ("[read slowly]" → notes), headers, and trailing
  writer initials ("...? [SA]" → `writer: SA`). Imports run it automatically.
- **Wrong answer keys (owner, 2026-11-24):** a key a player reports as wrong is fixed when the science is clear, and the
  printed answer is kept in `notes` as `packet answer: <old key>; why: <reason>` (always last in notes; the old key runs
  up to "; why:", so multi-part keys keep their semicolons). `packetAnswer(q)` (`js/questions.js`) reads it and the site
  shows "Corrected from the packet's answer: ~~old~~" plus the reason under the answer (reveal, session history,
  Questions and Saved cards; `packetAnswerHtml`/`packetAnswerLine` in `js/game-view.js`, `.packet-answer`). Accept the old
  key only when it's still defensible (160hoqg). The 1,144 fixes in `importer/answers/proposed-fixes.jsonl`
  (every flagged key but the last 260: Energy, CS, visual bonuses) were applied on 2026-12-25 with the owner's go-ahead for that list;
  wording fixes say `question corrected` in notes. A new bulk list still needs the owner's yes first; see `importer/answers/README.md`.
- Checks: `node importer/check_answers.mjs data/questions.csv` must accept every official
  answer; the only known failure is WSBT 2023 `m5uyxf` (a symbols-only option). The DOE file has 11 and the practice file 5
  ("IRON" typed for IRON(III), "X AND/OR Y" alternates and the like); more than that is new.

## Set names and packet links

Owner, 2026-12-23: "rename the sets to have both their number and the year they were hosted (put in parenthesis or some
other color if it's added). also have them link to the packets if possible".
- `js/sets.js` has a line per set: packets' address, shown name, year held. **The `set` column in the banks stays as it
  is** (players' packet choices, picked rounds, stats, review queue and IMPORTED.md use it); every place that shows a set
  uses `setName` (text) / `setNodes` (page) / `sourceText` / `sourceNodes`, never `q.set` itself. dev.html and question
  reports keep the bank's name.
- Anything added or corrected is blue on the page (`.set-added`, `--added`), no parentheses (owner, 2026-12-23: "just keep the
  colors"). The table marks that part with parentheses ("AVES (2) 2026"), which `setName`/`setNodes` strip.
  Exception: Packets 2026 shows as "Yale 2026".
- Numbers only where the tournament counts itself (AVES 2, NSI2, BTHS 3...) or the owner says so. Yearly ones
  (MIT, Stanford, Berkeley, Texas, SMH, Iolani, DAST, MOSFET) go by year alone. Don't guess either one.
- The bank name's year was wrong for DASONI 2 2025 (April 2026), MOSFET 2021 (December 2020) and BTHS 2025 (October 2024).
  Owner's names (2026-12-24): CSBL 2021, CSBL 2 2022, SBST Spring 2020 (no number); CSBL 2's files are dated Feb 2021, but
  the owner's years stand. `yearHeld` overrides the `year` column (sorting).
- Links (`packetsLink`): the organizers' Drive folder when it opens without signing in, else isobowl.com, scibowl.live or
  sbreader.org (`/sets/<slug>/`). All checked 2026-12-23. scibowl.live's "Moose" folder holds DAST 2021, so MOOSE uses sbreader.
  Many Drive links came from the public folder on scibowl.stanford.edu/tournaments. Hidden in the offline app.
- Still open: no year for BASIS Peoria, GWHS, MEHS, Walton, NOHO Scrim, DOE CSUB / CSUN Regionals; no link for the Carmel
  sets, Lexington 2016, Mitosisphere 2026, NASTI 2026, NOHO Scrim, Roundshare 2024, Blue Heron, Lake Sturgeon, June Yin,
  NOSB 1999 Practice, NOSB Practice 2017, NOSB Practice Set (asked the owner).
- A new set needs a line here (`tests/sets.test.js` fails without one; `['']` when nothing is known).

## DOE and practice banks

Owner, 2026-12-23: "import all the questions from sbreader.org ... all doe questions ... don't let the practice question
banks show up while in rooms/solo practice, only the question bank, unless explicitly toggled on. don't rate the
doe/practice bank questions just yet, and make unrated questions just show it without a rating".
- **DOE** (`data/doe-questions.csv`, in `bankFiles`, each marked `q.doe`): ~11k of them middle school. **Off by default** in
  solo and rooms (owner, 2026-12-23, asked whether to keep them on): Settings → Questions → **Department of Energy
  questions** (`filters.doe`), same rules as the practice banks below. Sets: `DOE Set 1`-`17` (13 and 14 are one set, `DOE Set 13-14`), `DOE MS Set 1`-`16`, `DOE MS Sample Rounds`, `DOE CSUB Regionals`,
  `DOE Regionals 2002`, `DOE CSUN Regionals`, `DOE LADWP Regionals 2023`, `DOE Subject Sets 1991`-`1993` (round = subject).
  Years are blank where the packets print none.
- **Practice banks** (`data/practice-questions.csv`, the competition's `practiceFiles`): `Practice: Mira Loma`, `Practice:
  scibowl.com`, `Practice: Stuyvesant Bank`, `Practice: ScibowlDB`; round = subject group, `num` counts within it, and a
  toss-up and bonus share a number only when the source pairs them. Each question is marked `practice` (`loadExtras`; see Speed and memory for when they're fetched). `matchesFilters` drops them
  unless `filters.practice` (Settings → Questions → **Practice question banks**, default off, solo and room host) or
  "Only my saved questions" (`extrasAllowed` in `js/questions.js`, both switches). While a switch is off, Settings lists
  facets without those questions (`playFacets` in `js/app.js`). Old settings that had one of their packets ticked get the
  switch on (`fill`, `EXTRA_SETS` in `js/settings.js`: names start `DOE ` / `Practice: `). Tests: `tests/practice-banks.test.js`. A new practice bank goes in this file with a `Practice: ` name.
- **Both are rated** (owner, 2026-12-24, like the tournament bank: 3 Haiku + Sonnet; ~47,800 questions, roughly a fifth of a week of the
  owner's plan, ~2 hours of running). Median DOE HS 1.3, DOE MS 0.9, practice ~1.5 (tournament HS 2.1). `averages` measures them
  against the tournament sets (`q.doe`/`q.practice` stay out of the yardstick), so those don't move.
- **Unrated questions show a gray NR**, "Not rated" on hover (owner, 2026-12-23; no model estimate on the site any more):
  `q.difficulty` is null once the ratings have loaded (`applyStored`; undefined before that = no badge), sets and rounds with none rated show NR too; left out by the Difficulty slider, last when sorting by difficulty. Now only new
  imports (every question in the banks was rated as of 2027-01-02).

## Visual bonuses

Questions that come with a picture. They live apart from the bank in `data/visual-bonuses.csv`
(the bank's columns plus `image`, a path like `data/visuals/<id>.webp`), listed in the SB
competition's `bankFiles` in `js/config.js`, so they load with the bank (`normalizeRow` keeps
`image`). Built 2026-11-11: 294 SB bonuses from 22 sets (160 from slide decks); 2026-11-16: 65 more
moved in from the bank with `--from-bank` (below), 359 in all; 2026-11-21: 27 added by hand (SMH 2026,
BASED, BASH, WSBT, SSBT, CLASH duality 21A/B; see Known issues), 386 in all (385 after FE!M DE8 B6 `k68epw`, a broken packet question, was removed); 2026-11-29: MIT 2026's 34 from its Round 14-16 slide decks, 419 in all; 2026-11-30: NASTI 2026's 6 (by hand), 425 in all; 2026-12-04: TOMB 2026's 12 (pictures downloaded from the `IMAGE:` links in its `.ibp` files), 437 in all; 2026-12-04: LOST2 2021's 42 (cut from its round 11-13 slide PDFs), 479 in all; 2026-12-06: LOST1 2020's 33 (same way: its Round 11-13 "Visual Bonuses" slide PDFs from scibowl.live, the "Bonus N" label blanked out), 512 in all; 2026-12-07: 66 with pictures from sbreader.org (SBL 2020 34, LOST3 2026 16, LOST3 MS 2026 16) and DASONI 2 DE9 `1cnd7vo` moved in from the bank, 579 in all; 2026-12-30: ISOBowl 2026's 10 and ISOBowl MS 2026's 5 (from the tournament's Google Slides, which have none for the HS DE8 #4 olivine bonus, kept as an ordinary one), 594 in all; 2027-01-01: SBL 2020 `rm1mdc` and LOST1 2020 `1vmp7le` moved in from the bank (pictures from sbreader.org), 596 in all, plus five LOST3 / LOST3 MS / SSBT ones from the review queue, 601 in all, plus 38 with drawn or found pictures (see Known issues), 639 in all; OSB has none yet
(`data/osb-visual-bonuses.csv` would be its file).
- Site: the picture shows above the question from the moment it starts (also in listen mode) and
  stays after the answer; click to zoom (`zoomImage`/`visualFigure` in `js/game-view.js`).
  The header and lead-in say "Visual bonus". Settings → Questions → **Visual bonuses** checkbox
  (`filters.visuals`, default on; `visualsAllowed` in `js/questions.js`); off also stops a
  toss-up from pairing with its visual bonus (`bonusFor` picks another bonus). Owner: visual
  bonuses get 30 seconds (`visualTime`, Timing and scoring; `bonusSeconds` in the engine, also
  the buzz window in mixed mode); after a buzz on one they get 14 seconds to answer (`visualAnswerTime`, owner
  2026-12-18; `answerSeconds` in the engine; other questions `answerTime` 7). Questions → **Visual bonuses only** is `typeMode: 'visual'`
  (ignores the checkbox; listed only when the bank has visual bonuses). Rooms: the host's
  setting; players load the picture from `meta.image`. Questions page: Type → Visual bonus.
- Building: `importer/visual_bonuses.py --sb ROOT [--only FOLDER]` (plus the first-batch zips and
  `PDFs/Edited` as paths, like review_queue). It reruns `review_queue.process` on each folder, takes
  the visual/image items and finds each picture: first a slide deck in the folder (`.pptx` named
  visual / VB): slides matched by their labels or speaker notes (packet numbers when they fit,
  else order within subject, else plain order; a stray slide goes to the round of its
  neighbours), drawn with LibreOffice without labels or repeated logos; else the packet itself:
  pictures/drawings between the previous answer and the next question (zones body, then before,
  then after), cut at 200 dpi. Frames, highlights and backgrounds that hold question text are
  ignored. Questions about a GIF, video or sound, and General Science ones, are left out. Rows of
  the sets read are replaced (IDs kept), others stay; subcategories are tagged with the whole
  bank as training data; found questions are removed from `review/queue.json` (their
  screenshots too). It writes `visual-report.html` (gitignored) to check pictures by eye: do.
- Not found: the public releases of SBST (Spring), SBSTWO, LOST3 (`.ibp`), NCB DE6 and a few
  others have no pictures at all; they stay in the review queue.
- Bank questions that point at a picture (the reader took them as ordinary questions): `--from-bank
  IDS` (a file of IDs, or `auto` = `points_at_picture`: "shown in the image", "the given diagram",
  "pictured below", "will be visual"; not optics images, solids "figure formed by...", "has been
  shown"). They're hidden from the reference bank so the reader finds them again, get their picture
  the same way, and move to the visual file with their ID and text as they were; nothing else in it
  changes. Check `visual-report.html`: a lone question can get a slide from another round's deck
  (Berkeley Fall 2023 R14 #16 `1adep69` got a Round 12 slide and was left in the bank).
- A question already in the visual file stays visual when its folder is read again and keeps its
  ID and text (Edit-tab fixes too); only its picture is cut again. Pictures from the packet stop at
  the ANSWER line; `W) ...` choice lines never count as labels of a picture (but some packets paste a
  screenshot with the choices in it: `10th46i` was cropped by hand, as were `1s5dart`, `1t5z3ra`,
  `1k23h4`, and a rerun of their folder would cut them again).
- `review_queue.Bank` counts the visual file as part of the bank, so imported visual bonuses
  don't come back into the queue.

## Difficulty

Owner, 2026-11-22 (v2, with a friend's feedback): one definitive meaning. A question's number d says roughly
the share f of teams at an average online invitational that would get it right more than half the time with
nobody else buzzing: **d = 5·log10(1/f)** (0 every team, 5 ≈ 1 in 10, 10 ≈ 1 in 100; owner chose 10× per 5
points, the first draft's 20× tapered too fast; no cap, over 10 only for a handful). Routine calculations
(every number's job obvious) rate low; no subject has a floor (owner removed the friend's "physics ≥ 1").
Rubric, anchors and the whole rating story: `importer/difficulty/RUBRIC.md`. SB mean ~2.7, median 2.5, 99th
percentile 6.7 (v4); MS ~1–1.5, OSB ~1.8. Rounds and sets get a mix-adjusted average (`averages`, `roundKey(set, round)`; owner, 2026-11-29): each
question counts as its rating minus the bank's mean for its subject × toss-up/bonus, plus the bank mean, so a set isn't
harder for having more bonuses (+0.63 on average, bonus share 30–50% by set) or more Earth and Space (`{raw: true}` also
gives the plain means). Plain, median, trimmed and share-of-teams averages rank sets almost the same (Spearman ≥ 0.99);
a round mean of ~46 questions is ±0.17, so close rounds are ties. Shown as **just the number in gold**, two decimals (`--gold`, `.diff`; no "Difficulty"
label). Hovering a number (tapping on touch) shows a custom card, not a `title` (owner, 2026-11-29):
band and "1 in N teams" with N = 10^(d/5) to one decimal (`formatOneIn`, `difficultyTip`), and for
sets/rounds the mix note; `installDifficultyTips` (one `.diff-tip` for the page, from `boot`) reads the badge's `data-d`/
`data-what`/`data-extra`; the word stays in the card and the aria-label.
- **Every question's rating is stored** in `data/difficulty.csv` (`id,d`, two decimals). **v3 (owner, 2026-11-22):
  Haiku alone**, 3 passes (`importer/difficulty/v2/batch_api.mjs`: `rate --all` → `status` → `collect` → `v2/api-v3/`
  → `export`); no raters, calibration, model or `combine.py` (v2 leftovers). A Haiku rating lands on ~0.5 steps, so
  (owner: numbers must be continuous, not means with the same endings) `export` stores 0.6 × the ratings' mean + 0.4 ×
  the share of teams Haiku wrote in the same answers, put on the rating scale (`SHARE_WEIGHT`; RUBRIC.md → v3).
  **Fine pass (owner, 2026-11-22):** `rate --fine` asked once more per question for a two-decimal rating with every
  number in a list different (the last digit orders close questions) → `api-v4/` (44,653 of 44,910). Haiku does use
  the digits then, but forcing them makes it noisier (Spearman with the v2 raters 0.744 vs ~0.765 for a v3 pass), so
  `export` mixes it in at `FINE_WEIGHT` 0.15 (best against the 7,079 rater questions: 0.804 → 0.805).
  (v3 alone: SB median 2.54, 99th percentile 6.35, max 9.09.) Anchors are rated too (tests allow ±2 of their published values). Details: RUBRIC.md → v3. `rateBank` (`js/app.js`)
  fetches it; `applyStored` sets `q.difficulty` on the questions it has.
  It's in sw.js DATA and the offline build. `tests/difficulty.test.js` fails if more than 1% of the tournament or OSB bank has no stored rating.
- **v4 (2026-11-24, what the site uses):** Haiku's errors were systematic (its passes agree at 0.95, with the v2
  raters at 0.80): easy answers behind research lead-ins rated high, routine math high, obscure names low. Now every
  question also has a rating from a stronger model, run on the owner's Claude subscription (owner: not the API):
  `importer/difficulty/v2/rate_cc.mjs` (`claude -p`, fresh call per 40 questions, hardest-rated first, `--limit`,
  `--wait` retries after a usage limit, `--hours` caps the run, skips questions any strong model rated) → `v2/api-v5/
  cc-<model>/`; `batch_api.mjs export` mixes it in at `STRONG_WEIGHT` 0.75 (Opus's rating over Sonnet's). Sonnet rated
  all 44,910, Opus 251. Against the 7,231 v2 rater ratings: Spearman 0.805 → 0.860, mean error 0.79 → 0.64 (weights
  0.6–0.8 all ~0.858). SB median 2.0, 99th percentile 6.6, max 11.5; OSB median 1.7 (2026-12-23). RUBRIC.md → v4. The API route
  is also there (`rate --strong`, `validate --model`). New imports (owner, 2026-11-29: all on the subscription, no API):
  `rate_cc.mjs --model haiku` (the 3 Haiku passes through `claude -p`, into `api-v3/` as `cc-haiku-*.txt`), then
  `rate_cc.mjs --model sonnet`, then `batch_api.mjs export` (4,000 questions take ~8 minutes with Haiku at `--parallel 24` and Sonnet at 4 side by side).
  **The versions are pinned** in `rate_cc.mjs` (`VERSION`): the plain name `sonnet` had moved to a newer version that rates the same
  questions 0.7 lower, so ~5,600 questions (2026-11-29/30, 12-23) came out ~0.3 too easy until they were redone on 2026-12-24. Before
  changing one, rate ~240 old questions with it and compare; the "hidden checks" bias a run prints should be about −0.4 (Sonnet) / −0.45 (Haiku).
  **Where it runs**: anywhere `claude -p` is signed in. Project threads' cloud containers aren't (2027-01-02), so there use the owner's computer by
  Remote Control, in a separate worktree; an ordinary cloud chat was signed in on 2026-12-24 (it did the ~47,800 DOE and practice ones). Try `claude -p` first.
  Long runs: `--ids FILE`, `--until TIME`, `--wait 3`; do blocks of ~4,000 and commit each (the cloud container sleeps when idle and
  kills the run). `claude -p --output-format stream-json --verbose` prints a `rate_limit_event` with the session and week used.
- **Difficulty grid (owner, 2026-11-24; replaced the 80-question blind rating page of 2026-11-22):** `rate.html`
  (unlinked, no password, noindex; not in sw.js) loads both banks and `data/difficulty.csv` and shows a grid: rows every
  0.25 of stored rating (`STEP`, 0.00 up to the highest bin), columns the subjects (SB 6, OSB 7; SB/OSB toggle), one random
  question per cell from that subject and bin (count of candidates shown), so rows should feel equally hard and columns
  should climb. ↻ re-picks a cell, a row, a column or everything (Randomize all); filters Level / Type / Format (visual
  bonuses aren't loaded); Show answers; click a question for the full text, answer, source and a note. People mark a
  question Easier / OK / Harder than its number; picks, filters and marks are kept in `pts.rate.v2`; Download gives
  `pts-difficulty-grid-<name>.json` (`marks`: id → v, d, subject, comp, note), sent to the owner. Ratings left in
  `pts.rate.v1` by the old page can still be downloaded from it.
- **Difficulty reports** ("should be harder"): re-rate the question by the rubric in
  `v2/api-v5/cc-opus/player-reports-<date>.txt` (`id rating`), then `batch_api.mjs export`; it counts as an Opus rating
  (0.75 of the number), so later exports keep it. Close as not changed when the bank's similar questions agree with the
  number (2026-11-30: hysteresis toss-ups all rate ~1.2–1.6).
- **New imports have no stored rating** and show NR (have Claude sort their subcategories in the same go, see Question banks). Rate them with `rate_cc.mjs --model haiku`, then `--model sonnet` (both on
  the owner's subscription), then `batch_api.mjs export` (v4 above; the API route `batch_api.mjs rate --all` also works). Never with
  parallel Claude Code raters again (owner: that used up a week's usage for 16% of the bank).
- Old fallback model (the site stopped using it 2026-12-23; importer tools and tests only): `js/difficulty.js` features (`FEATURES`, `featuresOf`): niche = words rare in everyday English
  (`js/english-words.js`) AND rare in the bank; answer niche, calculation size, MC/bonus/MS/stage, lists, parts,
  picture, subject, set-level means. `MODEL` is fitted by `importer/difficulty/fit.py` on the stored ratings
  (`features.mjs` → `fit.py [--write]`, labels = `data/difficulty.csv`; `--v2` the v2 ratings, `--hand` the old 444
  v1 ratings): held-out Spearman 0.61 (refit on the v4 numbers). Refit after a new export.
- AI signals, built 2026-11-21 (owner: no player data yet): a **model ladder** of local Ollama models
  (`ladder.mjs`, `ladder_fit.py` → `data/ai-difficulty.csv`, features `ai`/`aiMissing`) and **pairwise** judging
  (gemma3:12b failed validation: Spearman 0.35, mostly picks the first question). Unused: MODEL gives `ai` no weight,
  `usesAi()` is false, the CSV stays header-only. Experimental; see RUBRIC.md → AI signals.
- `rateBank` applies the stored ratings after load (`applyStored`; averages are measured against the main bank, so they
  don't move when the DOE rounds and practice banks arrive); `applyRatings` fills
  the Set/Round dropdowns ("MIT 2025 (950) · 4.81"), the Settings Packets list (`.diff-slot`), the Questions/Saved
  pages, the summary line ("MIT 2025 4.81 · Round 3 5.02") and the practice header. Practice shows it only after
  the reveal (`#q-diff`, `showDifficulty`), like the set/round/# line (owner: hidden while reading; `.qsource.later`,
  visibility only so the header doesn't move); rooms carry it on the revealed question. Tests: `tests/difficulty.test.js`.
- Questions page **Difficulty** range slider (`#db-diff`: two `input[type=range]` stacked on one track, only the thumbs
  take the pointer; `diffRange`/`drawDiffRange`/`setDiffScale` in `js/app.js`). Owner: drawn as a mini distribution, not
  a plain bar: `#db-diff-hist` columns per tenth of a point, the slider step (`drawDiffHist`, heights ∝ √count so the hard tail shows,
  counts of what the *other* filters leave; bars inside the range gold, hover title gives the count; kept short, 40px,
  the bars are decoration); disabled ("rating…") until the bank is
  rated, top = the bank's highest rating rounded up (min 10) and the top thumb there means no upper limit; thumbs
  can meet but not cross; the lower thumb is raised above the upper past the middle so both can be pulled apart at
  either end.

## Speed and memory

Owner, 2027-01-01: "optimize the entire site if possible to use less resources and run better". Measured on a 4x slowed
CPU and 20 Mbps: ready 7.1 → 3.8 s, page frozen 11.6 → 1.1 s in all (longest 3.7 → 0.36 s), memory 83 → 46 MB. Keep it so:
- **On demand** (`ensureExtras` / `addExtras` in `js/app.js`): the DOE file and the practice banks (45% of the questions) are fetched
  only when their switch is on, the Questions page opens, or Saved / Stats / "Only my saved" has a question the bank lacks.
  `res.extras` = `{doe, practice}`: null (not loaded), 'loading', or the count. `facets.offers` says which switches to show.
  Anything new that looks up any question by ID must cope with them missing or add its case to `ensureExtras`.
- **Bank reading** (`readRows` in `js/csv.js`): parsed in 10 ms slices while it downloads (`breathe` in `js/util.js`, not a timer: those
  crawl in hidden tabs); rows with non-ASCII text are decoded on their own, else the whole bank is kept at 2 bytes a letter.
  `shared` keeps one copy of each set / round / number.
- **Checker vocabulary**: built in idle time (`whenIdle`, `buildVocabulary(more)`), with a fast path for plain text (it was half of all
  startup work). `data/extra-words.txt` holds the words only the on-demand banks have, so rulings don't depend on what's
  loaded; rerun `node importer/extra_words.mjs` after changing those banks (a test allows 1% missing).
- **index.html** preloads the bank and lists every module as `modulepreload` (`tests/sw.test.js` checks the list against the imports);
  font and KaTeX stylesheets are `media="print"` until loaded, so a slow CDN doesn't blank the page.
- **Stats**: the parsed list is kept with its text, and a new result is appended to the text (`Stats.add`), not re-serialized.
- No per-frame layout: animate `transform`, not `height`.

## Subcategory filters

`filters.subcats` holds picked `"Subject|Subcategory"` keys (`subcatKey`). A subject with
subcategories picked gives only those (ticked or not); other ticked subjects stay whole; nothing
picked means everything (`subjectAllowed` in `js/questions.js`). `filters.subcatsV` is the list version they were saved
with (`SUBCATS_V`; `fill` in `js/settings.js` updates old picks). Settings shows them in a
collapsible group under Subjects; rooms carry them in the host's settings; the Questions page
has a Subcategory dropdown.

## Answer checker conventions

- Multiple choice is strict: letter, exact option text, or an equal number.
- Short answer is lenient: ACCEPT / DO NOT ACCEPT, optional words in parentheses, typos and
  plurals, numbers equal in value or more precise, select-all answers in any form, Roman
  numerals ↔ numbers, statements answered by name, the question's noun left off.
- A different number is never a typo, and a dropped minus sign is never a typo.
- Expressions with variables are compared by evaluating at made-up values (`sameExpression`):
  `1/4 omega` = `ω/4`; `w` can mean omega; case is folded only when the key doesn't depend
  on case; subscripts stay part of variable names. A mismatch against one alternate blocks
  fuzzy matching against that alternate only.
- Degree signs in LaTeX are understood (`60` = `$60^{\circ}$`).
- A key with LaTeX is also read as a player would type it (`typedForm` in `js/checker.js`: "$\frac{\pi}{3}$, $\pm 5$" → "π/3, ±5");
  those extra alternates (`spec.typed`) need the same + and - signs and never count as "number + unit". Brackets inside
  `$...$` are math, not a guide (`hideRoots`). `flatScripts` adds the caret-less form of charges, hybridizations and orbitals
  ("OH-", "SO42-", "sp3d2", "1s2 2s2"), only after `\text{...}` or an orbital, so 10^{3} never reads as 103. "2" isn't 2π (it used to be: π looked like a unit).
- On a question about an integral the constant of integration is optional both ways (`constantForms` in `js/checker.js`,
  report #70): "x ln x - x" for "x*ln(x) - x + C", "-ln(cos x) + C" for "-ln(cos(x))", unless the packet's DO NOT ACCEPT
  has the form without it (Lexington 2021 `cgfpgv`, `1s9za1m`). A function written against its variables reads as one
  ("xlnx" = x ln x, "sinx", "mgsintheta"; `symbolTokens` in `js/mathval.js`); ∛ is a cube root.
- A slash inside a phrase is "or" (`slashForms`, report #53): "Curie point/temperature" takes Curie point or Curie
  temperature, "back/reverse titration" either. A bare `X/Y` (ice/water, TOPEX/Poseidon, cranial/caudal) and anything with
  digits (units) stay whole: put its alternates in `accept`.
- Parentheses are optional text except right after a function (`FUNCTION_BEFORE`: ln, log, sqrt, sin...): "2R ln(3)" no
  longer takes "2R" (report #54). `check_answers.mjs` and dev.js build their answer forms with the same rule.
- A math answer has to be worked out (report #49): equal value isn't enough when the typed answer has more operations
  left than the key plus one (`mathSteps` in `js/mathval.js`; scientific notation counts as a number). "1/sqrt(1-49/25^2)"
  for 25/24 is rejected (reason `unsimplified`, judged `unsimplified: true`, the view says "not simplified");
  "1/2 sqrt 3" for √3/2, "50/48", decimals stay right. Expressions with variables aren't affected.
- "All but 3" / "everything except quasars" on a select-all list counts as the statements left (`allBut`, report #77), by number or name.
- "the" and "and" between words are optional ("kamacite taenite" = KAMACITE AND TAENITE); a key
  written as a number word ("Two") takes the digit.
- Questions in parts (most visual bonuses, ~115 bank bonuses): a key labeled `1) X; 2) Y`, `I) ...`,
  `1 – X`, `1: X` (labels 1, 2, 3... in order, the first at the start; "2.4", "2:1" and out-of-order
  matchings like "1. A 3. B 2. C" aren't parts) is split by `answerParts` (cached on the question,
  `_parts`). A key with no numbered parts can be lettered `A) X B) Y` / `A. X B. Y` / `A: X` (report #65, 17 keys;
  `KEY_LETTER`): parts labeled A, B, C (`meta.partLabels`, shown in the result line), the question sliced by its A./B.
  labels, and typed numbers tried as part labels only if that gets every part right ("1: A, 2: T" inside part B).
  An ACCEPT / DO NOT ACCEPT alternate written with a part's label ("A) N-SIMPLEX") goes to that part. Each part is checked on its own with `checkWhole`, against its slice of the question
  (`questionSlices`: statement lists, ordering) and the ACCEPT alternates most like it
  (`assignAccepts`); "X) TEXT" or a bare "W" part is strict multiple choice. The typed answer is
  split by the player's own labels ("1) h 2) m", "I. x II. y", skipped labels allowed), else by the
  cut points (; newline | , / "and" spaces) that get the most parts right (`checkParts`); all parts
  must be right. The result has `parts: [{label, given, correct}]`; the engine's judgment carries
  `parts` (booleans) and the view says "1 of 2 parts right: 1 ✓, 2 ✗". `metaOf` gives `parts: n`
  (no tap buttons then; the placeholder says "Answer all n parts"). `check_answers.mjs` and the dev
  page build full answers for these with `partAnswerForms`.
- A misspelled key word blocks the right spelling when that spelling is a word elsewhere in the bank (`isOtherTerm`:
  "Condenstate" rejected "condensate", report #64). 2026-12-07 sweep fixed ~35 such keys; rerun after big imports: for
  each rare answer word, put in a common bank word one edit away and see if the checker rejects it, then check by hand.
- When fixing a wrong ruling, add a test to `tests/checker.test.js` and re-run
  `check_answers.mjs` on both banks.

## Keep it uncluttered

Owner, 2027-01-02: "Declutter the entire site doing whatever you deem necessary and effective" (a friend: the text is too long). What was decided
then, for anything new too:
- No visible page titles (the tab says it): `h1.sr-only`. No sentence that explains a control: that goes in its `title` or in Help. No count twice.
- A control that does nothing right now is hidden, not grayed out. Practice's buttons go by `.controls[data-now]` (`idle` Start | `playing` all |
  `shown` Next | `bonus` Bonus, Skip; set in `js/game-view.js`). Lists with nothing in them hide (`.history`, "Who buzzed").
- Extras per question (Search Google, Share, Report) come from `moreActions(make, menu)` in `js/game-view.js`: small buttons in a row on big screens,
  one ⋯ menu on phones. Used by the answer in Practice and Read and by question cards.
- A dropdown says what it is in its first option ("All subjects"); its label is for screen readers. A page's buttons are one `.page-bar` at the top,
  rarely used ones (Export CSV, Reset stats, Remove all) are links.
- Features may move but don't disappear: check that before hiding something.

## Short wording

Owner, 2027-01-02: "use acronyms for long words when appropriate (like Qs for questions when selecting a set)". On menus, buttons, chips, counts
and summaries: Qs (`qs(n)` in `js/util.js`), MC / SA, HS / MS, DOE, wpm, subcats; TU on Stats; `SUBJECT_SHORT` in one-line lists. Put the full word in a
`title`, and a new short form in Help → About pts. Spelled out on purpose: page and tab names, sentences,
downloads, and the header of the question being read (it's what gets said out loud).

## Settings panel

The panel's heading is for screen readers; explanations are `title`s. Theme (Auto / Light / Dark, `themeRow`/`useTheme`) is at the end of Reading, in both
panels and a room player's summary. How many questions a chip has is in its `title`.
Owner, 2026-11-30 ("a long list you have to scroll"): `SettingsPanel.render` (`js/settings.js`) is four tabs, each short:
**Reading** (On screen / Read aloud segmented control, reading speed or voice + voice speed, subject-and-type lead-in,
sound effects), **Questions** (subjects + subcategories, type as radio chips, format and level side by side, visual
bonuses, missed / unheard / saved), **Packets** (order, All / Only these / All except + tick list, stages, specific rounds),
**Scoring** (times and points with units, Teams in rooms, "Back to the standard rules" = `compDefaults()` for `RULE_KEYS`).
Chip rows where none picked = all get an explicit **All** chip (`pickChips`). The open tab is kept in `pts.settingsTab.v1`
(arrow keys move between tabs). A sticky footer (`.settings-foot`) lists the active filters as pills (`active()`: tap opens
their tab, ✕ clears and re-renders) above the pool count (`setPoolCount`), and each tab shows how many it has on
(`.set-tab-n`). Help and the empty-state text refer to the tabs by name; keep them in step.

## Read page

Owner, 2027-01-02: "a question reading mode, where you can pick whether to read a specific packet or random, very similar to
all the features that are in the default question reading mode ... for people who want to read the questions out loud to
others in person". Tab **Read** (`#read`, `#view-read`), its own view; it doesn't use `GameEngine` (no buzzer or typed answers).
- `ReaderGame` (`js/reader-game.js`, no page code, `tests/reader.test.js`): `pick` {how: packet | random, set, round}; `played`
  entries {k, id, kind, of, marks: {side: {m: right | neg | wrong, p, give}}}. Scores are always summed from the marks (plus
  `side.adj`, set by hand), so any ruling can be changed later. One packet walks the whole list and leaves out the bonus of a
  toss-up nobody got (`wantsBonus`; "Read its bonus" overrides); bonuses whose toss-up isn't in the bank are read, as boss-ups.
- `Reader` (`js/reader.js`) draws it. Settings: a second `SettingsPanel` with `reader: true` (`#read-settings`; input IDs start
  `rset-`, since both panels are on the page), stored in `pts.readerSettings.v1` (synced; default type Toss-ups, then bonuses). The
  Packets tab shows only for Random (`onePacket`); filters apply to a packet too and the page says how many they leave out.
- **Subjects button** (owner, 2027-01-02: "only read specific subjects/subcategories ... when reading sets"; the filter worked on packets before, but only from
  the settings, which phones hide behind the menu button): `subjects()` in `js/reader.js` edits the same `filters.subjects` / `subcats` as Settings (`pickSubject`,
  `pickSubcat`, `pickedParts` in `js/reader-game.js`), counting what the packet or round has (`subjectCounts`). "Read Round N" skips rounds with nothing to read.
- The game (teams, scores, place) is kept per device in `pts.reader.v1` (`.osb`). Nothing goes to Stats; IDs read are in
  `pts.readIds.v1` and count as heard for "Skip questions I've already heard", here and in practice.
- **Boss-ups** (a player's feedback, 2027-01-02, so all of this list down to the eye button): a bonus nobody earned is read to everyone as a toss-up (toss-up points, negs, buzzing
  in live rooms). Its entry has `kind: 'tossup'` (`kindOf`, `isBoss`); only an earned bonus is `kind: 'bonus'`. "Boss-ups only" is `typeMode: 'bonus'`. Key U (B in live rooms).
- **Keep words on this page to a minimum**: no sentences explaining a state ("Nobody earned this bonus: anyone can answer." was the complaint). Details go in `title`s and Help.
- Questions read: a tag (`tagNode`: TU / B / BU + number), the text, then who did what in the order it was marked (`marksOf`, `actsNodes`: "A −4 → B 0"); a bonus sits under its
  toss-up (`groupRows`, by `of`). Live rooms' Who buzzed uses the same parts. Random questions are numbered as read (`e.n`).
- **Share list** copies `#list?set=&round=&s=` (or `ids=` for random; `js/list.js`), a page with just the questions and answers.
- The eye button (H) is `body.rd-focus`: no top bar, tabs, settings or packet choices; not remembered.
- One clock, labeled Timer: whichever is due, time to buzz or the bonus (in live rooms, after a buzz, to answer). Owner, 2027-01-02: no time-to-answer clock here (only live rooms have one); don't bring it back.
- Press a score to type a new one (`editScore`); hand changes are kept in `game.edits` so `timeline()` can give the score after every question.
- `.rd-dock` (scores, clocks, buttons) is sticky at the bottom on every screen size. On phones the packet choices fold into one line
  once reading (`.rd-pick.slim`), and the menu button opens its settings and list in the same sheet as Practice.

## Live rooms

Owner, 2027-01-02: "a live buzzing system that uses the rooms tab ... players to join using the same 5 letter code and the host to
both read questions, track buzzers, and manage the score ... history of who buzzed and a running total". Rooms → Start live room.
- **Host = the Read page**: `reader.setLive({host...})` gives `Reader` the room's own `ReaderGame` and adds `#rd-live` (who buzzed, rulings),
  `#rd-players` and `#rd-room`; `#read` goes to `#rooms` while hosting. `state.live` (`js/app.js`) is apart from `state.mode`, so Practice
  still works during one. Settings are the Read page's, plus `liveAnswer` and `autoClock` (`readerDefaults`).
- **Rules** in `LiveRoom` (`js/live-game.js`, no page code, `tests/live.test.js`): `why` nobody can buzz, `press` → `decide` (earliest press by
  the host's clock wins: `pressedAt`, `waitFor`), `mark`, `setSide` ('solo' = a team of one), `rows()` the history. `seq` goes up each time the
  buzzers start over, so a late buzz can't count for the next question. Before the first question buzzing is a test.
- **Messages**: `LiveHost.changed()` sends `{t:'live', state}` when the state changed and `{t:'rows'}` with only the rows that did; players
  draw from those (`buzzerOf`). A question's text and answer are sent only after the host has left it (`entry.shown`). `LiveHost` and `RoomHost`
  share `RoomServer` (`js/net.js`); the `welcome` says which kind of room it is.
- **Times** (owner): 5 s to buzz, **2 s to answer after a buzz**, 20 s a bonus; typed answers stay 7. The host starts each one; starting by
  itself on a buzz is a setting, off.
- **Host keys** (owner): Space = the clock that's due (after a buzz: to answer), Enter = next (the earned bonus if there is one), B = read the
  bonus, C / N / I = correct / neg / incorrect. Ours: X clear a buzz, O buzzers off/on, S skip the bonus, ← back. N is Next on the Read page only.
- A player whose connection drops rejoins by itself (`reconnect`); `pts.liveGame.v1` keeps the host's last room 12 hours ("Open it again", same code).
- **Chat** (owner, 2027-01-02: "implement a chat feature to the in person rooms"): the same `#chat-panel` as other rooms, moved into the live room's side column
  (`openLiveChat`/`closeChat` in `js/app.js`); `LiveRoom.say` keeps the last 50, sent again on every `welcome`, so a phone that dropped off misses nothing.
- In the dock only names and scores show (the per-team buttons are behind Rule by hand): the answer must stay in sight while ruling.

## Typewriter reading speed

On-screen (word-by-word) reading: Settings → Reading speed, 250–1000 wpm (owner's range;
`WPM_MIN`/`WPM_MAX`, default 260). `fill` in `js/settings.js` clamps saved values (`clampWpm`),
so old settings below 250 load as 250.

## Listen mode (speech)

- The question is only heard; text shows after. Spoken a sentence at a time at the Voice
  speed (`DEFAULT_RATE` 1.2); `CHOICE_PAUSE_MS` 400 between MC options. The lead-in ("Energy, Bonus,
  Short answer,") shares the first sentence. Each utterance starts after a gap (longer with online voices),
  so a sentence over `maxWords(rate)` (~10.5 s of speech, 24-40 words; Chrome's online voices cut off ~15 s
  ones) is cut by `cutLong` in `js/speech.js` at the most natural point (after a comma, before "which"/"that"/a
  preposition, never after "the"/"of"/"what"), pieces kept even. It used to be a hard cut at 30 words: the
  voice stopped after "of what" (report #19; ~6,500 questions had a sentence that long). A full stop after an
  abbreviation ("Dr.", "e.g.", "J.") doesn't end a sentence (`ABBREV`).
- **Respellings are off** (`CONFIG.respellings: false`): some voices spelled respellings out
  letter by letter, so printed pronunciation guides are skipped and words are said as
  written. The respelling code and `data/pronunciations.csv` stay; `dev.html` can turn it on
  to test. Don't turn it back on without the owner.
- `[READ: ...]` guides for math/formulas are read instead of the symbols; reader
  instructions ("[read slowly]") are not read. A square-bracket guide with no READ in front
  (~600 questions: "$\sqrt{3}$ [square root of three]", "r = sin(2θ) [r equals sine of 2 theta]", report #68) counts
  too when it says math (`SAYS_MATH` words) right after math. What it replaces (`spokenTokens` in `js/text.js`): the
  math run before it (`mathToken`; a lone "a"/"I" only if the guide says it; never a token an earlier guide already
  rewrote), started where the guide's first word fits (`guideStart`: "f(x) = $a^{x}$ [a to the x power]" keeps
  "f(x) ="; looks up to 8 short tokens back past "(mod", "Cu"); a guide of a word or two names just the first symbol
  ("γ = 5/3 [gamma]"); an equation in one token keeps its left side ("g(x) equals").
- Greek letters in plain text are said by name (`sayGreek`: θ → theta; some voices said "Greek small letter theta");
  after a number Ω is ohms and μ before a unit is micro ("2 Ω", "5 μF" → 2 ohms, 5 microfarads; also as separate
  tokens, and "1 Ω [ohm]" says it once).
- Degrees are read as degrees ("25 degrees Celsius", "naught" for ΔH°), ion charges as
  charges ("Fe 3 plus"), not "to the".
- Numbers the voice would guess at are given as words (`sayNumerals`, end of `spokenTokens` in `js/text.js`;
  report #23, owner heard "I, 2, 3" and "Topoisomerase VI" as "V"): list labels ("1)", "I)", "(2)", "II." at a line
  start / after a colon / continuing a list in the same style) → "one,", "two,"; II–XIX → "two"... ("XX" stays:
  chromosomes); a lone I/V/X only after a word that numbers it (`NUMBERED_BY`: Type, Class, Complex, Photosystem,
  Factor...) or as an oxidation state after an element ("copper (I)", "vanadium(V)"); "X)"/"V)" stay answer
  choices unless they follow IX)/IV); numbers inside an open bracket ("(1, 8)", "(3, 4, 12, 13)") aren't labels; a
  guide that repeats the number ("complex III [three]") is dropped. ~25k tokens in ~8k questions changed.
- The buzz timer starts when the voice's last sentence fires its `end` event (owner: exactly when
  the voice stops, never early; the old guess at when the last word would finish came too soon
  with voices that don't report word boundaries). A buzz on the last word isn't a neg.
- Rooms: the host picks one voice. A player without that voice gets their own voice sped up
  or slowed down to match the host's pace (learned pace in `pts.voicePace.v1`). When everyone
  has the same voice, no adjustment happens.
- Rooms, keeping voices in step (2026-11-28; top of the sync part of `js/speech.js`): `ClockSync` (`js/net.js`)
  maps the host's `performance.now()` to the player's from ping/pong (host answers with `now`; fastest of the last
  15 round trips); `RoomClient` converts host times in events (`toLocalTimes`: `speakAt`, `said.start`). The engine
  puts `speakAt` (now + `speechLead`: half the slowest round trip + 250 ms, 300–900) and `minGap` on question /
  resume / resumed; every device calls speak() its voice's learned start-up lag early (`voiceLag`/`recordLag`,
  stored with the pace) so the first words come out together. The host's view reports each sentence start
  (`onSentence` → `engine.listenSaid` → `said` {from, start, gap, lag}); a player (`follow`) starts its next sentence
  when the host's will (`followTarget`: host's start + its own duration of that sentence + pause + host's gap),
  waits if early, and if late speaks the sentence up to `CATCH_UP` (6%) faster (`catchUpRate`). Players send their
  voice's lag (`{t:'lag'}`); the host leaves at least the slowest one between sentences (`minGap`, ≤ `MAX_GAP` 400 ms),
  else a slow starter could never catch the next sentence. Sentences are cut at the host's rate (`baseRate`) so both
  sides have the same ones. A buzz sends the player's own position (`at`); the engine uses it (within 12 words back /
  3 ahead of the host's) for neg / frac. Simulated in `tests/speech-sync.test.js` (two speech.js instances; its fake voices
  run on timers, so limits allow for Windows' 15.6 ms timer ticks: two ticks of drift, sentences long enough to catch up); a
  `?net=local` room with a fake voice in Playwright measured 6–15 ms between host and player sentence starts.

## Rooms

- WebRTC via the public PeerJS broker (`peerPrefix` `pts-scibowl-`); the host's browser runs
  the game. `?net=local` tests rooms in two tabs of one browser.
- School Wi-Fi, Cloudflare WARP and managed Chromebooks block direct connections, so rooms
  use a relay: Metered TURN servers in `CONFIG.iceServers` (committed by the owner; leave
  them). With a site relay, PeerJS's own TURN servers are skipped. A blocked connection shows
  a clear "couldn't connect to the host" message instead of "No room found".
- dev.html's Network tab tests which connection types work on a device.
- A player's buzz opens their answer box at once (`buzzAhead` in `js/game-view.js`, `pendingBuzz`), before the host's
  `buzz` event comes back, so typing doesn't wait a round trip and a phone's keyboard opens on the tap itself; the host's
  `buzz` keeps what's typed, someone else's buzz (or 5 s with no answer, a pause, the reveal) closes it again.
- The host's tab can be in the background: the engine's timers are `later`/`cancel` (`js/util.js`), which run in a small
  blob Worker once it has answered a ping (hidden tabs run page timers at most once a second, so on-screen reading crawled
  at a word a second); and on-screen reading is timed by the clock (`engine.due`, `tick`), so a late timer catches up.
- Wrong answers stay up: the status line is overwritten by the next buzz, so `#tried` under it lists
  every wrong, non-voided answer on the current question ("Wrong answers: Bob: “x” neg"), rebuilt from
  `judgments` by `drawTried` (`js/game-view.js`) on judged/reveal/override, cleared on the next
  question. Rooms only (solo ends the toss-up on a wrong answer).

## Online badge

`worker/presence` is a Cloudflare Worker + SQLite Durable Object with hibernating WebSockets
(auto-response ping/pong, so idle tabs cost nothing). Deployed by the owner at
`wss://pts-presence.albertsonseinstein.workers.dev/online` (`CONFIG.presenceUrl`), allowed
origin `https://lightningale23.github.io`. Tabs disconnect after 5 minutes hidden.
The badge counts people (`groupPeople` in `worker/presence/src/visitors.js`; owner, 2027-01-01: "most of these are from my
phone"): sockets sharing a device ID (`pts.deviceId.v1`, random per browser), an account (a hash of its ID) or a network
(IPv4 address, or IPv6 /64) are one person, so a school still counts as one. `presenceIds` in `js/presence.js` sends the two IDs
as `?d=&a=`. Addresses of iCloud Private Relay / WARP (`RELAY_ASNS`) change on every connection, so they only count for
pages too old to send a device ID. An iPhone freezes a page without closing its socket, so sockets with no ping for `STALE_MS`
(2.5 min) are marked `gone` and closed (`dropDead`, on every connection and by an alarm while anyone is on). The Durable Object
only sends the count when it changes (a new tab always gets it).
**Online tab** (owner, 2026-11-21): when a tab connects, the outer Worker copies its IP
(`CF-Connecting-IP`) and Cloudflare's city/region/country onto the request (`x-pts-*` headers,
overwritten so visitors can't fake them), and the Durable Object keeps them plus a browser label as
that WebSocket's attachment (`worker/presence/src/visitors.js`, tests in `tests/visitors.test.js`).
`POST /dev/online` (signed-in dev session only) returns them grouped by person for dev.html → Online
(the asking browser's own entry marked You).
Nothing about visitors is written to storage or logged; it lives only on the open socket and is gone
when the tab closes. Help → About says so; keep that line accurate if this changes. The same Worker takes question
reports at `/report` (see Question reports) and the dev page password at `/dev/*` (see dev.html). It deploys itself:
Cloudflare Workers Builds (root `worker/presence`, watch path `worker/presence/*`, `npx wrangler deploy`) runs on
pushes to `main` that touch it; the "Workers Builds: pts-presence" check on GitHub is that build. **Previews Base →
"Builds for Preview branches" stays off** (owner, 2026-11-24): `npx wrangler preview` needs a `previews` block and
Durable Object setup this Worker doesn't have, so it failed on every push and turned the check red.
Secrets (`GITHUB_TOKEN`, `DEV_PASSWORD`) are set by the owner in Cloudflare and survive deploys.

## Accounts

Owner, 2027-01-01: "an account system, where someone can sign in to the same account on multiple devices and have
everything synced. also include google sign in if possible". Optional; the site works the same without one.
- **Server** (`worker/presence/src/accounts.js`, same Worker as the badge, `/account/*`; `CONFIG.accountApi`, blank = off): two
  Durable Object classes, `AccountDirectory` (one: username / Google ID → account) and `AccountData` (one per account:
  PBKDF2 600k password hash, recovery code hash, devices, data). No new service or secret. Username + password, no email: a
  **recovery code** shown once is the way back in (no mail service). No IPs stored; wrong passwords: 20 per account per 15 min.
- **Google**: OpenID Connect redirect (`response_type=id_token`, comes back in the `#`; `takeGoogleReturn` runs before the first
  `route()`), no Google script or pop-up (they fail in iPhone home-screen apps). Needs only `GOOGLE_CLIENT_ID` in
  `worker/presence/wrangler.toml` (not a secret, fine to commit; README there has the steps); blank = no Google button. On since 2027-01-01. The
  redirect address is exactly `https://lightningale23.github.io/pts/`. Scope `openid email profile` (profile only for the picture).
- **Signing up always asks for a username**, with Google too (owner, 2027-01-01); the server refuses `create` without one. Accounts
  made with Google before that may have none and aren't asked (owner: "when signing up", not when signing in).
- **Sync** (`js/sync.js`): entries `s:<rid>` results, `b:<qid>` saved questions (null = removed), `k:<storage key>` settings
  (`SYNCED_KEYS`); newest change wins. localStorage stays the site's storage; `changes` (`js/util.js`) says what changed, `dirty`
  in `pts.account.v1` holds what's unsent, sends are batched 2.5 s, other devices hear over a WebSocket (`/account/live`).
  Resetting stats sends `k:stats.cleared`. **A new setting that should follow people goes in `SYNCED_KEYS` and must be saved with
  `store.set`** (not localStorage directly); `onSynced` in `js/app.js` applies it to the open page. Not synced: `voiceURI` (stripped;
  voices differ by device), voicePace, the open settings tab, dev pages.
- The server keeps many entries per row (a day's results, 1/16 of saved questions) because the free plan allows 100k rows written
  a day, shared with the badge: don't go to a row per result. Requests are `text/plain` to skip the CORS preflight.
- First sign-in joins the device's data to the account; if the account has data it asks (`mustAsk`). "Add" keeps the
  device's saved questions even if the account took one off earlier (`join`); results from before the account's last stats reset are
  not brought back. "Sign out and clear this
  device" is for shared computers. Update `privacy.html` and Help → Accounts when what's kept changes.
- **Profile pictures** (owner, 2027-01-01: "enable photos/gifs for profile pictures, and make sure other players can also see them
  when in rooms"): `worker/presence/src/pictures.js` takes only JPEG and GIF (checked by their bytes, ≤ 1.9 MB, ≤ 1024 px, 20 changes
  a day), each in an `AccountData` object of its own named `pic:<random ID>`; public at `/account/pic/<ID>`, cached a day. The page
  redraws photos as 256 px JPEGs (drops EXIF) and shrinks GIFs with `ImageDecoder` + `encodeGif`; browsers without `ImageDecoder`
  send a GIF as it is, if it's small enough. Rooms pass only the ID (`cleanPic`), never an address. Tap a picture in the scoreboard: bigger, hide
  (`pts.hiddenPics.v1`), or, as host, remove for everyone (`RoomHost.removePicture`). dev.html → Online → Take down a profile picture.
- No pictures in the chat of any room (owner, 2027-01-02); they stay in the player list and on buzzes.
- **Google picture by default** (owner, 2027-01-01): `firstPicture` in `accounts.js` copies it (the Worker fetches it, `googlePicture`: only
  `*.googleusercontent.com`, as a 256 px JPEG through the address's `-rj`) at sign-up (checkbox, on), or at a Google sign-in / connect for an account that
  never had a picture; the page then says so. `acct.pic`: undefined = never had one, `''` = removed or turned down, so it never comes back by itself.
- **Rooms**: a signed-in player sends `key` = hash(account ID + room code) (`roomKey`) to the host only; joining with the key of a player who
  has left takes over that player (`welcome.you` is the ID to use), score included. Both still connected = two players.
- **Reports**: `pts.myReports.v1` keeps what was reported with its issue number; the Account page looks up the issues (public GitHub
  API, kept 10 min). "Put my username on it" (off by default) sends the sign-in to `/report`, which asks the account for the
  username and writes `from`; the sign-in never goes into the issue.
- Tests: `tests/picture.test.js`, `tests/gif.test.js`, `tests/accounts.test.js`, `tests/sync.test.js` (server code in-process, `tests/account-server.js`). To try it for real:
  `npx wrangler dev --port 8787` in `worker/presence` and point `accountApi` at `http://localhost:8787/account`.

## Question reports

Players press **Report** on a question (after the answer, in the session history, on the
Questions and Saved pages), pick what's wrong and can add details. `js/report.js` posts it to
`CONFIG.reportApi` (`/report` on the presence Worker, `worker/presence/src/report.js`), which opens
a GitHub issue on this repo labeled `question-report`, titled `Question <id>: <problem> (<set> R<round> #<num>)`;
another report on a question with an open issue becomes a comment on it. The Worker needs the
owner's `GITHUB_TOKEN` secret (fine-grained, Issues read/write on pts; see the Worker README); if
it can't send, the form offers a prefilled GitHub "new issue" link instead. Reported IDs are kept
in `pts.reported.v1` so the button says "Reported ✓".

Finding a question by ID: cards on the Questions and Saved pages and session-history entries show `ID <id>`
(`.qid`, before a card's buttons, or after Report in history; with a mouse only while hovering the question, always on touch screens; on phones a card's is in its ⋯ menu). A Questions-page search that is just an ID ("1qy21vz", "ID 1qy21vz", "#1qy21vz";
`questionForSearch` in `js/questions.js`) shows that one question and ignores the other filters; an
ID-looking search with no match (`looksLikeId`) says so and points to the other competition.
`#questions?id=<id>` (with `?comp=osb` before the `#` for OSB) opens the page searched for it, scrolled to the card
(`db.focus`). **Share** (owner, 2026-12-05; `shareButton` in `js/game-view.js`, next to every Report button) copies that
link (`questionLink` in `js/report.js`, always with `?comp=sb|osb`); clipboard API, else `execCommand('copy')`, else a
`prompt`; hidden in the offline app. `switchComp` drops a `?comp=` from the URL, or a shared link's comp would win again
on reload and in reports.
Clicking a card's "Set, Round, #num" on the Questions page (`sourceLink`/`showInRound` in `js/app.js`) clears the
filters, picks that set and round, and opens the page holding that question (outlined, `.focused`). **Sort by** (`#db-sort`,
`sortQuestions` in `js/app.js`: packet order newest first / oldest first / A–Z, or mixed: easiest, hardest, subject; ties keep packet order).
Packet order (`packetOrder`, the bank sorted once; searches filter that list, so results need no sorting) = `orderPackets` (`js/sets.js`; owner, 2027-01-02, it used to be import order, which looked random: tournaments newest first, undated ones after them, then DOE, then practice banks), each set by `comparePacketOrder`
(`js/rounds.js`): rounds by `compareRounds` (stage, then RR / numbered / elimination with wildcards first / quarterfinals,
semifinals, finals, championship, tiebreakers / other, then the label's numbers or date ("Aug 11 · Blair"); Swiss after RR; a seeding round after the RR rounds),
then number, toss-up before bonus, so visual bonuses sit in their place. The Round dropdown (`setRounds`) and practice's
packet order use the same comparator (owner, 2026-11-30: "Finals" sorted as text came before "Semifinals") with a ⇅ button
(`#db-sort-next`) that steps to the next option (Shift: previous). Owner removed the Questions page's "Saved only" box
(saved questions are on the Saved page).

dev.html → **Reports** tab: every `question-report` issue (open, closed or all; filter by problem, bank, search; sort
newest / oldest / most reports / set order), each with its reports (comment, the player's answer and "Checker now:
accepted/rejected" against the current bank), comments on the issue, and the question as the bank has it now (marked when
its text or answer changed since the report). Buttons: Edit, Question tab, try the players' answers in the checker,
GitHub; Close: fixed / Close: not changed (optional comment) / Reopen use the Review tab's token, which then needs
Issues: Read and write. Reads use the public API (the token when there is one, for the rate limit); the tab label shows the open count.

When the owner says "check the reports" / "fix the issues":
- List them: `gh api 'repos/lightningale23/pts/issues?labels=question-report&state=open&per_page=100'`
  (REST only; GraphQL is blocked here). Each issue body and comment ends in a ```json block:
  `id`, `comp` (sb/osb → `data/questions.csv` / `data/osb-questions.csv`, or `data/visual-bonuses.csv`
  when `q.image` is set), `reason` (answer, ruling, text, math, choices, picture, category, other),
  `comment`, `given` (the player's answer), `ruled` and, for category, `want` {subject, subcategory} (where the player says it
  belongs, if they picked; "Use it" on the Edit tab fills it in), plus the question as the player saw it.
  Read the comments too: `gh api repos/lightningale23/pts/issues/N/comments`.
- Find the row by `id`, fix it in place with the csv module (never change the id). `ruling`
  reports are usually an `accept` alternate or a checker fix (add a test, see Answer checker
  conventions). A wrong key: fix it, keeping `packet answer: ...; why: ...` (see Question banks). Check the fix
  against the packet when the report is unclear. When a report shows a kind of problem, look for it in all three
  banks and fix the others too (owner, 2026-11-24).
- Text format checks found that way (2026-11-24): in multi-line questions in parts, every list item, part label
  (`I)`/`II)`, `1)`, `Part B -`, `B.`) and MC choice block starts its own line; "the following four ..." matches the
  number of items listed (`listLabels`; 2026-11-30 fixed ~30, most said four with three listed) (a list's last item or choice Z) used to
  run into "Answer the following..." or the next part); a newline in the middle of a sentence ("found in⏎cyanobacteria",
  "(1,⏎6)") is a broken line. Rerun after big imports (visual bonuses from slide decks had most of them).
- Commit with `Closes #N` for each fixed issue (pushing to `main` closes them) and a `Changelog:`
  line. Reports that are wrong or can't be fixed: close with a short comment saying why
  (`gh api -X POST .../issues/N/comments -f body=...`, then `gh api -X PATCH .../issues/N -f state=closed -f state_reason=not_planned`).
- Then tell the owner what was fixed and what was closed without a change.
- 2026-11-15 sweep after reports: short answers whose last four lines were W)–Z) with a letter answer became
  Multiple Choice (244; multi-part ones and a few whose key didn't match an option stay), and answers ending in
  the next question's header ("Halftime", "Visual Bonus", "[YL] LONG BONUS" → `writer: YL`, "TOSS-UP---") were
  trimmed (68). Check for these again after big imports.
- 2026-11-21 format sweep of all three banks (~700 rows): writer/category tags after answers (`[SY] cell bio`,
  `<spencerd> [Calc II]`, `[LW] [Quantum] Visual`, "BUMS Special", "End of packet", "ESTIMATION") → `writer: XX` /
  `note: ...` in notes; MC answers set to `L) <option text>` (read guides dropped) wherever the key's text differed,
  the old key kept as `packet answer: ...` when the letter changed (35 had the wrong letter, decided by the science);
  NSBA1/NSBA2/MOSFET 2021 power marks (`*`, `**`) removed from text and choices; Packets 2026 / Prometheus 2022
  choices Excel had turned into dates or serials (`2025-03-04 00:00:00`, `44861`) rebuilt as fractions; choices a
  packet printed twice rewritten to the missing combination (noted); inline ACCEPT / DO NOT ACCEPT moved to fields;
  same-round import duplicates removed (`-2` IDs and others). Not errors: CLASH #21A/B bonuses, OSB toss-up/bonus
  subjects not matching (NOSB 2018, Blue Heron and June Yin pair them that way), packet subject labels like
  ICSBT1 DE6 T22 "Physics" for a CS question. 2026-12-20 (report #69): sub/superscripts the PDF cut off their base
  (`$^{0}$ $^{1}$ a $_{n+2}$`, a math chunk that is only `$_{...}$`/`$^{...}$` after a space, not an isotope like
  `$^{13}$C`) and LOST1 2020's joke footnotes ("$^{2}$ Gideon is...") were fixed in ~30 rows, from sbreader.org's text
  where it had them. Rerun after big imports: MC answer text vs option, `\[[A-Z]{2,3}\]`
  at the end of answers, `\d{4}-\d\d-\d\d 00:00:00` in xlsx-read sets, `*` at the end of choices. 2026-12-27 (report #74): lost square roots (`2 119` = 2√119: an answer or choice that is just two numbers with a space, not a list) and choices
  still in a short answer's last four lines under wrong letters (`W) X) X) Z)`), ~40 rows. BASIS Peoria DE9 `xyvvgb` has no right choice as printed (key x^3).
  2027-01-01 (reports #75-#84): powers flattened into the number (`32022` = 3^{2022}; compare with the read guide), `❑` or "If," where an
  equation was, answers that are only "−". NWI 2024's PDFs print some equations as pictures, which the reader drops (`14obnvv`, restored): look at the page.
  95 math questions without calculus (binomial coefficients, asymptotes, tangent of 60°, conics) left the Calculus subcategory. Also raw `\ce{`, `\readas{`, `\pron{` (2026-11-30: 23 NSBA4 / Packets 2026 rows; formulas →
  `$\text{...}$`, guides → `[READ: ...]`).

## Packets, rounds and packet order

- Settings → **Packets**: a select (`filters.setMode` all | only | except) and a tick list; "Only these" ticks are
  `filters.sets`, "All except these" ticks `filters.notSets`, kept apart so switching keeps both. Settings saved before
  the choice (no `setMode`) mean "only" when `sets` lists any (`packetMode` in `js/questions.js`); "only" with nothing
  ticked = all. Tick all / Untick all act on the packets the filter box shows.
- Rounds → **Specific rounds** (collapsible, like subcategories): groups per packet (those the Packets choice reads, plus
  any with picks; facets `rounds`: Map set → [[round, n]] in `compareRounds` order), chips filled when a group opens.
  `filters.rounds` holds `"Set|Round"` keys (`roundPickKey`). `packetAllowed`: a packet with rounds picked gives only
  those (whatever the stage chips or Packets say); other packets stay whole (within the stage chips) only when ticked
  under "Only these", otherwise picking rounds means just those rounds.
- Packet order + **Toss-ups, then bonuses** (owner, 2026-11-30: "it only reads the toss-ups"): a toss-up nobody earned is
  still followed by the packet's bonus (`QuestionSource.openBonus`, `engine.queueOpenBonus` on reveal and override),
  open to everyone, for no points and not in the bonus tally (`open` on the question event and judgments). Skip while
  reading goes on to that bonus; Skip once the answer shows skips it. Random order keeps the real-round rule.

## Downloading questions

Owner, 2026-12-06 ("download your saved/previous questions as pdf/other file formats"): **Download** on the Saved page,
`#history-download` next to This session's Clear, and Stats → **Download questions** (`downloadPast`/`pastItems` in
`js/app.js`: latest try of each question played in this competition, oldest first; Today / past 7 days / last 100 /
everything, plus "Only ones I missed" = `MISSED` incorrect, neg, dead, gaveup). `openExport({title, sets, file, mine})`
in `js/export.js` is the dialog (file type and answer chips; last choices in `pts.export.v1`). Items are `{q, given,
result, points}`; session items come from `li._entry` on the history entries (`sessionItems`, so Clear and the 80 cap
apply). Formats, all built in the browser, no library, work offline:
- **PDF**: `toHtml` into `#print-root`, `body.printing` + `@media print` (css "Printing") hide the rest, `window.print()`;
  the document title is the suggested file name. Printing the page itself (no pop-up or iframe) so phones and KaTeX work.
- **Word**: `toDocx` writes the OOXML by hand and `zip` stores it uncompressed (`crc32`); visual bonus pictures are
  converted to PNG by canvas (`pngOf`) and embedded, else a `[Picture: url]` line. Math is `plainText` (√2, x^2).
- **Text**, **CSV** (BOM for Excel; Your answer / Result columns only when something was answered), **Flashcards**
  (`question<TAB>answer` per line, for Quizlet / Anki).
Answers: under each question, an answer key at the end (page break), or left out; "Your answer" stays with the question.
Tests: `tests/export.test.js` (reads the zip back and checks CRCs).

## Give up

Practice controls: Next, **Give up** (`G`, `#btn-giveup`), Skip, Pause. Give up (`engine.giveUp`) reveals the
answer with outcome `gaveup` and stays on the question until Next (Skip reveals and moves on at once). Stats record it
as `dead` (not buzzed); the session history says "Gave up". Host only in rooms, like Skip. On phones the four buttons
are one row (`.controls` grid of 4). The button is `hidden` in index.html and shown by `clear()` (made by GameView if the
page lacks it), so a new page with an old cached script never shows a dead button (an iPhone report right after release).

Stars (`.star-btn`) are `inline-flex` with a zero-width character (`::before`) so they have a text baseline and sit
centered on the text in baseline-aligned rows (practice header, Questions/Saved cards).

## Multiple choice on touch screens

On a device with a touch screen (`any-pointer: coarse`), a multiple-choice question you can answer
shows W X Y Z buttons under the answer box (`#mc-buttons`, `useButtons` in `js/game-view.js`);
tapping one submits that letter (placeholder "Tap a letter"). When touch is the main input (`pointer: coarse`, phones and
iPads) the answer box isn't focused, so the keyboard doesn't cover the buttons. Typing still works.

## Touch shortcuts

Owner, 2026-12-04 ("mobile shortcuts, like double tap to go to next question"): on `#stage`, touch only
(`installGestures` in `js/gestures.js`, wired at the keyboard handlers in `js/app.js`): double tap → Next/Start,
swipe left → Skip (Next once the answer shows), swipe right → Give up, two-finger tap → Pause/resume. Skip, Give up and
Pause are host-only in rooms, like the keys. Ignored while the answer box has focus, a dialog or panel is open, or the
touch starts on `OWN_USE` (the dock, buttons, links, the picture, scrolling math) or within 24px of the screen's sides
(browser back swipes). A `.gesture-flash` label says what happened. `.stage` has `touch-action: manipulation` on touch
screens (no double-tap zoom). The recognizer is pure (`recognizer()`, tests in `tests/gestures.test.js`). Device-wide
toggle `pts.gestures.v1` (default on): Settings → Reading → Touch shortcuts (and the room player's settings), only on
touch screens (`gestureCheck` in `js/settings.js`). Help → Touch shortcuts lists them.

## Tap the answer box to buzz

The answer box is disabled until you buzz, and disabled inputs get no taps, so a clear button
(`#answer-tap`, shown by CSS only while `#answer` is disabled) covers it and calls `pressBuzz`
(works for every pointer, not just touch). On phones (`pointer: coarse`) the placeholder says
"Tap here to buzz" instead of "Press space to buzz". In solo the buzz is synchronous, so the
keyboard opens on the same tap for short answers.

## Phones and small screens

Owner asked (2026-11-22) for consistent locations on phones and a top bar that doesn't wrap. CSS at the end of
`css/style.css` ("Small screens"):
- ≤ 1000px: tighter top bar (tab padding, no "online" word) so everything fits on one line.
- ≤ 820px (phones, iPad portrait): `.tabs` becomes a fixed bottom tab bar (icons `.tab-icon` in each tab in
  `index.html`, labels `.tab-label`; the Saved count is `.tab-count`, "(3)" on desktop, a badge on phones, set by
  `drawSavedCount` in `js/app.js`); the top bar is one row (wordmark, badges, SB/OSB, theme). Hidden while a text box
  has focus on touch screens (keyboard open), and until the tap that ends the typing is over (`body.tap-hold`, `js/app.js`): the bar
  used to come up under the finger, so a button low on the screen (Join room) missed its first tap (2027-01-01). `body` gets bottom padding; safe areas via `viewport-fit=cover` + `env()`.
- Practice: `#dock` wraps `.buzz-row` and `.controls` (`display: contents` on desktop, where `order` keeps question,
  buzzer, answer, buttons). On phones the stage fills the screen, the reveal sits right under the question, and the dock
  is `position: sticky` at the bottom (above the tab bar), so the buzzer and Next/Give up/Skip/Pause are in the same place for
  every question. `revealIntoView`/`stageIntoView` in `js/game-view.js` scroll the answer / the new question into sight
  (only when the dock is sticky). Landscape phones (height ≤ 500px) don't pin it.
- Text boxes are at least 16px on phones, or an iPhone zooms the page in when one is tapped.
- Key hints (`kbd`) in buttons are hidden on touch screens; `.keys-only`/`.touch-only` spans pick "Press N" vs "Tap".
- Questions page (owner, 2027-01-02: "make a compact version of the question viewer for mobile devices"): only the search box and a **Filters**
  button (`#db-more`, with how many are on) show; it opens the filters, a two-column grid (`#db-filters.open`). Page buttons and Per page
  are below the results only, on every screen size. Changing tabs scrolls to the top (`route`).
- Question cards (Questions and Saved pages; owner, 2026-11-23: "standardize"): the header is `.head` (subject,
  subcategory) and `.where` (type, source), `display: contents` on big screens, where the header is always one line and the ID, Read this one,
  Search Google, Share and Report are small buttons at the right end of the Show answer line (owner, 2027-01-02: less height, and the header shouldn't wrap). On phones
  `.db-item` is a grid placed by `order`: subject, subcategory … difficulty ★ / type, source / question… / Show answer … ⋯. Everything else (Read this one,
  Search Google, Share, Report, Packets, the ID) is in the ⋯ menu (`cardFoot` in `js/app.js`, `moreActions`; owner, 2027-01-02: the buttons made it
  clunky, don't put them back on the card). `cardActions` is the one list of buttons for both.
- Panel instead of scrolling (owner, 2026-11-23: "don't let the question tab scroll to the settings"): on phones the
  page ends with the stage. Settings, This session (`.history`) and, in rooms, Players and Chat are `display: none` and
  open one at a time in a panel over the bottom of the screen from the top bar's menu button (`#menu-btn`, only on the
  game). `setSheet(name)` in `js/app.js` sets `body[data-sheet]` (settings | history | players | chat) and the CSS
  shows that panel fixed under `#sheet-head` (its tabs; Players/Chat tabs `data-room`, shown by `showRoomTabs`), over
  `#sheet-backdrop`; ✕, the backdrop, Esc or changing tabs close it. The panels' own headings are hidden there.
- Phone heights come from `--app-h` (`innerHeight`) and `--topbar-h` (measured), set by `measureScreen` in `js/app.js` on
  load/resize: iOS home-screen apps count the status bar in `100vh`/`100svh`, so `body`'s min-height and the stage's
  made the page scroll by ~60px (owner's iPhone, 2026-11-23). Don't size phone layout with vh/svh.
- Rooms on phones: the room bar is one line down to 320px (`.room-label`/`.room-role` hidden, buttons' short labels
  `.s` instead of `.l`); the stage is 64px shorter so the room bar stays on screen. The room bar's Chat button opens the
  panel on Chat (`setChatOpen`); `.chat-badge` (there and on the Chat tab) and `.menu-badge` count messages from others
  while the chat is closed (`chatUnread`), and the menu button opens on Chat when there are some. A player (only Next)
  gets the score beside Next; everyone else sees it there once the answer shows.
- Listen-mode notes (voice off, no read-aloud, another voice than the host's) are one small line `#q-note` (`note()` in
  `js/game-view.js`), not the status line under the buzzer. A room player whose device can't play the voice follows the
  host's: the engine sends `spoken` {at} whenever `listenAt` moves (`on_spoken`, `following`), the ghost holds the space,
  and the rest shows at `readEnd`. Solo and the host still get the whole question at once.
- Rooms can be tried here with `?net=local` (two pages of one Playwright context); real rooms need PeerJS's CDN, which the
  cloud container blocks.

## Top bar

Owner, 2027-01-02: "move the help and stats page somewhere else (stats can be shown while viewing account) so the bar isn't cluttered".
Five tabs: Practice, Read, Rooms, Questions, Saved; don't add Stats or Help back. The person button (`#account-btn`) opens `#stats`,
signed in or not (`#account` when the server signed the device out); `#me-tabs` (Stats | Account, "Sign in" when signed out) sits above
both pages, which keep their own routes. Help is the ? button (`#help-btn`); at ≤ 560px there's no room for it, so Help is a third tab in
`#me-tabs`. The theme button went to Settings → Reading (2027-01-02). Without accounts (offline copy) `initAccount` removes the Account tab.
`body[data-route]` is the open page.

## Desktop layout

Owner asked (2026-11-22) for a better desktop experience after the phone work:
- One 1280px column everywhere: `.play-grid`, `.wide` (Questions, Saved, Stats) and `.help-layout`; the top bar's
  side padding lines it up with that column. Rooms stays `.narrow` (760px, centered).
- The question box (`.qtext`) is at least 7 lines tall (`min(11.2em, 34vh)`, 85% of SB questions fit), so the
  buzzer is in the same place from one question to the next; longer questions still push it down.
- Questions page filters: two rows at ≥ 821px (Search | Subject | Subcategory; Type | Set | Round | Sort; Difficulty beside both), then the count with
  Clear filters (shown only when something is on); `/` focuses the search box there.
- Help page (2027-01-02, it was 19,000 px tall on a phone): one line on how to play, then a flat list of topics, each a closed
  `<details class="help-item">` of a few lines; keep new help that short and put it in the topic it belongs to. Touch shortcuts show only
  on touch screens, Keyboard not on phones. Code uses the IDs `help-keys`, `offline-status`, `help-source`, `reload-questions`, `changelog`.
- Sliders (owner, 2026-11-23: heads too small to grab): `grabSlider(area, inputs)` in `js/util.js` makes the whole slider
  take the pointer (the inputs have `pointer-events: none`): click/tap moves the head there, drag anywhere moves it, two
  heads → the nearer one; on touch a drag starts only when it goes sideways (vertical swipes scroll). Used by Settings'
  reading/voice speed (`slider()` in `js/settings.js`, `.slider`, track filled to `--fill`) and the Difficulty range
  (`#db-diff`). `--thumb` on the area must equal the head's CSS width (it sets where values fall).
- `?` on any page (not while typing) opens the Help page's key lists (`#help-keys`) in `#dialog`, only the ones for that page (`section[data-page]`).
- Online-only help (Search Google, the chat key, Rooms, Report, Without internet, the badge, room read-aloud) sits between
  `<!-- online -->` and `<!-- /online -->` comments; `offline/build.mjs` drops those and adds a "This offline copy" topic
  before `#help-source-title`'s. Mark new online-only help the same way.

## Select-all and ordering questions on touch screens

`listPick` (`js/text.js`) finds short-answer questions with a numbered list (`1)`/`1.` or `I)`/`I.`,
one per line or all on one line; `listLabels`) whose stem asks to order (`isOrderingQuestion`) or to
pick ("all", "which ... of the following", "of the following ..., which"; not "answer the following
questions" or "for each of the following"): about 2,400 SB
ordering and 4,900 select-all questions. `metaOf` carries it as `meta.pick` `{mode, n, roman}`. On a
touch screen the view shows number buttons under the answer box (`#pick-buttons`, `drawPick` in
`js/game-view.js`): ordering taps build a sequence (tap again to take one out), select-all taps
toggle; the answer box shows what will be sent (`pickAnswer`: "2, 1, 3", "I, III"); Submit with
nothing picked sends "None". The checker takes "None" for keys "None of them"/"Neither"
(`isNoneWord`) and uses `listLabels` for one-line lists; its ordering test is `isOrderingQuestion`
(so "in order to", "bond order" aren't orderings). Every bank answer written as numbers is accepted
as tapped, except ~85 rows whose key has packet junk ("2 AND 3 [HJ] LDE", "ALL <name>").

## The buzzer doesn't move while a question is read

- `#q-ghost`: an invisible copy of the whole question shares a grid cell with `#q-text`, so the
  text box is its full height from the first word. The engine's `question` event carries `layout`
  (the tokens; not in listen mode); `RoomHost` sends players `maskTokens(layout)` (letters replaced
  by same-width letters, math kept) so the question can't be read early.
- The header's subject/type/format are in place but `visibility: hidden` (`.pending`) until the
  lead-in reads them (`prepareHeader`/`showHeader`).
- `.buzz-row` is top-aligned (things under the answer box grow down), and buzz marks take no width.
  It lives in `#dock` with the buttons (see Phones and small screens).
- The stats page's rows were also `.buzz-row`; their CSS is scoped to `.buzz-rows > .buzz-row`.

## Bold order words

In ordering questions ("Rank the following ... by increasing ...", "from lowest to highest"),
`markKeyWords` in `js/text.js` flags the direction words (`token.key`; increasing / decreasing /
ascending / descending / chronological, and "X-est ... to Y-est" / least / most / first / last
phrases) and they show in bold, not highlighted (owner's choice; `mark.key`). Only the question's own words before its list
are searched, and only when `isOrderingQuestion` sees an ordering verb ("in order to", reaction
and bond order don't count). About 2,200 SB questions get bold words. Tests in `tests/text.test.js`.

## dev.html

**Password screen** (owner, 2026-11-21): dev.html shows only a password form; `js/dev-gate.js` sends it
to the presence Worker (`CONFIG.devAuthApi`, `/dev/login|check|password|logout`,
`worker/presence/src/devauth.js`, tests in `tests/devauth.test.js`), which returns an HMAC-signed session
(12 h, or 30 days with "Keep me signed in"; `pts.dev.session.v1` in session/localStorage), and only then
does it `import('./dev.js')`. A saved session is re-checked by the Worker on every load. The password is the
Worker secret `DEV_PASSWORD`, or a PBKDF2 hash in the Durable Object after a change on the page (Password
button); a new `DEV_PASSWORD` secret resets it. Changing it or "Sign out everywhere" rotates the signing key.
10 wrong passwords in 15 min pause logins (site-wide count, nothing about the sender stored). Never put the
password or a check of it in the page or repo. The repo is public, so dev.js's code can still be read on
GitHub; what the gate protects is the page itself, and saving still needs the owner's GitHub token.

Unlinked troubleshooting page: question inspector by ID (what the voice is given), answer
checker lab, speech lab (voices, respellings, voice pace, room voice matching), localStorage
editor, sample stats, per-set checker runs, review queue with auto-fill (below), bank editor (Editing the bank), question
reports (Reports tab, see Question reports), who's online (Online tab, see Online badge), network test. Keep it working when modules it
imports change; no changelog entries needed.

Browser storage keys (`pts.*`): `settings.v2`, `roomSettings.v1`, `bookmarks.v1`, `reported.v1`,
`account.v1` (signed-in account, unsent changes), `account.last`, `account.google`, `account.googleId`, `statsCleared`, `myReports.v1`, `reportName.v1`, `hiddenPics.v1`, `reports.issues.v1` (sessionStorage), `reloaded` (sessionStorage),
`voicePace.v1`, `settingsTab.v1` (open settings tab), `export.v1` (Download dialog's last choices), `gestures.v1` (touch shortcuts on/off), `readerSettings.v1`, `reader.v1` (Read page's game), `readerText.v1` (its text size), `liveGame.v1` (the last live room hosted; `.osb`), `readIds.v1`, `deviceId.v1` (online badge), `comp` (SB/OSB), `iceServers.v1`, `changelog.commits.v2` (sessionStorage), `dbPerPage`, `rate.v2` (rate.html grid; `rate.v1` the old rating page's),
`dev.session.v1` (dev page session), `dev.*` (Edit tab: `dev.edits.v1` unsaved edits, `dev.editDrafts.v1`). Changing a stored format needs a new version suffix or a migration.

## Review queue

Questions in the packets that aren't in the bank, for the owner to fix by hand and add (dev.html →
Review tab).
- `importer/review_queue.py --sb ROOT --osb ROOT [--only NAME]` re-reads every folder
  `IMPORTED.md` lists and queues what isn't in the bank (fuzzy match on text and answer, so repeats
  and hand-fixed questions don't show): visual bonuses, image questions, rows dropped at import
  (reason guessed: picture equation, no ANSWER, bad MC...), and ANSWER lines the reader found no
  question for in partly read packets. Writes `review/queue.json` and a WebP screenshot per
  question in `review/img/` (cropped from the PDF page; Word files go through LibreOffice).
  `--only` keeps other folders' items. Set/round/year come from the same file's questions that
  are in the bank, so they match the names already used.
- The fuzzy match used to call different questions the same ("What is 125 squared?" = "165 squared",
  same stem with other numbers or another answer), so they never reached the queue. Since 2026-11-21
  `Bank.find` skips a candidate whose numbers differ when the answers differ too (unless the reader
  garbled the math: `(cid:`, `$_{`...). Merge-time repeats (`merge_into_bank.py`) are exact only.
- The tab saves decisions to `review/decisions.json` through the GitHub API with a fine-grained
  token the owner pastes (stored in `pts.dev.reviewToken`, never in the repo); without one it
  downloads the file. Unsaved decisions: `pts.dev.review.v1`; edits in progress:
  `pts.dev.reviewDrafts.v1`. Items are keyed by `rid` (hash of folder, file, round, number, text),
  stable across rebuilds of the queue.
- The "Apply review" Action checks out `main` (not the triggering commit) and runs one at a time; a
  stale checkout made a queued run conflict with the run before it ("approve 8", 2026-11-11).
- The "Apply review" Action runs `importer/apply_review.py` on pushes to `decisions.json`:
  approved rows go through `merge_into_bank.py` (cleanup, IDs, subcategories), get recorded in
  `review/applied.json` (rid → bank id, or repeat), a changelog entry and a `Changelog:` commit
  line. Only the dev page writes `decisions.json` and only the Action writes `applied.json`.
- Added questions (and repeats) leave the queue: `apply_review.prune_queue` drops their items from
  `queue.json` and their screenshots, on every run (2026-11-16: the 174 added so far were taken off).
  Dismissed items stay (status Dismissed).
- Auto-fill (`js/review-autofill.js`, tests in `tests/review-autofill.test.js`): `suggestFixes(row, {text, subjects, model})`
  lists fixes as chips (✨ = safe, `auto`; ? = the reviewer decides); `autoFill` applies the safe ones. Fixes: packet
  header left in the text ("Math – Multiple Choice", "PHYSICS", "T21)", "Question Type") → subject/format/number;
  W–Z options typed into the question → Multiple Choice (not auto when the question has parts); answer tidy (ANSWER:,
  `[AB]` / `[AB] TAG` writer → notes, ACCEPT / DO NOT ACCEPT → fields, but kept inline in multi-part answers); MC
  letter vs text (offers both, never auto); number and toss-up/bonus from the packet text; year/level from the set;
  wrapped lines joined; unicode math in `$…$` → LaTeX; lost ligatures (`\u0000ts` → fits); run-together words
  (split with the bank's word counts; auto only for 3+ words, or 2 with a short word like "of"; 0 false splits on
  20k bank questions); subject guess (naive Bayes on the bank; auto only when the subject is empty).
  `buildBankModel` also finds similar bank questions (Dice on content words) for "dismiss as a repeat".
  On the 2026-11-12 queue it took the to-review items that pass every check from 210 to ~276 of 306.
- Review tab UI: full width; the list scrolls in its own sticky box (all matches, no pages; ready / N to fix /
  ✎ edited tags); filters To review: ready / needs fixing / edited; search matches every word against set, round,
  #number, type, subject, text, answer, file, rid, reason and packet text. Editor: sticky bar (‹ › position, Add,
  Dismiss, Skip, Auto-fill, Undo fill), screenshot column sticky on wide screens. "Auto-fill when I open a question"
  (`pts.dev.reviewAutofill`, default on) fills untouched items once per page visit; "Auto-fill this list" fills all
  shown to-review items as drafts (never approves). Keys: Alt+↑/↓, J/K, Ctrl+Enter add, Alt+D/S/F/Z, `/` search.
  Filters and the open item live in sessionStorage `pts.dev.reviewView`.
- 19 queue items have no answer anywhere in the packet (or are unreadable / SMH joke rounds); the rest have one.
- Built 2026-11-10 from every imported folder: 738 SB questions (375 visual, 146 left out at import,
  87 no ANSWER line, 82 unread ANSWER lines, the rest image/MC/letter problems), ~13 MB of
  screenshots. The first-batch 2025 zips (MIT, Texas, MOSFET, Stanford) and `PDFs/Edited` (Enloe)
  aren't IMPORTED.md rows, so pass them as paths with `--comp sb`. OSB: only text PDFs are re-read
  (`osb_reader.py`); nothing was left out of them, and Word team sheets / scans are skipped.
  Placement only uses bank rows of the folder's own sets (repeats live under other sets).
- `imported_folders()` reads only the set names from an IMPORTED.md row: notes in brackets or after ";" are dropped,
  and a row is skipped only when it starts with removed / not imported / not packets / nothing new or says all repeats
  (before 2026-12-04 Roundshare's "Princess Anne rounds removed" note made the whole folder skipped).
  `more packets.zip` holds the LOST3 MS, NCB open division and TOMB folders: extract it and pass the folders as paths.
- 2026-11-11: `importer/visual_bonuses.py` took the 294 visual bonuses it found pictures for out
  of the queue (444 left: 81 visual whose packets have no pictures, 18 image questions, the rest
  as above).

## Editing the bank

dev.html → **Edit** tab: find any question in the three bank files (search every word against ID, set, round,
#number, subject, text, answer, options; filters Reported / My edits / Possible problems / Visual bonuses), fix it
in a form like the Review tab's (auto-fill chips, subcategory picker, preview with the checker), press Keep edit,
then Save. Also reachable from the Question tab's Edit button and the Review tab's similar-question links.
- Save writes `review/edits.json` with the Review tab's token: `{id: {action: edit|remove, file, comp,
  changes: {field: {from, to}}, note, closes: [issue], at}}`. Only changed fields are sent, with old values.
- `.github/workflows/apply-edits.yml` runs `importer/apply_edits.py` on pushes to it: rows change in place (ID
  kept); a field that holds neither `from` nor `to` makes the entry a `conflict` (not applied); a changed subject
  with no subcategory picked is re-tagged (tag_subcategories on the whole bank); `remove` deletes the row and a
  visual bonus's picture. Results in `review/edits-applied.json` (id → at, status, date, detail), a changelog
  entry, then the reports in `closes` get a comment and are closed (`issues: write`). Only the dev page writes
  edits.json and only the Action writes edits-applied.json. It shares the `bank-writes` concurrency group with
  Apply review.
- Reported: open `question-report` issues read from the public GitHub API (no token), with the reports in their
  comments; "Close report #N when this is applied" is ticked by default.
- Possible problems (~480 SB/OSB): rowProblems, W–Z options still in a short answer's text (not multi-part),
  answers with writer initials / ACCEPT left in, MC answer letter whose text is another option (~50, real key
  errors), packet headers, broken lines.

## Importing packets

- Full instructions: `importer/IMPORT_PROMPT.md` (also usable as a prompt for a new chat).
  Record every imported folder in `importer/IMPORTED.md`.
- All packets (every set in the banks was imported from them) live on the owner's computer: `C:\Users\tobyw\Documents\scibowl-packets` (SB) and
  `C:\Users\tobyw\Documents\NOSB packets` (OSB). Reach them through the linked-computer
  tools, or ask the owner to attach them. Zips usually hold an inner folder of the same name.
- Tools: `packet_reader.py` (PDF/DOCX/TXT/IBP), `xlsx_reader.py`, `osb_reader.py`,
  `merge_into_bank.py` (dedupe, SA→MC, cleanup, LaTeX fixes, IDs, subcategories), `check_answers.mjs`, `ids.mjs`,
  `tag_subcategories.py`, `subcategories/sort_cc.mjs` (subcategories by Claude, run with the difficulty ratings), `fix_latex.py`.
  `pip install --break-system-packages pdfplumber python-docx wordfreq openpyxl scikit-learn`.
- Owner decisions: **no OCR'd scans** read as they are (LOST2 was removed for that). LOST2 came back on 2026-12-04 at the
  owner's ask, OCR'd with `ocr_scan.py` and then every page proofread by hand against the scan (`importer/lost2/`: the
  proofread text and `fixes.py`, the dropped and corrected questions with reasons); a scan is only worth importing that way; skip meme/joke rounds and questions whose equations/diagrams are images; visual
  bonuses don't go in the bank but in `data/visual-bonuses.csv` (see Visual bonuses);
  short set names like `MIT 2025`, keep names the owner chose before.
- **Department of Energy questions are in** (owner, 2026-12-23, reversing the 2026-12-04 "don't import the sample sets"):
  see DOE and practice banks. The old national rounds ("NESB") are the sets **NSB Nationals** and NSB Nationals 2005.
- Where else packets are (2026-12-04 web search): scibowl.stanford.edu/tournaments (the current list, with packet
  links), the old Prometheus archive now at oly.mehvix.com (`file_structure.js` lists its PDFs; all in the bank now; "NESB" is NSB Nationals), scibowl.live/packets (a React app: the packet list is a
  `JSON.parse('[{"slug":...,"name":...,"packets":[pdf urls]}]')` inside its `assets/index-*.js`, PDFs on lebot.djiang.xyz;
  read in full 2026-12-06, all in the bank except the SMH 2025 meme round), and
  isobowl.com (`/api/tournaments`, then `/api/tournaments/<_id>/rounds` and `.../rounds/<n>/questions`, JSON with
  `$$` math; rounds marked `sealed` aren't public yet; `importer/isobowl.py` turns a tournament into rows. `imageUrl` is just "/" on
  visual bonuses: their pictures come from the organizers' slides). IIT 2026 = the sets ISOBowl 2026 and ISOBowl MS 2026; its RISE division reuses the HS packets.
  sbreader.org/database (read 2026-12-07): `data/meta.json` lists every set (slug, name, count, `v`), each set is
  `data/bank/<slug>.json?v=<v>` (packets `{rl, r, q: [{n, qt, s, f, q, c: {W..Z}, a: {t, ac, rj}, im: [{f}]}]}`), pictures
  at `data/img/<f>`. Everything there is in the
  banks as of 2026-12-23 (tournament, DOE, practice and NOSB sample sets). To check for new sets, compare `meta.json` with
  IMPORTED.md, then `importer/sbreader.py FILE --set NAME` → `merge_into_bank.py`. It rewords math ("the quantity 2 plus
  i" → "(2 + i)"), so an exact match misses repeats: compare fuzzily, by answer and round slot too. It marks no
  subcategories, and its "energy" subject is a mix. Comparing its
  keys with the bank's found ~60 wrong or garbled keys (fixed 2026-12-07); worth a rerun when it adds sets.
  Web imports have no packet folder, so review_queue / visual_bonuses don't apply to them (IMPORTED.md lists them).
- Answer lines come in many spellings (ANSWR, ANWER, "ANSWER X)", "Answer-", "[ANSWER] 180", all-caps "ANSWER 2, 3, 1");
  `ANSWER_RE` in `packet_reader.py` (and `ANSWERISH` in `review_queue.py`) takes them all. A missed one ends up
  glued to choice Z or the question text with no answer.
- After an import, `importer/review_queue.py --sb ROOT --only "FOLDER"` adds what it left out
  to the review queue, then `importer/visual_bonuses.py --sb ROOT --only "FOLDER"` adds its
  visual bonuses with pictures (commit `review/` and `data/`).
- `pip install --break-system-packages python-pptx` too for the slide decks.
- Many zips are just "Packets" (BASH, Texas 2026, TJSBT 2025, Packets 2026, MIT 2026...). IMPORTED.md rows for them must be
  `Packets (<tournament>)` so the name `Packets` carries every such set; a row under another name left MIT 2026's visual
  bonuses filed as BASH and replaced BASH's. Running review_queue / visual_bonuses on one such folder also replaces the
  queue items and visual rows of the other "Packets" folders (it dropped Texas 2026 Finals 1 #3 from the queue): diff
  `review/queue.json` and `data/visual-bonuses.csv` against HEAD afterwards and put back what isn't the new set's.
- Joke rounds are never read: `JOKE_FILES` in `packet_reader.py` (`read_tournament`, so also the review queue
  and visual bonuses) skips packet files matching it. Owner, 2026-11-22: Roundshare 2024's Princess Anne rounds
  ("Princess Anne Round 2", "david (princess anne) meme round") are joke questions; their 45 bank rows and 50
  queue items were removed. Add other joke rounds the owner names to that pattern.
- **Secret questions (owner, 2026-12-04):** joke / unanswerable questions (guessing games, counting things in "this
  packet", facts about the writers, pop-culture or product trivia: NSI 2023 `w3p386` `1q7den9` `vr6w23` `17xrs2m` `1betuhl`
  `ov3b8w`, BUMS 2026 `1rn1ktx` `1g8ueec`, Roundshare `185vn5a`; subject **Jokes**, in SUBJECT_ORDER/SUBJECT_SHORT, so like
  Computer Science it comes up in random order only when ticked) and 41 Prometheus philosophy / ethics / economics /
  cognitive-bias questions (subject **Philosophy**: utility monster, repugnant conclusion, Pascal's mugging, moral hazard...) live in
  `data/secret-questions.csv`, not the bank. The SB competition's `secretFiles` (`js/config.js`) are fetched only after the
  Konami code on the Help page (↑↑↓↓←→←→BA; on touch screens eight swipes then two taps), which toggles
  `pts.secretQuestions` and reloads the bank (`secretOn`, the easter-egg block in `js/app.js`); the message is a toast near the bottom
  (`secretToast`, `.secret-toast`; the arrow keys scroll the page, so not the top banner); unlocking shows ~4 s of CSS
  confetti (`confetti()`, `.confetti`; none with reduced motion), and a tiny faint hint ends the Help page (`.secret-hint`), shown only while the changelog is open. Not in sw.js DATA (only
  cached once fetched); in the offline build; `batch_api.mjs` reads it so exports keep its ratings; test in `tests/bank.test.js`.
  Kept in the bank: real science with a silly setup (BUMS fart questions, Genshin/Minecraft/Taylor Swift framing), game
  theory and statistics, Fermi estimation questions. A re-import of those sets would put the 50 back in the bank: move them again.
- A set the owner sends as a CSV in the bank's columns (+ `image`, NASTI 2026): check it against the PDFs, then
  `merge_into_bank.py` the rows without an image and add the visual ones by hand (Known issues). Such CSVs write
  formulas as `\ce{...}` (mhchem, which the site's KaTeX doesn't load: `fix_latex.py` converts it)
  and orderings as `231` (write `2, 3, 1`).
- `.ibp` packets (LOST3, LOST3 MS, TOMB, NCB2) are plain text: `TOSSUP 3 | Math / Algebra | Phrase` (subject = the part
  before the slash), then the question, `CHOICES:`, `ANSWER:`, `ACCEPT:`, `DO NOT ACCEPT:`, and sometimes `IMAGE: <url>` (the
  picture; such a question is a visual bonus: download it and add it by hand). `ibp_packet` skips questions with an image
  link or picture wording; Multipart questions without one are read like any other.
- ESBOT is Enloe's tournament: ESBOT 2022's packets (`PDFs/Edited`, re-sent 2026-12-04) are the set **Enloe 2022**.
- `CHAT_PROMPT.md` and `import_packets.py` are from the old Google Sheet / API workflow.

## Working offline (iPhone home-screen app)

`sw.js` (registered at the end of `boot()` in `js/app.js` on http(s) only; `?nosw` skips it) makes the
site work with no internet after one online visit; that's how the iPhone/iPad home-screen app works
offline (Help → Without internet). Install caches `SHELL` (page, css, every js module, icons), `DATA`
(the banks, ~36 MB raw, ~11 MB over the wire, only if not cached yet), KaTeX and Google Fonts CSS with their woff2 files, and
every picture named in `data/visual-bonuses.csv` (~12 MB). Own files are network first (6 s timeout
when a copy exists): `ifNewer` asks with the saved copy's ETag (`If-None-Match`, `cache: 'no-store'`) and a 304 means use the
copy, so an unchanged 19 MB bank is never downloaded again and old and new files don't mix (the page itself included since 2027-01-02:
it used to come from the browser's 10-minute cache, and new scripts on the old page left the site blank). Mixing can still happen with no
worker yet or a slow connection, so **after changing `index.html`, try the new scripts with the page from before** (`$('#new')?.`), and if
`js/app.js` doesn't get through `boot()` (`window.ptsUp`), the script in index.html's head fetches everything anew and reloads once
(`pts.reloaded`, sessionStorage), then shows a "Try again" banner; only a file that
changed is cloned and saved. The worker is registered once the questions are in, so a first visit isn't slowed by it; CDN files are cache first; rooms, presence, reports and GitHub
aren't touched. **A new module in `js/` must be added to `SHELL`** (`tests/sw.test.js` checks the
import graph, the bank files and index.html's CDN URLs). `CACHE` (`pts-offline-v1`) changes only if
the cache layout does. Home-screen apps on iOS keep their own storage, separate from Safari's.
Help → Without internet has a status line (`#offline-status`, `updateOfflineStatus` in `js/app.js`, polled
while Help is open): the page posts `offline-status` to the worker (installing, waiting or active) and
`offlineStatus()` in `sw.js` counts core files (SHELL, DATA, pictures) and extras (CDN math and fonts);
"Ready" means core is all saved. Missing extras are fetched again whenever the status is asked for.

## Offline app

`offline/` builds a copy of the site that runs from disk with no internet (Mac/Windows, any modern
browser): `cd offline && npm install && node build.mjs` → `offline/dist/pts-offline/` and
`pts-offline.zip` (gitignored). Players unzip it and open `pts.html` (or the Mac/Windows launchers,
which open Chrome/Edge in app mode). How it works: esbuild bundles `offline/entry.js` (fetch shim →
config overrides → `js/app.js`) into one classic script, since file:// can't load ES modules; each
`data/*` file becomes `app/data/<name>.js`, loaded by the shim the first time it's fetched; KaTeX,
the two fonts and `data/visuals/` are copied in. `overrides.js` blanks the online settings and sends
`#rooms` to Practice; CSS in `build.mjs` hides Rooms, Report, Search Google, the online badge and
Reload questions; the Help page gets a "This offline copy" section with the build date. The build
warns if an `index.html` edit it makes no longer matches. Rebuild after bank changes.

## Known issues and ideas

- 14 bank bonuses point at a picture that isn't in the released packets (checked 2026-11-16, most again in the public Drive folders 2026-12-25; sbreader.org has none of them either; everything searched again 2027-01-01 with the
  organizers' sites, oly.mehvix.com and the web: nothing; scibowl.live's copies of SBST Spring, SBSTWO, ESBOT, ICSBT1 have no picture either. Berkeley's Round 12 and 13 decks don't have `1adep69` either). scibowl.live's PDFs are at
  `lebot.djiang.xyz/packets/<folder>/<file>.pdf` (WebFetch reads their text when the container can't reach the host).
  Owner, 2026-12-25: the 9 that need it were hidden (`CONFIG.hiddenIds` in `js/config.js`, left out by `loadQuestions`; the
  rows stay in the bank and dev.html still loads them). 7 got drawn pictures on 2027-01-01 (below); still hidden: Texas 2026 `zmccyh`
  (two sandstones), ESBOT DE13 `1moj3wd` (the organizers' own mechanism). If a picture turns up, move the question to `data/visual-bonuses.csv` and take its ID off the list. The 5 that
  can be answered without it stay: `1g0s7k5` `1i8ad5x` `ungkgw` `z4l6b6` `3hu2lv`. The rest were moved to
  `data/visual-bonuses.csv` with pictures (see Visual bonuses).
- 2027-01-01: everything still missing a picture, choice or equation is in the owner's doc "Questions to research by hand" (link in project memory).
  sbreader.org serves pictures the packets lack for LOST1 / LOST3 / SBL / SSBT (`data/img/<slug>/<n>.webp`), none for SBST, SBSTWO, NCB, Texas, Berkeley.
  Five queue items got theirs that way and are in `data/visual-bonuses.csv` (`hzmyfc` `1n09ff6` `szwnkn` `10552zs` `w2b3nb`).
- **Drawn pictures** (owner, 2027-01-01: "for images that have enough information to be drawn and labeled by you, do that ... any online
  images that you are decently confident the question is referring to, you can also label and add those"): 38 pictures (7 hidden, 31 from the
  review queue) come from `importer/drawn_visuals/` (`plots.py`, `schematics.py`, `scenes.py`; `OUT=DIR/ python3 scenes.py`; needs matplotlib,
  rdkit, radioactivedecay, periodictable). Notes say `picture drawn for the site ...`, and when values were made up to fit the key
  (testcross counts, sandstone block, weighted graph, pipe) they say so. Five are photos labeled by `photos.py`
  (sources and licenses in its `CREDITS` and in each row's notes; free licenses only). Owner, 2027-01-02: each
  shows a notice under it, "Image reconstructed by Claude" or "Real photo, labeled by Claude" (`pictureNotice` in `js/questions.js`, read from the notes' exact words `picture drawn for the site` /
  `photo: ... URL`; also in downloads); a photo's credit shows only with the answer, since it can name it. A friend's feedback (2027-01-02):
  Inter font, big text, equal sides marked, everything in the picture named, no gradients, a real photo where a free one shows every labeled thing
  (none does for the moon one, `dk4wca`: Posidonius has no hill to the right). Don't draw when the key depends on something the question doesn't give.
- Missing question numbers (sweeps of 2026-11-21 and 2026-12-04, every set re-read against the packets): what's left
  is explained, not lost; the 12-04 sweep found nothing new to add. (Theme-slot questions printed as General Science
  used to be hidden and looked missing, e.g. Prometheus 2022 RR1 #1; they now have real subjects, see Question banks.)
  LOST2 Rounds 4-6 skip #15-22, #19-24 and #19-22 in the packet itself; its dropped questions are listed with reasons in
  `importer/lost2/fixes.py`. Toss-up-only rounds, so every bonus is "missing": THUMB 2025 (released that way), ESS 2024/ESS2 2025 RR, NCB 2026 and
  NCB2 2026 RR, Lexington Biology Bowl RR, MIT 2022 Tiebreaks, NSBA1/NSBA2 Combine, Enloe Seeding. Packets that print
  a question twice leave a gap where the copy was (BTHS RR3 #8-9 = #3-4, LOST3 MS DE6 T14/T19 = DE5, DASONI 2's
  unnumbered replacement list); unfilled template slots ("Your bonus question goes here": Lexington 2021 R4 B11,
  Roundshare Lexington R1 #19); Iolani 2024 replacement slots every 5th number are blank in the packet; WSBT Playoff 5 T3
  lost its whole equation in the PDF. Most are repeats (merge skips a question already in the bank, often from
  another tournament: WSBT 2023 reused SSBT, CSBL 2 Rounds 1-3 are Deadbird / NNHS 2021 rounds, Packets
  2026 reuses its own packets). Also by design: no bonus after a General Science / tiebreak toss-up
  (BASED B24, BUMS, NSI B20); DVMS "Round N Supplemental" rounds only have #19-23; packet slips (ESBOT DE12
  and WSBT Finals 2 have no bonus 19 / 18-19; MSJ R1's two unnumbered toss-ups are #18-19 with no
  bonus). Still open: visual bonuses whose released packet has no picture (SBST Spring, SBSTWO, NCB
  DE6, ICSBT1 DE6, SSBT Playoff 4 #21 is only a Google Drive link). LOST3 / LOST3 MS's image questions (`.ibp`, no
  picture links) and the SBL 2020 visual bonuses got their pictures from sbreader.org (2026-12-07), and Texas Finals 1 #3
  its text. Packets often print a bonus as "TOSS-UP" or with the wrong number;
  check the order in the packet (the second question after an answer is the bonus).
  OSB gaps (Blue Heron, Lake Sturgeon team sheets, NOSB 1999 scan) were left as they are: those
  files were imported by hand, skipping repeats and questions with doubtful answers ("What animals
  have ambergris? Squid"); "Questions 4" holds two numbered lists under one round name.
- To add a visual bonus by hand: take the original picture out of the Word file (`word/media/`, matched
  to the question by the text before the `r:embed`), a slide deck (`python-pptx` picture blobs) or the
  PDF (`page.images` box at 200 dpi), append the row to `data/visual-bonuses.csv`, give it an ID with
  `visual_bonuses.assign_ids`, save it with `visual_bonuses.save_image`, tag the subcategory.
- WSBT 2023 playoff/finals PDFs lost most math (equation objects). 2026-11-21: `hduwsc`, `k4eylm`, `7h6a04`,
  `12g4avv`, `1tdy4f8`, `1wrrd36` rebuilt by hand (`1wrrd36`'s choice Z was a guess; sbreader.org has the same); `19og6b2` removed.
- SB questions that lost math in the PDF: `1q82pr0`, `18yovb0`, `1tphgvm`, `j2xh4p`, `phgmf4`, `1jqnhu1` and `92kdjr`
  were rebuilt from sbreader.org's text (2026-12-07; `phgmf4` and `1tphgvm` also had the question changed to fit the
  key, see their notes). `1gr5dsd` and
  `1ygds1a` were checked by eye against the packet PDFs (2026-12-25; X, Y, Z are as printed), and both had a wrong key: it's 16√3/3 − 8 (the
  packet forgot the rest energy) and 2g/11 (the packet used a hoop's inertia); choice W was changed to the right value. The Drive connector can list and download packets from the
  public folders in `js/sets.js` (`parentId = '<folder id>'`, files under 10 MB) when the owner's computer isn't connected. Prometheus choices with radicals like `1gz4zzj`, rebuilt from where
  the √ landed, match sbreader.org.

## Environment tips

- Serve locally with `python3 -m http.server 8000`; Playwright + Chromium are usually
  available for checking pages.
- Large CSV edits: use Python's `csv` module (DictReader/DictWriter with the column list
  above), then diff against `git show HEAD:data/questions.csv` to confirm only intended
  fields changed and IDs are untouched.
- Don't `pkill -f` broad patterns in the shell; it can kill the shell itself.
