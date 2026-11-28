import Mathlib
import Definitions.Def_ValueEquivalence_Basic

set_option autoImplicit false

open Filter Topology

open ValueEquivalence

theorem solution {S A : Type*} [Fintype S] [Fintype A]
    (γ : ℝ) (hγ0 : 0 ≤ γ) (hγ1 : γ < 1) (M : Set (Model S A)) (mstar : Model S A)
    (Pol Pol' : Set (S → A → ℝ)) (V V' : Set (S → ℝ)) (hPol : Pol ⊆ policies)
    (hPol' : Pol' ⊆ Pol) (hV' : V' ⊆ V) :
    veSpace γ M mstar Pol V ⊆ veSpace γ M mstar Pol' V' := by
  rintro m ⟨hm, hve⟩
  exact ⟨hm, fun π hπ v hv => hve π (hPol' hπ) v (hV' hv)⟩
