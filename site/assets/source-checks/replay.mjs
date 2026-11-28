const sources = {
  "simclr-imagenet-v3": {
    "paper": "2002.05709v3",
    "archive": "cedfe141d027a7424b961ae320dd4404d9ff1dcb3e2d8988ebbbe9a850df5ba0",
    "files": {
      "main.tex": "0bf5939c98ea5424b70dc4939f7c7fa9af3e57886da24fd7449fdd3417940d32"
    },
    "name": "SimCLR",
    "title": "ImageNet comparison",
    "pdf": "e1b10db76adeb0d21a014b9abcf42f6a6af928540c223f010fa1d8c293d9d105",
    "brief": "/assets/simclr-imagenet-v3.md"
  },
  "data2vec-wer-v3": {
    "paper": "2202.03555v3",
    "archive": "e6c6a20369caa683eda4a12b6f2b23ed5a276da28f1a6b8d292397a303553cb3",
    "files": {
      "paper.tex": "21391a2e377b5ab6e903f14558888adc2905ce8b9560afc1baadc2983f36cfce",
      "tables.tex": "0f8a466e2598d8331178ec38fbfdcdb806edf80c872094c57b71fb54a7388914"
    },
    "name": "data2vec",
    "title": "speech ablation evidence",
    "pdf": "9ab545577568481959f5ba5596385cdf1e6344f5b1a5a821a9779996ebeb0e18"
  },
  "ijepa-source-v3": {
    "name": "I-JEPA",
    "title": "target encoder and ImageNet comparisons",
    "paper": "2301.08243v3",
    "pdf": "eddbdc093eb4d48662bcf4fbd1c6735ccd606205cc9070977ce317d68aff3941",
    "archive": "dc71586c1fd97c9e5dae862109f4ec3edd693c4b3cd71205cd3598c232b29984",
    "files": {
      "main.tex": "a9cc8b00a0c3a88c033ca0278d9dfa997dfab3aca2b9ab0193a647d78a9da32f"
    }
  }
};
export { sources };

// Each operand names its file, one-based line, and the literal text immediately before the number.
const operand = (line, after) => ({ file: "main.tex", line, after });
const difference = (left, right, reported, expect) => ({
  op: "difference",
  left,
  right,
  reported,
  expect,
});
export const examples = {
  "simclr-imagenet-v3": [
    [
      "Standard-width accuracy gap in B.8",
      difference(
        operand(870, "ResNet-50 baseline achieves "),
        operand(870, "top-1 accuracy on ImageNet, vs. "),
        operand(899, "top-1 accuracy, "),
        "differs",
      ),
    ],
    [
      "Wide-model accuracy gap in B.8",
      difference(
        operand(870, "($4 \\times$) baseline achieves "),
        operand(870, "\\%, vs. "),
        operand(899, "which is only "),
        "agrees",
      ),
    ],
    [
      "Relative gain over CPC v2 in Table 6",
      {
        op: "relative",
        left: operand(494, "375            & \\textbf{"),
        right: operand(492, "305            & "),
        reported: operand(111, "which is a "),
        expect: "agrees",
      },
    ],
    [
      "Alleged 7 in the Algorithm 1 input",
      {
        op: "literal",
        file: "main.tex",
        line: 174,
        where: "batch size $N$",
        text: "constant $7$",
        expect: "present",
      },
    ],
    [
      "Temperature symbol in Algorithm 1",
      {
        op: "literal",
        file: "main.tex",
        line: 174,
        where: "batch size $N$",
        text: "constant $\\tau$",
        expect: "present",
      },
    ],
    [
      "Does the Figure 1 caption specify 90 epochs?",
      {
        op: "literal",
        file: "main.tex",
        line: 95,
        where: "Gray cross",
        text: "90 epochs",
        expect: "present",
      },
    ],
    [
      "Figure 1 caption identifies the supervised architecture",
      {
        op: "literal",
        file: "main.tex",
        line: 95,
        where: "Gray cross",
        text: "Gray cross indicates supervised \\mbox{ResNet-50}",
        expect: "present",
      },
    ],
  ],
  "data2vec-wer-v3": [
    [
      "Does the main paper directly call the teacher normalization table?",
      {
        op: "standalone-call",
        file: "paper.tex",
        definition: "tables.tex",
        command: "insertTeacherMaskNormAblation",
        expect: "present",
      },
    ],
    [
      "Does the main paper directly call the layer ablation figure?",
      {
        op: "standalone-call",
        file: "paper.tex",
        definition: "tables.tex",
        command: "insertLayerAblation",
        expect: "present",
      },
    ],
    [
      "Is 35.5 in the table definition?",
      {
        op: "literal",
        file: "tables.tex",
        line: 348,
        where: "remove target normalization",
        text: "remove target normalization & 35.5",
        expect: "present",
      },
    ],
  ],
};
class CheckUnavailable extends Error {}

export function parseCheck(raw) {
  if (typeof raw !== "string" || raw.length > 5000) return null;
  try {
    const value = JSON.parse(raw);
    return value && typeof value === "object" && !Array.isArray(value)
      ? value
      : null;
  } catch {
    return null;
  }
}

const check = (condition, message) => {
  if (!condition) throw new CheckUnavailable(message);
};
const plain = (s, max) =>
  typeof s === "string" && s.length > 0 && s.length <= max && !/[\r\n]/.test(s);
const digits = /^-?(?:0|[1-9]\d{0,5})(?:\.\d{1,6})?$/;
const million = 1000000n;
function scaled(s) {
  const [integer, fraction = ""] = s.replace("-", "").split(".");
  return (
    (s.startsWith("-") ? -1n : 1n) *
    (BigInt(integer) * million + BigInt(fraction.padEnd(6, "0")))
  );
}
function decimal(n) {
  const a = n < 0n ? -n : n;
  return (
    (n < 0n ? "-" : "") +
    a / million +
    "." +
    String(a % million)
      .padStart(6, "0")
      .replace(/0+$/, "")
      .padEnd(1, "0")
  );
}

export async function replay(topic, recipe, read) {
  const source = sources[topic];
  const result = (outcome, detail) => ({
    version: 1,
    archive: source?.archive,
    files: source?.files,
    recipe,
    outcome,
    detail,
    confirmed: recipe?.expect === outcome && outcome !== "unverified",
  });
  try {
    check(
      source && recipe?.paper === source.paper,
      "Wrong or missing paper revision.",
    );
    const r = recipe;
    const locate = async (ref) => {
      check(
        ref &&
          typeof ref.file === "string" &&
          Number.isSafeInteger(ref.line) &&
          ref.line > 0,
        "Supply a source file and positive line number.",
      );
      const lines = await read(ref.file);
      check(ref.line <= lines.length, "Line is outside the source file.");
      return lines[ref.line - 1];
    };
    if (r.op === "literal" || r.op === "standalone-call") {
      check(
        ["present", "absent"].includes(r.expect),
        "Choose present or absent.",
      );
      if (r.op === "literal") {
        check(plain(r.text, 240), "Supply one exact, single-line literal.");
        const line = await locate(r);
        check(
          plain(r.where, 180) && line.includes(r.where),
          "Context anchor missing at the cited line.",
        );
        const present = line.includes(r.text);
        return result(
          present ? "present" : "absent",
          r.file +
            " line " +
            r.line +
            (present ? " contains " : " does not contain ") +
            "“" +
            r.text +
            "”" +
            ".",
        );
      }
      check(
        plain(r.command, 100) && /^[A-Za-z]+$/.test(r.command),
        "Supply a TeX command name.",
      );
      const command = "\\" + r.command,
        lines = await read(r.file);
      const definition = "\\newcommand{" + command + "}";
      const definitions = await read(r.definition);
      check(
        definitions.some((line) => line.trimStart().startsWith(definition)),
        "Command definition missing from the cited file.",
      );
      const hits = [];
      for (let i = 0; i < lines.length; i++)
        if (lines[i].split("%", 1)[0].trim() === command) hits.push(i + 1);
      return result(
        hits.length ? "present" : "absent",
        r.file +
          (hits.length
            ? " directly calls " +
              command +
              " on line(s) " +
              hits.slice(0, 8).join(", ")
            : " has no standalone call to " + command) +
          ". Indirect expansion requires separate review.",
      );
    }
    check(
      ["difference", "relative"].includes(r.op) &&
        ["agrees", "differs"].includes(r.expect),
      "Choose a supported check and expected outcome.",
    );
    const readNumber = async (ref) => {
      const line = await locate(ref);
      check(
        plain(ref.after, 200) && !/[0-9.+-]$/.test(ref.after),
        "Give the exact text before each number.",
      );
      const offset = line.indexOf(ref.after);
      check(
        offset >= 0 && offset === line.lastIndexOf(ref.after),
        "Missing or ambiguous prefix at " +
          ref.file +
          " line " +
          ref.line +
          ".",
      );
      const tail = line.slice(offset + ref.after.length);
      const number = tail.match(/^-?\d+(?:\.\d+)?/);
      check(
        number &&
          digits.test(number[0]) &&
          !/^(?:\d|\.\d|[eE][+-]?\d|,\d{3})/.test(tail.slice(number[0].length)),
        "Unsupported number after the cited prefix.",
      );
      return number[0];
    };
    const [left, right, reported] = await Promise.all(
      [r.left, r.right, r.reported].map(readNumber),
    );
    const delta = scaled(left) - scaled(right);
    if (r.op === "relative") {
      const baseline = scaled(right);
      check(
        baseline > 0n,
        "The relative comparison needs a positive baseline.",
      );
      const places = (reported.split(".")[1] || "").length;
      const unit = 10n ** BigInt(places);
      const numerator = (delta < 0n ? -delta : delta) * 100n * unit;
      const rounded = (2n * numerator + baseline) / (2n * baseline);
      const roundedPercent =
        (delta < 0n ? -rounded : rounded) * (million / unit);
      return result(
        roundedPercent === scaled(reported) ? "agrees" : "differs",
        "(" +
          left +
          " − " +
          right +
          ") / " +
          right +
          " × 100 rounds to " +
          decimal(roundedPercent) +
          "% at the reported precision. The source reports " +
          reported +
          "%.",
      );
    }
    return result(
      delta === scaled(reported) ? "agrees" : "differs",
      left +
        " − " +
        right +
        " = " +
        decimal(delta) +
        " percentage points. The cited passage reports " +
        reported +
        ". Exact subtraction of the displayed values.",
    );
  } catch (err) {
    return result(
      "unverified",
      err instanceof CheckUnavailable
        ? err.message
        : "Source replay unavailable.",
    );
  }
}
