import { esc, heading, link, page } from "./views.mjs";

const maximumTotal = 2500;
const alternatives = ["two-sided", "less", "greater"];
function choose(n, k) {
  if (k < 0 || k > n) return 0n;
  k = Math.min(k, n - k);
  let count = 1n;
  for (let i = 1; i <= k; i++) count = (count * BigInt(n - k + i)) / BigInt(i);
  return count;
}
function reduced(numerator, denominator) {
  let a = numerator,
    b = denominator;
  while (b) [a, b] = [b, a % b];
  return {
    numerator: String(numerator / a),
    denominator: String(denominator / a),
  };
}
function decimal(numerator, denominator) {
  if (numerator === denominator) return "1";
  let power = 0,
    scaled = numerator;
  while (scaled < denominator) {
    scaled *= 10n;
    power++;
  }
  const six = (scaled * 100000n + denominator / 2n) / denominator;
  if (six === 1000000n) return "1.00000e" + String(1 - power);
  const digits = String(six);
  return digits[0] + "." + digits.slice(1) + "e" + String(-power);
}
function compareReport(n, d, raw, relation) {
  if (!["rounded", "<", "<=", ">", ">="].includes(relation))
    throw Error("Choose a comparison.");
  const match =
    /^([0-9]{1,18})(?:\.([0-9]{1,18}))?(?:[eE]([+-]?[0-9]{1,3}))?$/.exec(raw);
  if (!match) throw Error("Supply a probability such as 0.05 or 1e-6.");
  const frac = match[2] || "",
    places = frac.length - Number(match[3] || 0);
  const scale = 10n ** BigInt(Math.abs(places));
  const unit = places < 0 ? scale : 1n;
  const base = places >= 0 ? scale : 1n;
  const value = BigInt(match[1] + frac) * unit;
  if (value > base)
    throw Error("The reported probability must be between zero and one.");
  const difference = n * base - value * d;
  if (relation === "rounded")
    return 2n * (difference < 0n ? -difference : difference) <= d * unit;
  if (relation === "<") return difference < 0n;
  if (relation === "<=") return difference <= 0n;
  return relation === ">" ? difference > 0n : difference >= 0n;
}
export function fisherExact(
  table,
  alternative = "two-sided",
  reported = null,
  relation = "rounded",
) {
  if (
    !Array.isArray(table) ||
    table.length !== 2 ||
    !table.every(
      (r) =>
        Array.isArray(r) &&
        r.length === 2 &&
        r.every((x) => Number.isSafeInteger(x) && x >= 0),
    )
  )
    throw Error("Supply a 2 by 2 table of whole, nonnegative counts.");
  if (!alternatives.includes(alternative))
    throw Error("Choose two-sided, less or greater.");
  const [[a, b], [c, d]] = table,
    total = a + b + c + d,
    row = a + b,
    col = a + c;
  if (total === 0 || total > maximumTotal)
    throw Error("Supply between 1 and 2,500 observations.");
  const lo = Math.max(0, row - (total - col)),
    hi = Math.min(row, col);
  const observed = choose(col, a) * choose(total - col, row - a);
  const denominator = choose(total, row);
  let weight = choose(col, lo) * choose(total - col, row - lo),
    sum = 0n;
  for (let x = lo; x <= hi; x++) {
    if (
      alternative === "two-sided"
        ? weight <= observed
        : alternative === "less"
          ? x <= a
          : x >= a
    )
      sum += weight;
    if (x < hi)
      weight =
        (weight * BigInt(col - x) * BigInt(row - x)) /
        (BigInt(x + 1) * BigInt(total - col - row + x + 1));
  }
  const out = {
    table,
    alternative,
    method: "Fisher exact, conditional on both margins, null odds ratio 1",
    possible_tables: hi - lo + 1,
    p_exact: reduced(sum, denominator),
    p_approx: decimal(sum, denominator),
  };
  if (reported != null && reported !== "") {
    const value = String(reported).trim();
    out.report = {
      relation,
      value,
      compatible: compareReport(sum, denominator, value, relation),
    };
  }
  return out;
}
export async function fisherCheck(req) {
  const u = new URL(req.url),
    api = u.pathname.startsWith("/api/");
  if (!["GET", "HEAD", "POST"].includes(req.method))
    return new Response(null, {
      status: 405,
      headers: { Allow: "GET, HEAD, POST" },
    });
  let answer,
    err = "",
    values = ["3", "1", "1", "3"],
    alt = "greater",
    reported = "",
    relation = "rounded";
  if (req.method === "POST")
    try {
      if (api) {
        const input = await req.json();
        return Response.json(
          fisherExact(
            input.table,
            input.alternative,
            input.reported,
            input.relation,
          ),
        );
      }
      const f = await req.formData();
      values = ["a", "b", "c", "d"].map((k) => String(f.get(k) || ""));
      if (!values.every((v) => /^\d{1,4}$/.test(v)))
        throw Error("Enter all four counts.");
      alt = String(f.get("alternative"));
      reported = String(f.get("reported") || "");
      relation = String(f.get("relation"));
      const [a, b, c, d] = values.map(Number);
      answer = fisherExact(
        [
          [a, b],
          [c, d],
        ],
        alt,
        reported,
        relation,
      );
    } catch (e) {
      if (api) return Response.json({ error: e.message }, { status: 422 });
      err = e.message;
    }
  if (api)
    return Response.json({
      method: "POST",
      table: [
        [3, 1],
        [1, 3],
      ],
      alternatives,
      maximum_total: maximumTotal,
    });
  const options = (items, selected) =>
    items
      .map(
        ([v, title]) =>
          '<option value="' +
          esc(v) +
          '"' +
          (v === selected ? " selected" : "") +
          ">" +
          esc(title) +
          "</option>",
      )
      .join("");
  return page(
    "Fisher exact test",
    heading("Check a 2 × 2 table") +
      "<p>Enter independent observations classified into two rows and two columns. The calculation conditions on the row and column totals. The two-sided test sums tables with probability at most that of the observed table. The one-sided tests refer to the count in the upper-left cell.</p>" +
      '<form method="post" action="/checks/fisher-exact"><table><thead><tr><th></th><th>Column 1</th><th>Column 2</th></tr></thead><tbody>' +
      [0, 1]
        .map(
          (i) =>
            "<tr><th>Row " +
            (i + 1) +
            "</th>" +
            [0, 1]
              .map(
                (j) =>
                  '<td><input type="number" min="0" max="2500" required aria-label="Row ' +
                  (i + 1) +
                  " column " +
                  (j + 1) +
                  '" name="' +
                  "abcd"[i * 2 + j] +
                  '" value="' +
                  esc(values[i * 2 + j]) +
                  '"></td>',
              )
              .join("") +
            "</tr>",
        )
        .join("") +
      '</tbody></table><label>Alternative<select name="alternative">' +
      options(
        [
          ["two-sided", "Two-sided"],
          ["greater", "Greater"],
          ["less", "Less"],
        ],
        alt,
      ) +
      '</select></label><label>Reported probability (optional)<input name="reported" value="' +
      esc(reported) +
      '"></label><label>How it was reported<select name="relation">' +
      options(
        [
          ["rounded", "Rounded to the printed place"],
          ["<", "Strictly less than"],
          ["<=", "At most"],
          [">", "Strictly greater than"],
          [">=", "At least"],
        ],
        relation,
      ) +
      "</select></label><button>Calculate and compare</button></form>" +
      (err ? "<p>" + esc(err) + "</p>" : "") +
      (answer
        ? "<section><h2>Result</h2><p>p ≈ " +
          esc(answer.p_approx) +
          "</p>" +
          (answer.report
            ? "<p>The reported probability is " +
              (answer.report.compatible ? "compatible" : "incompatible") +
              " with this test.</p>"
            : "") +
          (answer.possible_tables === 1
            ? "<p>The fixed margins permit only one table. They provide no information about association.</p>"
            : "") +
          "<details><summary>Exact fraction</summary><p><code>" +
          answer.p_exact.numerator +
          " / " +
          answer.p_exact.denominator +
          "</code></p></details></section>"
        : "") +
      "<p>The prefilled counts are Fisher’s tea-tasting example. " +
      link(
        "https://stat.ethz.ch/R-manual/R-devel/library/stats/html/fisher.test.html",
        "Method and example in R",
      ) +
      "</p>",
    err ? 422 : 200,
  );
}
