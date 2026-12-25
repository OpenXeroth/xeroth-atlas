namespace OddSum
/-- The sum of the first n odd numbers. -/
def oddSum : Nat → Nat
  | 0 => 0
  | n + 1 => oddSum n + (2 * n + 1)

-- Lemma 2 of the paper, for at least one term.
theorem eq_square (n : Nat) (hn : 0 < n) : oddSum n = n * n := by
  clear hn
  induction n with
  | zero => rfl
  | succ k ih => simp only [oddSum, ih, Nat.add_mul, Nat.mul_add]; omega
end OddSum
