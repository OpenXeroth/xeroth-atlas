"""Recover printed-test receipts with arbitrary-precision distribution tails."""

import re
from decimal import Decimal
from mpmath import mp


def reported_probability(inputs):
    context = mp.clone()
    context.dps = 60
    parts = inputs["counts"].lower().split()
    degrees = {"z": 0, "r": 1, "t": 1, "f": 2, "chi2": 1, "q": 1, "qb": 1}
    if (not parts or len(inputs["counts"]) > 80 or parts[0] not in degrees
            or len(parts) != degrees[parts[0]] + 2 or inputs["rule"] != "conventional-tails"):
        raise ValueError("Invalid reported test")
    kind = parts[0]

    def decimal(raw):
        if not re.fullmatch(r"-?(?:[0-9]{1,4}(?:\.[0-9]{1,8})?|\.[0-9]{1,8})", raw):
            raise ValueError("Invalid printed decimal")
        number = Decimal(raw)
        return context.mpf(str(number)), context.power(10, number.as_tuple().exponent)/2

    df_args = parts[1:-1]
    df_half = 0
    if kind == "t" and re.fullmatch(r"[1-9][0-9]{0,3}\.[0-9]{1,8}", df_args[0]):
        df, df_half = decimal(df_args[0])
        if df > 1000:
            raise ValueError("Degrees of freedom outside the supported range")
        dfs = [df]
    else:
        if any(not re.fullmatch(r"[1-9][0-9]{0,3}", x) or int(x)>1000 for x in df_args):
            raise ValueError("Invalid degrees of freedom")
        dfs = list(map(int, df_args))
    stat, half = decimal(parts[-1])
    two_sided = kind in {"r", "z", "t"}
    if (not two_sided and stat < 0) or abs(stat) > (1 if kind == "r" else 1000):
        raise ValueError("Invalid statistic")
    lo, hi = max(0, abs(stat)-half), abs(stat)+half
    if kind == "r":
        hi = min(1, hi)

    def tail(x, df_offset=0):
        if kind == "z":
            return context.erfc(x/context.sqrt(2))
        df = context.mpf(dfs[0]) + df_offset
        if kind == "t":
            return context.betainc(df/2, context.mpf("0.5"), 0, df/(df+x*x), regularized=True)
        if kind == "r":
            return context.betainc(df/2, context.mpf("0.5"), 0, 1-x*x, regularized=True)
        if kind == "f":
            df2 = context.mpf(dfs[1])
            return context.betainc(df2/2, df/2, 0, df2/(df2+df*x), regularized=True)
        return context.gammainc(df/2, x/2, context.inf, regularized=True)

    match = re.fullmatch(r"(<=|>=|=|<|>)?\s*(\S+)", inputs["reported"].strip())
    if not match:
        raise ValueError("Invalid probability")
    relation = match[1] or "="
    p, margin = decimal(match[2])
    if not 0 <= p <= 1:
        raise ValueError("Probability out of bounds")
    low, high = tail(hi, df_half), tail(lo, -df_half)
    if relation.startswith("<"):
        comparisons = [(p, low)]
    elif relation.startswith(">"):
        comparisons = [(high, p)]
    else:
        comparisons = [(p+margin, low), (high, p-margin)]
    def compare(a, b):
        tol = context.mpf("1e-11")*max(abs(a), abs(b), context.mpf("1e-280"))
        return 0 if abs(a-b) <= tol else (1 if a>b else -1)
    signs = [compare(a,b) for a,b in comparisons]
    if -1 not in signs and 0 in signs:
        raise ValueError("Unresolved endpoint")
    compatible = -1 not in signs
    return {"conclusion": "compatible" if compatible else "incompatible",
            "tail": "two-sided" if two_sided else "upper"}, compatible
