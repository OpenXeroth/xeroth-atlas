import Mathlib.Data.Real.Basic
import Mathlib.Tactic
namespace Means
/-- The harmonic mean of two positive numbers. -/
noncomputable def harmonic (a b : ℝ) : ℝ := 2 / (1 / a + 1 / b)

theorem harmonic_le_arithmetic (a b : ℝ) (ha : 0 < a) (hb : 0 < b) : harmonic a b ≤ (a + b) / 2 := by
  sorry
end Means
