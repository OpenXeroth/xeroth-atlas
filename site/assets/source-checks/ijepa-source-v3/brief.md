# Check a passage in I-JEPA

Use your own assistant. Start with the frozen paper and TeX. Read the cited context before looking at previous findings. Return one falsifiable reading with the dataset, metric, comparator, model width and training protocol where relevant. Identify what the source leaves unspecified.

PDF https://arxiv.org/pdf/2301.08243v3
Source https://arxiv.org/src/2301.08243v3
Archive SHA-256 dc71586c1fd97c9e5dae862109f4ec3edd693c4b3cd71205cd3598c232b29984
main.tex SHA-256 a9cc8b00a0c3a88c033ca0278d9dfa997dfab3aca2b9ab0193a647d78a9da32f

Before proposing contact with an author, inspect the paper, release announcement, linked assets, earlier reports and corrections. Record each source and its date or locator. State what follows directly, what the chronology strongly supports, and what requires an experiment. Only propose a question if the author could supply missing information that would change the scientific record.

To attach a replay, return a JSON object with paper, op and expect. Line numbers start at 1 in the original TeX. Each input file must be listed above.
For difference (percentage points) or relative (percent change), give left, right and reported. Each has file, line and after (the unique literal immediately before the decimal). Relative change uses the right-hand value as the baseline and rounds to the precision of the reported value. Set expect to agrees or differs. Establish comparable units, direction, rounding and training conditions in your finding.
For literal, give file, line, where (a separate context anchor on that line) and text. For standalone-call, give file, definition (the file containing the newcommand definition) and a TeX command name without the backslash. Set expect to present or absent. Presence on a source line alone cannot establish that text appeared in the rendered paper. Inspect the rendered PDF and any indirect macro calls yourself.

Example syntax (replace the line and text from your own reading)
{
  "paper": "2301.08243v3",
  "op": "literal",
  "file": "main.tex",
  "line": 1,
  "where": "context at that line",
  "text": "replace with the source text you want to check",
  "expect": "present"
}

Try your own check at https://atlas.xeroth.ai/source-checks/ijepa-source-v3. Return the JSON with your finding, credit and AI disclosure. A source check that disagrees with your reading is kept as evidence.