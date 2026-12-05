import LeanExport.Parse
import Lean.Util.FoldConsts
import Lean.Data.Json

open Lean

/-- Read only the same exported data that the comparator consumed. Do not load the
    contributor's module. Keep the fixed statement distinct from the submitted proof. -/
private def references (file target : String) (statement : Bool) : IO Json := do
  let handle ← IO.FS.Handle.mk file .read
  let env ← LeanExport.parseStream (.ofHandle handle)
  let some (.thmInfo thm) := env.constMap[target.toName]?
    | throw <| IO.userError "Missing target theorem in checked export"
  let expr := if statement then thm.type else thm.value
  let mut names : Array String := #[]
  let mut total := 0
  for name in expr.getUsedConstants do
    let some decl := env.constMap[name]?
      | throw <| IO.userError "Unresolved declaration in checked export"
    let relevant := match decl with
      | .defnInfo _ => statement
      | .thmInfo _ => !statement
      | _ => false
    if relevant then
      total := total + 1
      -- Publish conventional names losslessly. Count omitted names explicitly.
      let label := name.toString
      if label.length ≤ 240 && label.toName == name &&
          (label.splitOn ".").all (fun s => !s.isEmpty &&
            (s.toList.head!.isAlpha || s.toList.head! == '_') &&
            s.toList.all (fun c => c.isAlphanum || c == '_')) then
        names := names.push label
  let listed := (names.qsort (· < ·)).take 64
  return Json.mkObj [("names", toJson listed), ("omitted", toJson (total - listed.size))]

def main (args : List String) : IO Unit := do
  let [target, challenge, solution] := args | throw <| IO.userError "Expected target and two exports"
  let defs ← references challenge target true
  let thms ← references solution target false
  IO.println <| (Json.mkObj [("schema", "atlas.direct-lean-references/1"),
    ("statement_definitions", defs), ("proof_theorems", thms)]).compress
