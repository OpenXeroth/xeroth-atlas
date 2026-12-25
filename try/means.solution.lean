import Mathlib.Data.Real.Basic
import Mathlib.Tactic
namespace Means
/-- The harmonic mean of two positive numbers. -/
noncomputable def harmonic (a b : ℝ) : ℝ := 2 / (1 / a + 1 / b)

theorem harmonic_le_arithmetic (a b : ℝ) (ha : 0 < a) (hb : 0 < b) : harmonic a b ≤ (a + b) / 2 := by
  unfold harmonic
  rw [div_add_div _ _ ha.ne' hb.ne', div_div_eq_mul_div, div_le_div_iff₀ (by positivity) (by positivity)]
  nlinarith [sq_nonneg (a - b), mul_pos ha hb]
end Means
