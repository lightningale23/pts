# Answer-key check

Owner, 2026-11-22: **don't change answers that were printed on the packet in bulk.** Nothing here has been
applied to the banks; it's a list for the owner to decide on later. Since 2026-11-24 a key players report as wrong is
fixed one at a time, with the old key kept in notes as `packet answer: ...; why: ...` (the site shows it; see CLAUDE.md).

- `check_keys.mjs`: sends every question (SB, OSB, visual bonuses; General Science skipped) to the Claude API's
  Message Batches and asks the model to flag WRONG / AMBIGUOUS / BROKEN keys. Not run yet: it needs the owner's
  API key (`$env:ANTHROPIC_API_KEY`, or `importer/answers/.api-key`, gitignored). `run --dry-run` shows the size and
  a rough cost; `run --sample 200` tries a small paid sample first; `status`, then `collect` → `flags.tsv`.
- `proposed-fixes.jsonl`: 1,144 proposed fixes, checked by hand. 62 have `"source": "friend"`: they come from a
  friend's list of 186 suggestions (2026-12-25), the ones that held up and weren't here already, and include DOE and
  practice bank questions. Its 11 on Energy and Computer Science questions, and `b664rq`, `1vzprmb`, `l4nye`, are not
  decided. The other 1,082 come from the 3,084 questions that Haiku flagged during
  the difficulty rating (`importer/difficulty/v2/key-issues.txt`). Done (2026-12-25): OSB, and SB Biology, Chemistry,
  Physics, Mathematics, and Earth and Space. Not decided yet: the last 260 flags (Energy, Computer Science and most of
  the visual bonuses). Only real errors are listed; flags that were wrong, matters of taste, and broken questions
  with no clean fix were left out. Applied to a copy of the banks, every new key passes `check_answers.mjs`.
  Waiting for the owner's go-ahead.
  One JSON object per line: `id`, then any of `answer`, `accept` (replaces the field), `accept_add` (adds
  alternates), `reject` (replaces; may be empty), `choice` ({letter: new text}), `question_replace` ([old, new] or a list of pairs), `why` and `source`.
  Applying one would keep the old answer in `notes` as `packet answer: ...; why: <the why>`.
- Visual bonuses flagged whose picture still needs a look before deciding: `17qk6u5` (MRI, not an
  echocardiogram?), `17r6d0k` (pseudostratified, not stratified columnar?), `1h847mb` (Mobitz I vs II), `1xa36ft`
  (is B dermal?).
