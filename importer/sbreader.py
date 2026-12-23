#!/usr/bin/env python3
"""Turn a set from sbreader.org into rows with the bank's columns.

    curl -s https://sbreader.org/data/meta.json                 # every set: slug, name, count, v
    curl -s 'https://sbreader.org/data/bank/<slug>.json?v=<v>' -o <slug>.json
    python importer/sbreader.py <slug>.json --set "MOOSE MS 2026" --year 2026 --level MS -o rows.csv

then merge_into_bank.py as for a packet (IMPORT_PROMPT.md). The site's text is plain, so this
puts the math it can recognize into LaTeX (x^2, 10^-8, CH4, SO4^2-) and each item of a numbered
list on its own line. Its "energy" group also holds computer science and general science:
sort those rows by hand (or with a classifier trained on the bank) afterwards.
"""
import argparse, csv, json, re

COLUMNS = ['id', 'set', 'year', 'level', 'round', 'num', 'type', 'subject', 'format',
           'question', 'w', 'x', 'y', 'z', 'answer', 'accept', 'reject', 'notes', 'subcategory']
SUBJECT = {'bio': 'Biology', 'chem': 'Chemistry', 'phys': 'Physics', 'math': 'Mathematics',
           'ess': 'Earth and Space', 'energy': 'Energy'}

ELEMENTS = set('''H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr
Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Sm Eu Gd Dy Er Yb Lu Hf Ta W Re Os Ir Pt Au Hg
Tl Pb Bi Rn Ra Th U Pu'''.split())
SINGLE = {'H2', 'O2', 'N2', 'F2', 'Cl2', 'Br2', 'I2', 'O3', 'P4', 'S8', 'C60'}      # one-element molecules (not B12, K2, T4)
PART = r'(?:[A-Z][a-z]?\d*|\((?:[A-Z][a-z]?\d*)+\)\d*)'
FORMULA = re.compile(r'(?<![\w$\\^_{.-])(' + PART + r'+)(?:\^\(?(\d*[+-]|[+-]\d*)\)?)?(?![\w^]|[+-]?\d)')
SUP = dict(zip('⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻ⁿ', '0123456789+-n'))
SUB = dict(zip('₀₁₂₃₄₅₆₇₈₉₊₋ₙ', '0123456789+-n'))


def _formula(m):
    f, charge = m.group(1), m.group(2)
    nums = re.findall(r'\d+', f)
    atoms = re.findall(r'[A-Z][a-z]?', f)
    if not all(a in ELEMENTS for a in atoms):
        return m.group(0)
    if not nums and not charge:
        return m.group(0)
    if any(n[0] == '0' or n == '1' or int(n) > 80 for n in nums):      # H1N1, IC90
        return m.group(0)
    if len(atoms) == 1 and nums and f not in SINGLE and not charge:
        return m.group(0)
    if re.fullmatch(r'H\d+N\d+|[SN]N\d|SP\d?|PS\d|IC\d+|HB\d*|PH\d?|CP\d+|IN\d*|I|V\d*|OF\d', f) and f != 'PH3':
        return m.group(0)
    body = re.sub(r'\d+', lambda d: '}_{' + d.group(0) + r'}\text{', f)
    body = (r'\text{' + body + '}').replace(r'\text{}', '')
    return '$' + body + ('^{' + charge + '}' if charge else '') + '$'


def _balanced(s, i):
    """End of the bracket that opens at s[i], or -1."""
    close, depth = {'(': ')', '{': '}'}[s[i]], 0
    for j in range(i, min(len(s), i + 60)):
        depth += (s[j] == s[i]) - (s[j] == close)
        if not depth:
            return j
    return -1


EXP = re.compile(r'[+-]?\d{1,3}(?:,\d{3})+(?!\d)|[+-]?\d+(?:\.\d+)?(?:[+-](?!\s*[\w(]))?(?![\w])|[+-]?\d*[a-zA-Zα-ω](?![\w^_])|[+-](?!\w)|[+-]?\d+')


def _scripts(s):
    out, i = '', 0
    while i < len(s):
        c = s[i]
        if c == '$':                                      # already math
            j = s.find('$', i + 1)
            if j < 0:
                return out + s[i:]
            out += s[i:j + 1]; i = j + 1; continue
        isotope = re.match(r'\^\(\d+\)[A-Z]', s[i:])
        if c in '^_' and (isotope or out and not out[-1].isspace()) and i + 1 < len(s):
            arg = None
            if s[i + 1] in '({':
                j = _balanced(s, i + 1)
                if j > 0 and '$' not in s[i:j]:
                    arg, end = s[i + 2:j], j + 1
            if arg is None:
                m = EXP.match(s, i + 1)
                if m:
                    arg, end = m.group(0), m.end()
            if arg and '\n' not in arg:
                while re.search(r'[\^_](\(([^()]*)\)|[+-]?\w+)', arg) and '{' not in arg:
                    arg = re.sub(r'([\^_])(?:\(([^()]*)\)|([+-]?\w+))', lambda m: m[1] + '{' + (m[2] or m[3]) + '}', arg)
                base = re.search(r'(?<![A-Za-z\d/.$])(?:\d+(?:\.\d+)?)?[a-zA-Zα-ωΔΩΦΨ]?$', out)
                b = base.group(0) if base else ''
                script = c + '{' + arg + '}'
                if out.endswith('$') and not out.endswith('\\$'):
                    out = out[:-1] + script + '$'
                elif re.search(r'\$[a-zA-Zα-ω]$', out):          # x^2y^3
                    out = out[:-2] + out[-1] + script + '$'
                elif b:
                    out = out[:len(out) - len(b)] + '$' + b + script + '$'
                else:
                    out += '$' + script + '$'
                i = end; continue
        out += c; i += 1
    return out


def texify(s):
    """Plain text with x^2, 10^-8, CH4, SO4^2- → the bank's LaTeX. Leaves anything it isn't sure of."""
    s = (s or '').replace('−', '-')
    if '$' in s:                                          # dollar amounts (fix_latex escapes them), or LaTeX already
        return s
    for table, mark in ((SUP, '^'), (SUB, '_')):
        s = re.sub('[' + ''.join(table) + ']+', lambda m: (mark if s[max(0, m.start() - 1)] != mark else '') + '{' + ''.join(table[c] for c in m.group(0)) + '}'
                   if m.start() and not s[m.start() - 1].isspace() else m.group(0), s)
    s = FORMULA.sub(_formula, s)
    s = _scripts(s)
    return re.sub(r'(?<!\\)\$\$', '', s)


def break_list(q):
    """'... of the following: 1) A; 2) B; 3) C' → each item on its own line."""
    for style in (r'{}\)', r'{}\.'):
        for labels in ([str(i) for i in range(1, 13)], ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII']):
            at, pos = [], 0
            for l in labels:
                m = re.compile(r'(?:^|(?<=[\s:;,.?]))\(?' + style.format(l) + r'\s+(?=\S)').search(q, pos)
                if not m:
                    break
                at.append(m.start()); pos = m.end()
            if len(at) >= 2:
                parts = [q[a:b].strip() for a, b in zip([0] + at, at + [len(q)])]
                mid = [re.sub(r'\s*(?:[;,]|[;,]?\s*(?<![a-z] )\band)$', '', p) for p in parts[1:-1]]
                return '\n'.join([parts[0]] * bool(parts[0]) + mid + parts[-1:])
    return q


def alternates(a, *lists):
    seen, out = {re.sub(r'\W', '', a).lower()}, []
    for l in lists:
        for t in l or []:
            t = re.sub(r'\s+', ' ', t).strip()
            k = re.sub(r'\s', '', t).lower()
            if t and k not in seen and '|' not in t and ';' not in t:
                seen.add(k); out.append(texify(t))
    return '; '.join(out)


def to_row(q, **extra):
    """One sbreader question → a bank row (no ID, no subcategory)."""
    c, a = q.get('c') or {}, q['a']
    mc = q['f'] == 'MC' and all(c.get(k) for k in 'WXYZ')
    row = dict.fromkeys(COLUMNS, '')
    row.update(num=str(q.get('n') or ''), type='BONUS' if q['qt'] == 'bonus' else 'TOSS-UP', subject=SUBJECT[q['s']],
               format='Multiple Choice' if mc else 'Short Answer',
               question=texify(break_list(re.sub(r'[ \t]+', ' ', q['q']).strip())))
    if mc:
        for k in 'WXYZ':
            row[k.lower()] = texify(re.sub(r'\s+', ' ', c[k]).strip())
        l = a.get('l')
        row['answer'] = f'{l}) {row[l.lower()]}' if l else texify(a['t'])
    else:
        row['answer'] = texify(re.sub(r'\s+', ' ', a.get('t') or '').strip())
    row['accept'] = alternates(row['answer'], a.get('ac'), a.get('ax') if not mc else None)
    row['reject'] = alternates('', a.get('rj'))
    row.update(extra)
    return row


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('file'); ap.add_argument('--set', required=True); ap.add_argument('--year', default='')
    ap.add_argument('--level', default='HS'); ap.add_argument('-o', '--out', required=True)
    a = ap.parse_args()
    rows, skipped = [], 0
    for p in json.load(open(a.file, encoding='utf-8')):
        rnd = p['rl'].replace('Round Robin ', 'RR').replace('Double Elimination ', 'DE')
        for i, q in enumerate(p['q']):
            if q.get('im') or not q['a'].get('t'):        # pictures: a visual bonus, add it by hand
                skipped += 1; continue
            q['n'] = q.get('n') or i // 2 + 1
            rows.append(to_row(q, set=a.set, year=a.year, level=a.level, round=rnd))
    with open(a.out, 'w', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, COLUMNS); w.writeheader(); w.writerows(rows)
    print(f'{len(rows)} questions, {skipped} skipped (picture or no answer) -> {a.out}')


if __name__ == '__main__':
    main()
