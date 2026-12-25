"""One statement in Lean, and the texts that Atlas makes from it. The site makes the same ones (site/lean-statement.mjs)."""
import re

IDENT = re.compile(r"[^\W\d⁰-⁹₀-₉²³¹][\w'!?]*(?:\.[^\W\d⁰-⁹₀-₉²³¹][\w'!?]*)*")
BARRED = {"axiom", "constant", "opaque", "unsafe", "partial", "macro", "macro_rules", "syntax", "declare_syntax_cat", "elab", "elab_rules",
          "notation", "notation3", "infix", "infixl", "infixr", "prefix", "postfix", "extern", "export", "implemented_by", "csimp", "initialize",
          "builtin_initialize", "run_cmd", "run_elab", "run_meta", "run_tac", "native_decide", "unseal"}
DECLARES = {"theorem", "lemma", "def", "abbrev", "structure", "class", "inductive", "instance"}
MODIFIERS = {"noncomputable", "private", "protected", "local", "scoped", "simp", "ext", "reducible"}
OPTIONS = {"autoImplicit", "maxHeartbeats", "synthInstance.maxHeartbeats"}
HOLE = re.compile(r":=\s*(?:by\s+)?sorry(?![\w'!?])")
EXAMPLE, DISPROOF = "AtlasExample.assumptions_hold", "AtlasDisproof.statement_is_false"
MEANS = """
open Lean Elab Term Meta in
/-- Says that the assumptions of a statement never hold. It looks for them behind the file's own definitions too, in each part of an "and" and behind "there is". -/
partial def atlasFail (type : Expr) : MetaM Expr := withTransparency .all <| forallTelescope type fun xs body => do
  let env ← getEnv
  let name := body.getAppFn.constName?.getD ``False
  let mut parts := #[]
  if [``And, ``Exists, `ExistsUnique].contains name || (env.getModuleIdxFor? name).isNone then
    if let some next ← unfoldDefinition? body then
      parts := #[← atlasFail (← whnfCore next)]
    else if let some (.inductInfo i) := env.find? name then
      if let [c] := i.ctors then
        if i.numIndices == 0 && !i.isRec then
          parts ← forallTelescope (← inferType (mkAppN (.const c body.getAppFn.constLevels!) body.getAppArgs)) fun fields _ => fields.mapM fun f => do
            let fails ← atlasFail (← inferType f)
            mkForallFVars (fields.filter fun g => fails.containsFVar g.fvarId!) fails
  let fails := (parts.filter (!·.isFalse)).toList
  mkForallFVars xs (fails.tail.foldl mkOr (fails.headD (.const ``False [])))
open Lean Elab Term Meta in
elab "atlas_statement% " x:ident : term => do
  let c ← getConstInfo (← realizeGlobalConstNoOverload x)
  return c.instantiateTypeLevelParams (c.levelParams.map fun _ => .zero)
open Lean Elab Term Meta in
elab "atlas_assumptions_fail% " x:ident : term => do
  let c ← getConstInfo (← realizeGlobalConstNoOverload x)
  atlasFail (c.instantiateTypeLevelParams (c.levelParams.map fun _ => .zero))
"""
TACTICS = {"standard": ["rfl", "assumption", "decide", "simp", "omega", "simp_all", "grind"]}
TACTICS["mathlib"] = [*TACTICS["standard"], "norm_num", "linarith", "positivity", "aesop", "tauto", "ring"]


def need(ok, message):
    if not ok:
        raise ValueError(message)


def without_comments(source):
    out, depth, i = [], 0, 0
    while i < len(source):
        two = source[i:i + 2]
        if two == "/-":
            depth, i = depth + 1, i + 2
        elif two == "-/" and depth:
            depth, i = depth - 1, i + 2
        elif depth:
            out.append("\n" if source[i] == "\n" else "")
            i += 1
        elif two == "--":
            while i < len(source) and source[i] != "\n":
                i += 1
        else:
            out.append(source[i])
            i += 1
    need(not depth, "A comment in the Lean statement does not end")
    return "\n".join(line for line in (x.rstrip() for x in "".join(out).split("\n")) if line) + "\n"


def read_statement(source):
    """The theorem to be proved, the file without comments, its declarations in order and its namespaces."""
    need(not re.search(r'["`\0]', source), "The Lean statement can't hold quotation marks or backticks")
    clean = without_comments(source)
    need(not re.search(r"^\s*#", clean, re.M), "The Lean statement can't run commands that begin with #")
    barred = next((w for w in IDENT.findall(clean) if w in BARRED), None)
    need(not barred, f"The Lean statement can hold imports, definitions and one theorem. It can't use {barred}")
    need(all(o in OPTIONS for o in re.findall(r"^\s*set_option\s+(\S+)", clean, re.M)), "The Lean statement can set only autoImplicit and maxHeartbeats")
    need(IDENT.findall(source).count("sorry") == 1 and len(HOLE.findall(source)) == 1,
         "The Lean statement needs exactly one sorry, as the proof of its last theorem")
    scopes, declared, namespaces = [], [], []
    for line in clean.split("\n"):
        found = IDENT.findall(line)
        first, rest = (found[0], found[1:]) if found else (None, [])
        if first in ("namespace", "section", "mutual") or first == "noncomputable" and rest[:1] == ["section"]:
            name = rest[0] if first == "namespace" and rest else None
            need(first != "namespace" or name, "A namespace in the Lean statement has no name")
            scopes.append(name)
            namespaces += [name] if name else []
            continue
        if first == "end":
            need(scopes, "The Lean statement ends a section that it did not open")
            scopes.pop()
            continue
        at = next((i for i, w in enumerate(found) if w in DECLARES), -1)
        if at < 0 or any(w not in MODIFIERS for w in found[:at]):
            continue
        kind = found[at]
        after = re.match(r"\s+(" + IDENT.pattern + ")", line[line.index(kind) + len(kind):])
        declared.append((kind, ".".join([*filter(None, scopes), after[1]]) if after else None))
    need(declared and declared[-1][0] in ("theorem", "lemma") and declared[-1][1], "The Lean statement must end with the theorem to be proved")
    return declared[-1][1], clean, declared, namespaces


def blind_text(source):
    """The statement as a blind reader sees it: no comments, and neutral names for everything that the file itself names."""
    theorem, clean, declared, namespaces = read_statement(source)
    names, spaces, n = {}, {}, 0
    for _, name in declared:
        if name:
            n += name != theorem
            parts = name.split(".")
            for i in range(len(parts) - 1, -1, -1):
                names.setdefault(".".join(parts[i:]), "target" if name == theorem else f"d{n}")
    for s in namespaces:
        spaces.setdefault(s, f"n{len(spaces) + 1}")

    def neutral(m):
        parts = m[0].split(".")
        for i in range(len(parts), 0, -1):
            known = names.get(".".join(parts[:i]))
            if known:
                return ".".join([known, *parts[i:]])
        return m[0]

    return "\n".join(IDENT.sub((lambda m: spaces.get(m[0]) or names.get(m[0]) or m[0]) if re.match(r"\s*(?:namespace|end|open)\b", line) else neutral, line)
                     for line in clean.split("\n"))


def automatic_proof(source, profile):
    """The attempt that Atlas makes on its own, in place of the sorry."""
    tries = "\n".join(f"    | ({t}; done)" for t in TACTICS[profile])
    proof = ":= by\n  first\n" + tries + "\n    | (intros; first\n" + tries.replace("    |", "      |") + ")"
    return HOLE.sub(lambda _: proof, source)


def _about(name, meaning, source, proof):
    text = "import Lean\n" + source.rstrip("\n") + "\n" + MEANS + f"theorem _root_.{name} : ¬ ({meaning} {read_statement(source)[0]}) := "
    return text + "by sorry\n", text + proof.rstrip("\n") + "\n"


def example_files(source, proof):
    """Challenge and solution for the author's worked example: values for which every assumption of the statement holds."""
    return _about(EXAMPLE, "atlas_assumptions_fail%", source, proof)


def disproof_files(source, proof):
    """Challenge and solution for a proof that the statement is false."""
    return _about(DISPROOF, "atlas_statement%", source, proof)
