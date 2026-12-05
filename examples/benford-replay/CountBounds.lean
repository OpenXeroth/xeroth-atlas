import Std.Tactic

-- The preprint's five component groups and their pooled row, digit 3.
-- Endpoints are inclusive so either rule for breaking a rounding tie is allowed.
namespace Aether.Benford
theorem incompatible_pooled_three (a b c d e : Nat)
    (ha : 1644 * 249 ≤ 2000 * a)
    (hb : 2155 * 225 ≤ 2000 * b)
    (hc : 294 * 243 ≤ 2000 * c)
    (hd : 1485 * 285 ≤ 2000 * d)
    (he : 5671 * 253 ≤ 2000 * e)
    (hpool : 2000 * (a + b + c + d + e) ≤ 11249 * 251) : False := by
  have groupA : 205 ≤ a := by omega
  have groupB : 243 ≤ b := by omega
  have groupC : 36 ≤ c := by omega
  have groupD : 212 ≤ d := by omega
  have groupE : 718 ≤ e := by omega
  have lower : 1414 ≤ a + b + c + d + e :=
    Nat.add_le_add (Nat.add_le_add (Nat.add_le_add (Nat.add_le_add groupA groupB) groupC) groupD) groupE
  have upper : a + b + c + d + e ≤ 1411 := by omega
  exact (by decide : ¬ (1414 ≤ 1411)) (Nat.le_trans lower upper)
end Aether.Benford
