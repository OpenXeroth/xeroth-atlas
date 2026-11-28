import Mathlib

/-!
Grimm, Barreto, Singh and Silver, *The Value Equivalence Principle for Model-Based Reinforcement
Learning*, arXiv:2011.03506v1 (NeurIPS 2020): finite Markov decision processes, models and their
Bellman operators (Section 2), value equivalence and spaces of value-equivalent models
(Section 3, Definitions 1 and 2), pointwise span (eq. (3)), the dimension `dim[·]` of a set of
transition matrices (Section 3.1), the maximum-likelihood loss (eq. (5)) and the greedy Bellman
operator of Appendix A.1.1. State and action spaces are finite, as in Section 3.1 from
Proposition 2 on.
-/

noncomputable section

namespace ValueEquivalence

variable {S A : Type*} [Fintype S] [Fintype A]

/-- Section 2, p. 2: `p` is a transition kernel, i.e. `p(·|s,a)` (written `p s a`) is a
probability distribution on the finite state space `S` for every state `s` and action `a`. -/
def IsTransitionKernel (p : S → A → S → ℝ) : Prop :=
  (∀ s a s', 0 ≤ p s a s') ∧ ∀ s a, ∑ s', p s a s' = 1

/-- Section 2, p. 2: a policy `π : S → 𝒫(A)`, written `π s a = π(a|s)`. -/
def IsPolicy (π : S → A → ℝ) : Prop :=
  (∀ s a, 0 ≤ π s a) ∧ ∀ s, ∑ a, π s a = 1

/-- Section 2, p. 2: the set `𝚷` of all policies. -/
def policies : Set (S → A → ℝ) := {π | IsPolicy π}

/-- Section 3, p. 3 (and Section 3.1, p. 5, for finite `S`, `A`): a model `m = (r, p)`, an
expected reward `r(s,a)` together with a transition kernel `p(s'|s,a)`. -/
structure Model (S A : Type*) [Fintype S] where
  /-- the expected reward `r(s,a)` -/
  r : S → A → ℝ
  /-- the transition kernel, `p s a s' = p(s'|s,a)` -/
  p : S → A → S → ℝ
  /-- `p` is a transition kernel -/
  isKernel : IsTransitionKernel p

/-- Eq. (2), p. 2: the Bellman operator of policy `π` induced by model `m` and discount `γ`,
`T_π[v](s) = E_{A∼π(·|s), S'∼p(·|s,A)}[r(s,A) + γ v(S')]`. -/
def bellman (m : Model S A) (γ : ℝ) (π : S → A → ℝ) (v : S → ℝ) : S → ℝ :=
  fun s => ∑ a, π s a * (m.r s a + γ * ∑ s', m.p s a s' * v s')

/-- Definition 1, p. 3: models `m` and `m'` are value equivalent with respect to a set of policies
`Pol` and a set of functions `V` if `T_π v = T'_π v` for all `π ∈ Pol` and all `v ∈ V`. -/
def IsValueEquivalent (γ : ℝ) (Pol : Set (S → A → ℝ)) (V : Set (S → ℝ)) (m m' : Model S A) :
    Prop :=
  ∀ π ∈ Pol, ∀ v ∈ V, bellman m γ π v = bellman m' γ π v

/-- Definition 2, p. 3: the space `M_m(Pol, V) ⊆ M` of models in `M` that are value equivalent to
`m` with respect to `Pol` and `V`. With `m = m*` the true model this is `M(Pol, V)`. -/
def veSpace (γ : ℝ) (M : Set (Model S A)) (m : Model S A) (Pol : Set (S → A → ℝ))
    (V : Set (S → ℝ)) : Set (Model S A) :=
  {m' | m' ∈ M ∧ IsValueEquivalent γ Pol V m m'}

/-- Eq. (3), p. 4: the pointwise span of a set `H` of functions on `X`, in the equivalent form
stated right after eq. (3): `g ∈ p-span(H)` iff `g(x) ∈ span {h(x) : h ∈ H}` for every `x`.
For policies, `X = S` and `h(x) = π(·|s) ∈ ℝ^A`. -/
def pspan {X W : Type*} [AddCommGroup W] [Module ℝ W] (H : Set (X → W)) : Set (X → W) :=
  {g | ∀ x, g x ∈ Submodule.span ℝ ((fun h => h x) '' H)}

/-- Section 3.1, p. 5: the set `ℙ(Pol, V)` (for `PP` the set of all transition kernels) or
`𝒫(Pol, V)` (Section 4, p. 5, for a class `PP` of kernels) of transition kernels in `PP` that,
with the known reward `r*` of the true model `m*`, are value equivalent to `m*`. -/
def veKernels (γ : ℝ) (mstar : Model S A) (PP : Set (S → A → S → ℝ)) (Pol : Set (S → A → ℝ))
    (V : Set (S → ℝ)) : Set (S → A → S → ℝ) :=
  Model.p '' veSpace γ {m | m.r = mstar.r ∧ m.p ∈ PP} mstar Pol V

/-- Section 3.1, p. 5: the dimension of a set `X`, the least Hamel dimension of a vector space
`W` containing a translate `X + c`: `dim[X] = min_{(W, c) : X + c ⊆ W} H-dim[W]`. Used on
finite-dimensional real spaces, where the Hamel dimension is `Module.finrank`. -/
def setDim {E : Type*} [AddCommGroup E] [Module ℝ E] [FiniteDimensional ℝ E] (X : Set E) : ℕ :=
  sInf {d | ∃ (W : Submodule ℝ E) (c : E),
    (fun x => x + c) '' X ⊆ (W : Set E) ∧ Module.finrank ℝ W = d}

/-- Lemma 1, p. 14: for `A ∈ ℝ^{k×n}` and `C ∈ ℝ^{m×l}`, the vector space
`𝓑 = {B ∈ ℝ^{n×m} : A B C = 0}`. -/
def twoSidedKernel {k n m l : ℕ} (A : Matrix (Fin k) (Fin n) ℝ) (C : Matrix (Fin m) (Fin l) ℝ) :
    Submodule ℝ (Matrix (Fin n) (Fin m) ℝ) where
  carrier := {B | A * B * C = 0}
  add_mem' := by
    intro B B' hB hB'
    change A * B * C = 0 at hB
    change A * B' * C = 0 at hB'
    show A * (B + B') * C = 0
    rw [Matrix.mul_add, Matrix.add_mul, hB, hB', add_zero]
  zero_mem' := by simp
  smul_mem' := by
    intro c B hB
    change A * B * C = 0 at hB
    show A * (c • B) * C = 0
    rw [Matrix.mul_smul, Matrix.smul_mul, hB, smul_zero]

/-- Eq. (5), p. 5: the Kullback–Leibler divergence `D_KL(q ‖ q')` of two distributions on the
finite set `S`, `∑_s q(s) log (q(s)/q'(s))`, with `0 log(0/·) = 0` and value `+∞` when
`q'(s) = 0 < q(s)` for some `s`. -/
def klDivFin (q q' : S → ℝ) : EReal :=
  ∑ s, if q s = 0 then 0 else if q' s = 0 then ⊤ else ((q s * Real.log (q s / q' s) : ℝ) : EReal)

/-- Eq. (5), p. 5: the maximum-likelihood loss
`ℓ_{p,D}(p, p') = E_{(S,A)∼D}[D_KL(p(·|S,A) ‖ p'(·|S,A))]` for a distribution `D` on `S × A`. -/
def mleLoss (D : S → A → ℝ) (p p' : S → A → S → ℝ) : EReal :=
  ∑ s, ∑ a, ((D s a : ℝ) : EReal) * klDivFin (p s a) (p' s a)

/-- Appendix A.1.1, proof of Proposition 4, p. 16: the greedy Bellman operator
`T v = max_a T_a v` of model `m`, where `T_a` is the Bellman operator of the policy that always
selects action `a` (meaningful for nonempty `A`). -/
def bellmanOpt (m : Model S A) (γ : ℝ) (v : S → ℝ) : S → ℝ :=
  fun s => ⨆ a, (m.r s a + γ * ∑ s', m.p s a s' * v s')

end ValueEquivalence
