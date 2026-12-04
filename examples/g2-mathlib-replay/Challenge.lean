import AetherFormal.ObservableProperties
import Mathlib.MeasureTheory.Integral.DominatedConvergence
import Mathlib.Analysis.SpecialFunctions.Integrals.Basic

set_option autoImplicit false

theorem g2_heavy_mediator_limit : ∀ gp : ℝ, Filter.Tendsto (fun r : ℝ => r * AetherFormal.Observables.damuIntegral gp r) Filter.atTop (nhds (gp ^ 2 / (12 * Real.pi ^ 2))) := by sorry
