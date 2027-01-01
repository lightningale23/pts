#!/usr/bin/env python3
"""Fill in the `subcategory` column of a question bank (Genetics, Optics, Calculus...).

    python importer/tag_subcategories.py data/questions.csv --write
    python importer/tag_subcategories.py data/osb-questions.csv --write
    python importer/tag_subcategories.py data/questions.csv --audit 40
    python importer/tag_subcategories.py data/questions.csv --claude --write

Packets don't print subcategories. The banks' were sorted once from ~3,300 questions labeled by hand
(importer/subcategories/); a new question gets the one that similar questions in the bank have: per subject, a
text model (TF-IDF + logistic regression) is trained on the stored subcategories, the hand-checked questions
counting more. Only rows with no subcategory, or one that isn't in subcategory_rules.py any more, are filled, so
hand fixes stay. Without --write it only prints counts and samples. --audit N lists the N stored subcategories per
subject that the rest of the bank disagrees with most (each judged by a model that didn't see it), to check by hand.
--claude puts in the picks Claude made (importer/subcategories/sort_cc.mjs); hand-checked questions keep theirs.
--comp defaults to osb when the file name contains "osb", otherwise sb.
Needs scikit-learn: pip install --break-system-packages scikit-learn
"""
import argparse, collections, csv, random, re, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from subcategory_rules import NAMES   # noqa: E402

HERE = Path(__file__).resolve().parent
MAIN = {'sb': HERE.parent / 'data/questions.csv', 'osb': HERE.parent / 'data/osb-questions.csv'}
CHECKED = HERE / 'subcategories' / 'checked.csv'
COLUMNS = ['id', 'set', 'year', 'level', 'round', 'num', 'type', 'subject', 'format',
           'question', 'w', 'x', 'y', 'z', 'answer', 'accept', 'reject', 'notes', 'subcategory']


def read(p):
    with open(p, encoding='utf-8', newline='') as f:
        return list(csv.DictReader(f))


def text_of(r):
    """The question, choices and answer as words; the whole answer is also one word of its own."""
    text = ' '.join(r.get(k, '') or '' for k in ('question', 'w', 'x', 'y', 'z', 'answer')).lower()
    return 'answer_' + re.sub(r'\W+', '_', (r.get('answer') or '').lower()[:40]) + ' ' + text


def vectors(rows):
    from sklearn.feature_extraction.text import TfidfVectorizer
    return TfidfVectorizer(ngram_range=(1, 2), min_df=2, sublinear_tf=True, max_features=60000,
                           token_pattern=r'(?u)\b[a-z][a-z0-9_\-]+\b|\\[a-z]+|[=^√∫∑]').fit_transform(text_of(r) for r in rows)


def model(c=3.0):
    """Logistic regression; scikit-learn 1.10 renamed C to alpha = 1/C."""
    from sklearn.linear_model import LogisticRegression
    strength = {'alpha': 1 / c} if 'alpha' in LogisticRegression().get_params() else {'C': c}
    return LogisticRegression(**strength, max_iter=300, tol=1e-3)


def checked_ids():
    return {r['id'] for r in read(CHECKED)} if CHECKED.exists() else set()


def tag(rows, comp):
    """{index: subcategory} for every row of a subject that has subcategories: the row's own, or the model's pick.
    Learns from the rows given plus the competition's main bank."""
    names, checked = NAMES[comp], checked_ids()
    have = {r.get('id') for r in rows if r.get('id')}
    bank = [r for r in read(MAIN[comp]) if r['id'] not in have] if MAIN[comp].exists() else []
    labels = {}
    for subject, cats in names.items():
        mine = [i for i, r in enumerate(rows) if r['subject'] == subject]
        stored = {i: rows[i]['subcategory'] for i in mine if rows[i].get('subcategory') in cats}
        labels.update(stored)
        todo = [i for i in mine if i not in stored]
        if not todo:
            continue
        learn = [rows[i] for i in stored] + [r for r in bank if r['subject'] == subject and r.get('subcategory') in cats]
        if len({r['subcategory'] for r in learn}) < 2:
            continue
        X = vectors(learn + [rows[i] for i in todo])
        m = model().fit(X[:len(learn)], [r['subcategory'] for r in learn],
                        sample_weight=[4 if r.get('id') in checked else 1 for r in learn])
        labels.update(zip(todo, map(str, m.predict(X[len(learn):]))))
    return labels


def claude_picks(rows, comp):
    """{index: subcategory} from sort_cc.mjs's files; the newest pick of a question wins."""
    picks, checked = {}, checked_ids()
    for f in sorted((HERE / 'subcategories' / 'cc').glob('*.txt'), key=lambda f: f.name.split('-', 1)[1]):
        picks.update(l.split('|', 1) for l in f.read_text(encoding='utf-8').splitlines() if '|' in l)
    return {i: picks[r['id']] for i, r in enumerate(rows)
            if r['id'] not in checked and picks.get(r['id']) in NAMES[comp].get(r['subject'], [])}


def audit(rows, comp, n):
    from sklearn.model_selection import cross_val_predict
    import numpy as np
    checked = checked_ids()
    for subject, cats in NAMES[comp].items():
        at = [r for r in rows if r['subject'] == subject and r['subcategory'] in cats]
        if len(at) < 200:
            continue
        y = np.array([r['subcategory'] for r in at])
        P = cross_val_predict(model(), vectors(at), y, cv=3, method='predict_proba', n_jobs=-1)
        names = np.unique(y)
        gap = P.max(1) - P[np.arange(len(at)), np.searchsorted(names, y)]
        print(f'\n== {subject}: {(gap == 0).mean():.0%} of {len(at)} agree')
        for k in [k for k in np.argsort(-gap) if at[k]['id'] not in checked][:n]:
            q = re.sub(r'\s+', ' ', at[k]['question'])
            print(f"  {at[k]['id']:8} {y[k]} -> {names[P[k].argmax()]} ({gap[k]:.2f}): {q[:150]} | {at[k]['answer'][:40]}")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('bank')
    ap.add_argument('--comp', choices=['sb', 'osb'])
    ap.add_argument('--write', action='store_true')
    ap.add_argument('--claude', action='store_true', help="use Claude's picks (sort_cc.mjs)")
    ap.add_argument('--audit', type=int, metavar='N', help='list the N most doubtful stored subcategories per subject')
    ap.add_argument('--samples', type=int, default=0, help='print N random questions per subcategory')
    a = ap.parse_args()
    comp = a.comp or ('osb' if 'osb' in Path(a.bank).name.lower() else 'sb')

    with open(a.bank, encoding='utf-8', newline='') as f:
        rd = csv.DictReader(f)
        rows = list(rd)
        fields = COLUMNS + [c for c in (rd.fieldnames or []) if c not in COLUMNS]   # extra columns stay (image)
    if a.audit:
        return audit(rows, comp, a.audit)

    labels = tag(rows, comp)
    if a.claude:
        labels.update(claude_picks(rows, comp))
    changed = 0
    for i, r in enumerate(rows):
        r['subcategory'] = r.get('subcategory') or ''
        if i in labels and labels[i] != r['subcategory']:
            r['subcategory'] = str(labels[i])
            changed += 1

    counts = collections.Counter((r['subject'], r['subcategory']) for r in rows)
    for subject, cats in NAMES[comp].items():
        print(f"{subject}: {sum(n for (s, _), n in counts.items() if s == subject)} questions")
        for name in cats:
            print(f'    {counts[(subject, name)]:6d}  {name}')
    print(f'{changed} rows {"changed" if a.write else "would change"}')

    if a.samples:
        rnd = random.Random(0)
        by = collections.defaultdict(list)
        for r in rows:
            if r['subcategory']:
                by[(r['subject'], r['subcategory'])].append(r)
        for k in sorted(by):
            print(f'\n== {k[0]} / {k[1]}')
            for r in rnd.sample(by[k], min(a.samples, len(by[k]))):
                print('  -', re.sub(r'\s+', ' ', r['question'])[:130], '|', r['answer'][:30])

    if a.write:
        with open(a.bank, 'w', newline='', encoding='utf-8') as f:
            w = csv.DictWriter(f, fields); w.writeheader(); w.writerows(rows)


if __name__ == '__main__':
    main()
