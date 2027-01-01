#!/usr/bin/env python3
"""Sort every question of the banks into subcategories again, from the hand-checked ones (checked.csv).

    python importer/subcategories/resort.py --cache DIR             only prints how often it's right
    python importer/subcategories/resort.py --cache DIR --write     and writes the banks and unsure.txt

Only for when the list itself changes, or after many more questions are checked by hand: it replaces every stored
subcategory but the hand-checked ones, Edit-tab fixes included (add those to checked.csv first). New imports are
done by tag_subcategories.py.

How: each question becomes a vector from a small language model (bge-base-en-v1.5, quantized, on the processor:
about 15 minutes for all ~117,000 on 4 cores, kept in --cache), plus word cues (cues.py); per subject, a logistic
regression learns from the hand-checked questions. Ocean Science Bowl has few of those, so there the stored
subcategories count too, a little. The printed scores leave the sample (sample = yes) out of the learning;
what's written learns from it too.
Needs: pip install --break-system-packages scikit-learn onnxruntime 'tokenizers<1'
"""
import argparse, csv, os, re, sys, urllib.request
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

os.environ.setdefault('OPENBLAS_NUM_THREADS', '1'); os.environ.setdefault('OMP_NUM_THREADS', '1')   # one thread a process is far faster here
import numpy as np   # noqa: E402

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent)]
from cues import CUES                       # noqa: E402
from subcategory_rules import NAMES         # noqa: E402
from tag_subcategories import model         # noqa: E402

DATA = HERE.parent.parent / 'data'
FILES = {'questions': 'sb', 'visual-bonuses': 'sb', 'osb-questions': 'osb', 'doe-questions': 'sb', 'practice-questions': 'sb'}
MODEL = 'https://huggingface.co/Xenova/bge-base-en-v1.5/resolve/main/'
UNSURE = 0.55    # questions the model gives its pick less than this go in unsure.txt


def read(p):
    with open(p, encoding='utf-8', newline='') as f:
        rd = csv.DictReader(f)
        return list(rd), rd.fieldnames


def text_of(r):
    q = re.sub(r'\$|\\text|\\mathrm|[{}]', '', r['question'])
    if len(q) > 520:
        q = q[:260] + ' ... ' + q[-260:]
    return f"{q} {' ; '.join(r[k] for k in 'wxyz' if r[k])[:200]} Answer: {r['answer'][:80]}"


def embed(job):
    """Vectors for one part of the questions; a part already in the cache is read back."""
    cache, part, texts = job
    out = cache / f'vectors-{part}.npz'
    if out.exists():
        z = np.load(out, allow_pickle=False)
        if list(z['texts']) == texts:
            return z['v']
    import onnxruntime as ort
    from tokenizers import Tokenizer
    tok = Tokenizer.from_file(str(cache / 'tokenizer.json')); tok.enable_truncation(128); tok.enable_padding()
    so = ort.SessionOptions(); so.intra_op_num_threads = 1
    net = ort.InferenceSession(str(cache / 'model_quantized.onnx'), so)
    V = np.zeros((len(texts), 768), np.float16)
    order = np.argsort([len(t) for t in texts])
    for a in range(0, len(texts), 32):
        at = order[a:a + 32]; e = tok.encode_batch([texts[i] for i in at])
        ids = np.array([x.ids for x in e]); mask = np.array([x.attention_mask for x in e])
        h = net.run(None, {'input_ids': ids, 'attention_mask': mask, 'token_type_ids': ids * 0})[0][:, 0]
        V[at] = h / np.linalg.norm(h, axis=1, keepdims=True)
    np.savez(out, v=V, texts=np.array(texts))
    return V


def cue_scores(r, subject, names):
    t = re.sub(r'\$|\\text|\\mathrm|[{}]', '', r['question'] + ' ' + ' '.join(r[k] for k in 'wxyz'))
    pats = [re.compile(CUES[subject][n], re.I) if n in CUES[subject] else None for n in names]
    return [0 if p is None else min(2, len(p.findall(t))) * .5 + bool(p.search(r['answer'])) for p in pats]


def sort_subject(job):
    """(right, of, picks, how sure): `right` measured on the sample with the sample left out of the learning."""
    comp, subject, rows, V, checked = job
    names = NAMES[comp][subject]
    M = V.astype(np.float32) * 4
    if comp == 'sb' and subject in CUES:
        M = np.hstack([M, np.array([cue_scores(r, subject, names) for r in rows], np.float32)])
    hand = np.array([r['id'] in checked for r in rows]); sample = np.array([r['id'] in checked and checked[r['id']]['sample'] == 'yes' for r in rows])
    y = np.array([checked[r['id']]['subcategory'] if r['id'] in checked else r['subcategory'] for r in rows])
    weight = np.where(hand, 3.0, .1 if comp == 'osb' else 0) * np.isin(y, names)

    def fit(use):
        return model().fit(M[use], y[use], sample_weight=weight[use])
    test = fit((weight > 0) & ~sample).predict(M[sample])
    ok = [p == c['subcategory'] or p in c['also'].split(' / ') for p, c in zip(test, (checked[r['id']] for r, s in zip(rows, sample) if s))]
    m = fit(weight > 0); P = m.predict_proba(M)
    pick, sure = m.classes_[P.argmax(1)], P.max(1)
    return sum(ok), len(ok), np.where(hand, y, pick), np.where(hand, 1, sure)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--cache', type=Path, required=True, help='folder for the language model and its vectors')
    ap.add_argument('--write', action='store_true')
    a = ap.parse_args()
    a.cache.mkdir(parents=True, exist_ok=True)
    for f in ('onnx/model_quantized.onnx', 'tokenizer.json'):
        to = a.cache / Path(f).name
        if not to.exists():
            urllib.request.urlretrieve(MODEL + f, to)
    banks = {f: read(DATA / f'{f}.csv') for f in FILES}
    rows = [(f, r) for f, (rs, _) in banks.items() for r in rs]
    checked = {r['id']: r for r in read(HERE / 'checked.csv')[0]}

    n = 4
    with ProcessPoolExecutor(n) as ex:
        V = np.zeros((len(rows), 768), np.float16)
        for p, v in enumerate(ex.map(embed, [(a.cache, p, [text_of(r) for _, r in rows[p::n]]) for p in range(n)])):
            V[p::n] = v
        jobs, where = [], []
        for comp, subjects in NAMES.items():
            for s in subjects:
                at = [i for i, (f, r) in enumerate(rows) if FILES[f] == comp and r['subject'] == s]
                mine = {k: c for k, c in checked.items() if c['comp'] == comp}
                where.append(at); jobs.append((comp, s, [rows[i][1] for i in at], V[at], mine))
        results = list(ex.map(sort_subject, jobs))

    unsure, changed = [], 0
    for (comp, subject, *_), at, (ok, of, picks, sure) in zip(jobs, where, results):
        print(f'{comp:3} {subject:22} {ok}/{of} = {ok / max(1, of):.1%} right on the sample, {(sure < UNSURE).mean():.0%} of {len(at)} unsure')
        for i, p, c in zip(at, picks, sure):
            changed += rows[i][1]['subcategory'] != p
            rows[i][1]['subcategory'] = str(p)
            if c < UNSURE:
                unsure.append((c, rows[i][0] not in ('questions', 'visual-bonuses', 'osb-questions'), rows[i][1]['id']))
    print(f'{changed} rows {"changed" if a.write else "would change"}; {len(unsure)} unsure')
    if a.write:
        for f, (rs, fields) in banks.items():
            with open(DATA / f'{f}.csv', 'w', newline='', encoding='utf-8') as out:
                w = csv.DictWriter(out, fields); w.writeheader(); w.writerows(rs)
        # The tournament banks first, then the DOE rounds and practice banks; least sure first in each.
        ids = [i for _, _, i in sorted(unsure, key=lambda u: (u[1], u[0]))]
        (HERE / 'unsure.txt').write_text('\n'.join(ids) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
