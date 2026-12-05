"""Reconstruct the anonymous arithmetic statement from the checked Lean source during recovery."""
import re


def anonymous_declaration(source, theorem):
    if not isinstance(source, str) or any(mark in source for mark in ('/-', '"', '`')):
        return None
    clean = re.sub(r"--[^\n]*", "", source)
    name = r"[A-Za-z_][A-Za-z_0-9]*(?:\.[A-Za-z_][A-Za-z_0-9]*)*"
    header = re.fullmatch(
        rf"((?:[ \t]*(?:import {name}|namespace {name}|set_option autoImplicit false)?[ \t]*\n)*)"
        rf"[ \t]*theorem\s+({name})\s+(.+?)\s*:=\s*by\s+sorry\s*(?:end(?:[ \t]+{name})?\s*)*",
        clean, re.DOTALL)
    if not header:
        return None
    scopes = re.findall(r"^\s*namespace\s+(" + name + ")", header[1], re.MULTILINE)
    if ".".join([*scopes, header[2]]) != theorem:
        return None
    rest = header[3].strip()
    names = {}
    anonymous = []

    def expression(text):
        text = " ".join(text.split())
        if not text or not re.fullmatch(r"[A-Za-z0-9_ ()+*%<>=^/≤≥≠∧∨¬→↔-]+", text):
            return None
        for word in re.findall(r"[A-Za-z_][A-Za-z0-9_]*", text):
            if word not in names and word not in {"Nat", "Int", "True", "False"}:
                return None
        return re.sub(r"[A-Za-z_][A-Za-z0-9_]*", lambda m:names.get(m[0], m[0]), text)

    while rest.startswith("("):
        group = re.match(r"\(\s*([A-Za-z_][A-Za-z_0-9]*(?:\s+[A-Za-z_][A-Za-z_0-9]*)*)\s*:\s*([^()]+)\)\s*", rest)
        if not group:
            return None
        raw_names = group[1].split()
        typ = expression(group[2])
        if not typ or any(n in names or n in {"Nat","Int","True","False"} for n in raw_names) or len(set(raw_names))!=len(raw_names):
            return None
        for n in raw_names:
            names[n] = "v" + str(len(names)+1)
        anonymous.append("(" + " ".join(names[n] for n in raw_names) + " : " + typ + ")")
        rest = rest[group.end():]
    if not rest.startswith(":"):
        return None
    body = expression(rest[1:].strip())
    if not body:
        return None
    return " ".join(["theorem anonymous_target", *anonymous, ":", body])
