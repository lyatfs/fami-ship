# Adapted from TFVN src/train/step_4_eval.py; see LICENSE-TFVN.
import unicodedata

def ed(a,b):
    prev=list(range(len(b)+1))
    for i,x in enumerate(a,1):
        row=[i]
        for j,y in enumerate(b,1):
            row.append(min(row[-1]+1,prev[j]+1,prev[j-1]+(x!=y)))
        prev=row
    return prev[-1]

def strip_diacritics(w):
    """Remove Vietnamese tone/vowel marks (NFD + drop combining marks, đ->d). Mirrored in step_4_inference.rs."""
    w = unicodedata.normalize("NFD", w).replace("đ", "d").replace("Đ", "D")
    return "".join(c for c in w if not unicodedata.combining(c))

def lcs_segments(a, b):
    """Word-level LCS alignment -> list of (i1, i2, j1, j2, equal). Mirrored exactly in step_4_inference.rs."""
    n, m = len(a), len(b)
    dp = [[0] * (m + 1) for _ in range(n + 1)]
    for i in range(n - 1, -1, -1):
        for j in range(m - 1, -1, -1):
            dp[i][j] = dp[i + 1][j + 1] + 1 if a[i] == b[j] else max(dp[i + 1][j], dp[i][j + 1])
    segs, i, j, si, sj = [], 0, 0, 0, 0
    while i < n and j < m:
        if a[i] == b[j]:
            if (si, sj) != (i, j): segs.append((si, i, sj, j, False))
            segs.append((i, i + 1, j, j + 1, True)); i += 1; j += 1; si, sj = i, j
        elif dp[i + 1][j] >= dp[i][j + 1]: i += 1
        else: j += 1
    if (si, sj) != (n, m): segs.append((si, n, sj, m, False))
    return segs

def align_guard(inp, out, max_in, max_out, retone=False, one_to_one=False):
    """Keep the INPUT except where the model made a small local rewrite: a non-matching span of <= max_in
    input words replaced by 1..max_out output words. Pure insertions/deletions and long rewrites
    (hallucinations, repeated words, dropped words) are rejected -> input words kept."""
    a, b = inp.split(), out.split(); res = []
    # retone: align on diacritic-stripped keys, so re-toning an untoned word ("khong" -> "không") counts as a
    # match and the output word is kept, however long the re-toned span is. Other rules unchanged.
    ka, kb = ([strip_diacritics(w) for w in a], [strip_diacritics(w) for w in b]) if retone else (a, b)
    for i1, i2, j1, j2, eq in lcs_segments(ka, kb):
        # one_to_one: a mismatched span with the same number of words on both sides (word-by-word substitutions,
        # e.g. "e ko bik" -> "em không biết") is accepted whatever its length
        if eq or (0 < i2 - i1 <= max_in and 0 < j2 - j1 <= max_out) or (one_to_one and i2 - i1 == j2 - j1): res += b[j1:j2]
        else: res += a[i1:i2]
    return " ".join(res)

def guard(inp, out, vocab, max_edit, repair, align=None, retone=False):
    if align: out = align_guard(inp, out, align[0], align[1], retone, len(align) > 2 and align[2])
    if repair:
        iw, ow = inp.split(), out.split()
        if len(iw) == len(ow):
            out = " ".join(o if (o in vocab or o == i or (retone and strip_diacritics(o) == strip_diacritics(i))) else i
                           for i, o in zip(iw, ow))
    if max_edit is not None:
        r = len(out) / max(1, len(inp))
        if ed(inp, out) / max(1, len(inp)) > max_edit or not (0.6 <= r <= 1.8): return inp
    return out
