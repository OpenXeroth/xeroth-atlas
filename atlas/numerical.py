"""Independently recover the arithmetic in an Atlas numerical evidence attachment."""

from decimal import Decimal
from fractions import Fraction
from math import ceil, comb, floor
import re
import json

from .reported_test import reported_probability


def fisher(inputs):
    rows = [line.split() for line in inputs["counts"].splitlines()]
    if len(rows) != 2 or any(
        len(row) != 2 or any(not re.fullmatch(r"[0-9]{1,4}", value) for value in row)
        for row in rows
    ):
        raise ValueError("Fisher exact requires four integer counts")
    table = [list(map(int, row)) for row in rows]
    (a, b), (c, d) = table
    n, r, col = a + b + c + d, a + b, a + c
    if min(a, b, c, d) < 0 or not 1 <= n <= 2500:
        raise ValueError("Invalid numerical receipt counts")
    masses = {
        x: comb(col, x) * comb(n - col, r - x)
        for x in range(max(0, r + col - n), min(r, col) + 1)
    }
    rule = inputs["rule"]
    if rule not in ("two-sided", "less", "greater"):
        raise ValueError("Invalid Fisher tail")
    mass = sum(
        m
        for x, m in masses.items()
        if (
            m <= masses[a]
            if rule == "two-sided"
            else x <= a
            if rule == "less"
            else x >= a
        )
    )
    p = Fraction(mass, sum(masses.values()))
    match = re.fullmatch(
        r"(<=|>=|<|>)?\s*([0-9]{1,18}(?:\.[0-9]{1,18})?(?:[eE][+-]?[0-9]{1,3})?)",
        inputs["reported"],
    )
    if not match:
        raise ValueError("Invalid reported probability")
    relation, value = match.groups()
    number = Decimal(value)
    threshold = Fraction(number)
    if not 0 <= threshold <= 1:
        raise ValueError("Invalid probability")
    if relation:
        compatible = {
            "<": p < threshold,
            "<=": p <= threshold,
            ">": p > threshold,
            ">=": p >= threshold,
        }[relation]
    else:
        unit = Fraction(10) ** number.as_tuple().exponent
        compatible = abs(p - threshold) <= unit / 2
    return {
        "p_exact": {"numerator": str(p.numerator), "denominator": str(p.denominator)},
        "possible_tables": len(masses),
    }, compatible


def pooled(inputs):
    if inputs["rule"] not in ("up", "either"):
        raise ValueError("Invalid tie rule")

    def interval(n, printed):
        if not re.fullmatch(r"(?:0(?:\.[0-9]{1,6})?|1(?:\.0{1,6})?)", printed):
            raise ValueError("Invalid printed proportion")
        p = Decimal(printed)
        h = Fraction(10) ** p.as_tuple().exponent / 2
        low, high = n * (Fraction(p) - h), n * (Fraction(p) + h)
        return max(0, ceil(low)), min(
            n, floor(high) if inputs["rule"] == "either" else ceil(high) - 1
        )

    lines = inputs["counts"].splitlines()
    if not 2 <= len(lines) <= 100:
        raise ValueError("Invalid subgroup count")
    size, lo, hi = 0, 0, 0
    impossible = []
    for i, line in enumerate(lines, 1):
        raw, p = line.split()
        if not re.fullmatch(r"[1-9][0-9]{0,7}", raw):
            raise ValueError("Invalid subgroup size")
        n = int(raw)
        size += n
        a, b = interval(n, p)
        if a > b:
            impossible.append(i)
        lo += a
        hi += b
    if size > 100_000_000:
        raise ValueError("Numerical receipt exceeds population limit")
    a, b = interval(size, inputs["reported"])
    cross = [max(a, lo), min(b, hi)]
    common = cross if not impossible and cross[0] <= cross[1] else None
    return {
        "size": size,
        "impossible": impossible,
        "subgroups": None if impossible else [lo, hi],
        "pooled": None if a > b else [a, b],
        "common": common,
    }, common is not None


def check_receipt(receipt):
    keys = {"checker", "input", "output", "scope", "source", "locator"}
    if (
        not isinstance(receipt, dict)
        or set(receipt) != keys
        or receipt["checker"] != "atlas-numerical-evidence/1"
        or not isinstance(receipt["source"], str)
        or not receipt["source"].startswith(("http://", "https://"))
        or not isinstance(receipt["locator"], str)
        or not receipt["locator"]
    ):
        raise ValueError("Invalid numerical receipt scope or source")
    inputs = receipt["input"]
    if (
        not isinstance(inputs, dict)
        or not all(isinstance(value, str) for value in inputs.values())
        or set(inputs) != {"method", "counts", "reported", "rule", "expected"}
        or len(inputs["counts"]) > 5000
        or len(inputs["reported"]) > 32
    ):
        raise ValueError("Invalid numerical receipt inputs")
    scope = ("Internal consistency of a printed test statistic and probability"
             if inputs["method"] == "reported-significance/v1" else "Arithmetic on the supplied counts")
    if receipt["scope"] != scope:
        raise ValueError("Invalid numerical receipt scope")
    method = {"reported-significance/v1": reported_probability, "fisher-exact/v1": fisher, "rounded-pooled-counts/v1": pooled}.get(
        inputs["method"]
    )
    if not method:
        raise ValueError("Unknown numerical receipt method")
    result, compatible = method(inputs)
    if json.dumps(result, sort_keys=True) != json.dumps(
        receipt["output"], sort_keys=True
    ) or inputs["expected"] != ("compatible" if compatible else "incompatible"):
        raise ValueError("Numerical receipt does not reproduce")
