#!/usr/bin/env python3
"""Turn a tournament on isobowl.com into rows with the bank's columns.

    curl -s https://isobowl.com/api/tournaments                                  # every tournament: _id, slug, name
    curl -s https://isobowl.com/api/tournaments/<_id>/rounds -o DIR/rounds.json   # round names and numbers
    curl -s https://isobowl.com/api/tournaments/<_id>/rounds/<n>/questions -o DIR/<n>.json     # one file per round
    python importer/isobowl.py DIR --set "ISOBowl MS 2026" --year 2026 --level MS -o rows.csv

then merge_into_bank.py as for a packet (IMPORT_PROMPT.md; its --fixes file takes the hand fixes). Its math is LaTeX
in $$...$$ with formulas in \\mathrm: this turns it into the bank's $...$ and \\text{H}_{2}\\text{O}, escapes dollar
amounts, and puts each item of a numbered list on its own line. "invis" (alternates it accepts without showing them)
goes into accept. Questions with a picture (imageUrl, which holds no usable address, or "is visual" in the text) are
listed and left out: add them by hand to data/visual-bonuses.csv. Two divisions can share packets: compare the files.
"""
import argparse, csv, json, re, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from sbreader import COLUMNS, break_list   # noqa: E402

SUBJECT = {'biology': 'Biology', 'chemistry': 'Chemistry', 'physics': 'Physics', 'math': 'Mathematics',
           'earth_and_space': 'Earth and Space', 'energy': 'Energy', 'computer_science': 'Computer Science'}
MATHRM = re.compile(r'\\mathrm\{((?:[^{}]|\{[^{}]*\})*)\}')
TOKEN = re.compile(r'([_^])(?:\{([^{}]*)\}|(\S))|(\\[a-zA-Z]+|\\ )|((?:[A-Za-z]|\((?:aq|s|l|g)\)|[()](?=[A-Z)_])|\)(?![^(]*$))+)|(.)', re.S)


def _formula(m):
    """\\mathrm{Fe_2O_3(s) + 3CO(g)} -> \\text{Fe}_{2}\\text{O}_{3}\\text{(s)} + 3\\text{CO(g)}"""
    out = ''
    for script, braced, single, command, letters, other in TOKEN.findall(m.group(1)):
        if script:
            out += f'{script}{{{braced or single}}}'
        elif letters:
            out += f'\\text{{{letters}}}'
        else:
            out += command or other
    return out


def math(s):
    s = MATHRM.sub(_formula, s).replace('−', '-').replace('%', '\\%').replace('\\rightarrow', '\\to').strip()
    return re.sub(r'([_^])([A-Za-z0-9]|\\[A-Za-z]+(?![A-Za-z{]))', r'\1{\2}', s)


def clean(s):
    """The site's text -> the bank's: $$...$$ to $...$, other dollar signs escaped, (READ: ...) in square brackets."""
    parts = re.split(r'\$\$', s or '')
    if len(parts) % 2 == 0:
        raise ValueError(f'odd number of $$: {s!r}')
    out = ''
    for i, p in enumerate(parts):
        out += f'${math(p)}$' if i % 2 else p.replace('$', '\\$')
    out = re.sub(r'\(READ: ((?:[^()]|\([^()]*\))*)\)', r'[READ: \1]', out)
    return re.sub(r'[ \t]+', ' ', out).strip()


def alternates(answer, *lists):
    key = lambda t: re.sub(r'\s', '', t).lower()
    seen, out = {key(answer)}, []
    for l in lists:
        for t in (l or '').split(';'):
            t = clean(t)
            if t and key(t) not in seen:
                seen.add(key(t)); out.append(t)
    return '; '.join(out)


def to_row(q, **extra):
    row = dict.fromkeys(COLUMNS, '')
    mc = q['questionFormat'] == 'multiple_choice'
    row.update(num=str(q['questionNumber']), type='BONUS' if q['questionType'] == 'bonus' else 'TOSS-UP',
               subject=SUBJECT[q['subject']], format='Multiple Choice' if mc else 'Short Answer',
               question=break_list(clean(q['questionText'])))
    if mc:
        for k in 'WXYZ':
            row[k.lower()] = clean(q['choice' + k])
        row['answer'] = f"{q['correctChoice']}) {row[q['correctChoice'].lower()]}"
        row['accept'] = alternates(row[q['correctChoice'].lower()], q['accept'], q['invis'])
    else:
        row['answer'] = clean(q['answerText'])
        if q['answerType'] == 'multiselect' and row['answer'] == '0':      # none of the items
            row['answer'] = 'NONE'
        row['accept'] = alternates(row['answer'], '0' if row['answer'] == 'NONE' else '', q['accept'], q['invis'])
    row['reject'] = alternates('', q['doNotAccept'])
    row.update(extra)
    return row


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('dir', type=Path); ap.add_argument('--set', required=True); ap.add_argument('--year', default='')
    ap.add_argument('--level', default='HS'); ap.add_argument('-o', '--out', required=True)
    a = ap.parse_args()
    rows, left = [], []
    for r in json.load(open(a.dir / 'rounds.json', encoding='utf-8'))['rounds']:
        f = a.dir / f"{r['roundNumber']}.json"
        if not r['questionCount'] or not f.exists():
            print(f"{r['name']}: nothing there"); continue
        label = re.sub(r'^(RR|DE) (?=\d)', r'\1', r['name'])
        for q in json.load(open(f, encoding='utf-8'))['questions']:
            if q['imageUrl'] or re.search(r'\bis visual\b', q['questionText']):
                left.append(f"{label} {q['questionType']} {q['questionNumber']}"); continue
            rows.append(to_row(q, set=a.set, year=a.year, level=a.level, round=label))
    with open(a.out, 'w', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, COLUMNS); w.writeheader(); w.writerows(rows)
    print(f'{len(rows)} questions -> {a.out}; {len(left)} with a picture left out: {", ".join(left)}')


if __name__ == '__main__':
    main()
