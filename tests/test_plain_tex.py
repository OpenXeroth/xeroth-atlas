import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "scripts")]
import claim_record
import plain_tex as tex


class Passages(unittest.TestCase):
    def test_the_papers_own_short_names_are_written_out_around_a_formula_and_stay_inside_it(self):
        own = {"\\be": "\\begin{equation}", "\\ee": "\\end{equation}", "\\E": "\\mathbb{E}", "\\ours": "{\\sc LeJEPA}", "\\Rd": "\\ensuremath{\\mathbb{R}^d}", "\\rev": [2, "#2"], "\\m": "$#1$", "\\todo": [1, ""], "\\size": "$\\vert#1\\vert$"}
        said = "\\ours{} maps \\Rd to \\m{\\E}.\\todo{check} \\rev{1}{We have \\be\\label{a} \\E[X] = 0. \\ee}"
        self.assertEqual(tex.readable("The set has \\size{S} members.", own), "The set has $\\vert S\\vert$ members.")
        self.assertEqual(tex.readable(said, own), "LeJEPA maps $\\mathbb{R}^d$ to $\\mathbb{E}$. We have\n$$\\E[X] = 0.$$")

    def test_a_quotation_that_starts_or_ends_inside_a_formula(self):
        for raw, said in (
            # A part that can stand alone is kept.
            ("x^2$ grows, while $y$ does not.", "$x^2$ grows, while $y$ does not."),
            ("It follows that\n\\begin{align*} a &= b, \\\\ c &= d", "It follows that\n$$\\begin{aligned}a &= b, \\\\ c &= d\\end{aligned}$$"),
            ("The key point is this: $$ P(F|N) = P(F).", "The key point is this: $$ P(F|N) = P(F).$$"),
            # One that cannot is left out.
            ("\\right]$ is zero, we can use $L$.", "… is zero, we can use $L$."),
            ("The bound is $\\left( a + b", "The bound is …"),
            ("\\frac{d}{dt} \\eta_t & = f_{\\omega}(\\eta_t),", "$$\\begin{aligned}\\frac{d}{dt} \\eta_t & = f_{\\omega}(\\eta_t),\\end{aligned}$$"),
        ):
            self.assertEqual(tex.readable(raw), said)

    def test_commands_that_only_set_the_words_go_and_the_words_stay(self):
        for raw, said in (
            ("\\caption{The mean of $x$ in \\textbf{both \\emph{runs}} (\\cref{a}, \\cite{b}).}", "The mean of $x$ in both runs ((ref.), [reference])."),
            ("The error was \\SI{2.17}{\\metre\\per\\second} for the \\ac{imu}, \\eg on H\\\"{o}lder data.", "The error was 2.17 m/s for the IMU, e.g. on Hölder data."),
            ("\\begin{align}a&=b\\end{align}\\begin{align}c&=d\\end{align}", "$$\\begin{aligned}a&=b\\end{aligned}$$\n$$\\begin{aligned}c&=d\\end{aligned}$$"),
        ):
            self.assertEqual(tex.readable(raw), said)

    def test_no_sentence_and_no_title_ends_inside_a_formula(self):
        text = "We have $$a = b.$$ Then $f(x. y)$ holds. It ends."
        self.assertEqual(tex.with_whole_formulas(text, claim_record.sentences), ["We have $$a = b.$$", "Then $f(x. y)$ holds.", "It ends."])
        self.assertEqual(tex.cut("The value of $x + y + z$ is large", 20), "The value of …")
        self.assertEqual(tex.cut("The value of $x$ is large, and so on", 26), "The value of $x$ is large …")
        self.assertEqual(tex.cut("Short", 26), "Short")
        self.assertEqual(tex.printed("$\\frac{a}{b}$"), 3)

    def test_a_long_formula_does_not_count_as_a_long_sentence_and_a_table_is_no_passage(self):
        formula = " + ".join(["\\mathbb{E}\\left[\\widehat{\\boldsymbol{\\theta}}_{%d}\\right]" % n for n in range(20)])
        source = "--- quote a.tex\nWords that say nothing of it. The sum is $%s$.\n--- end quote\n" % formula
        self.assertEqual(claim_record.own_words(source, "The sum is E theta", None)["text"], f"The sum is ${formula}$.")
        quote = lambda *texts: "".join(f"--- quote a.tex\n{t}\n--- end quote\n" for t in texts)
        for row in ("Mean & 0.1 & 0.2 & 0.3 \\\\ Other & 1 & 2 & 3", "\\emph{digit} & \\textbf{16.8} & 88.6 & 13.6\\\\", "\\texttt{full-scan} & 35.96 & 19.20 \\\\", "Joint, then decoupled & $0.922\\pm0.005$"):
            self.assertIsNone(claim_record.own_words(quote(row), "The mean is 0.1", None), row)
            self.assertEqual(claim_record.own_words(quote(row, "The digit encoder reaches 16.8 there."), "The digit encoder reaches 16.8", None)["text"], "The digit encoder reaches 16.8 there.")
        for said in ("The joint R&D cost $0.922$ in all.", "$\\frac{\\log(1+u)}{u}$ & $\\geq \\frac{2}{2+u}$"):
            self.assertEqual(claim_record.own_words(quote(said.replace("R&D", "R\\&D")), "The cost is 0.922, and log(1+u)/u is 2/(2+u)", None)["text"], said)

    def test_the_sentence_that_shares_the_most_with_the_statement_is_printed(self):
        # Common words and the commands that only set a formula count for nothing.
        first = "We set this out with the other cases and for all of them in the next part."
        second = "The bound $\\mathbf{E}\\left[M_t\\right] \\leq 4$ holds."
        said = "This bound on the mean, with all of the terms for t and s, is 4."
        self.assertEqual(claim_record.own_words(f"--- quote a.tex\n{first} {second}\n--- end quote\n", said, None)["text"], second)


if __name__ == "__main__":
    unittest.main()
