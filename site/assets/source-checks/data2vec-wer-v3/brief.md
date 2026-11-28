# Check a passage in data2vec

Use your own assistant. Start with the frozen paper and TeX. Read the cited context before looking at previous findings. Return one falsifiable reading with the dataset, metric, comparator, model width and training protocol where relevant. Identify what the source leaves unspecified.

PDF https://arxiv.org/pdf/2202.03555v3
Source https://arxiv.org/src/2202.03555v3
Archive SHA-256 e6c6a20369caa683eda4a12b6f2b23ed5a276da28f1a6b8d292397a303553cb3
paper.tex SHA-256 21391a2e377b5ab6e903f14558888adc2905ce8b9560afc1baadc2983f36cfce
tables.tex SHA-256 0f8a466e2598d8331178ec38fbfdcdb806edf80c872094c57b71fb54a7388914

Before proposing contact with an author, inspect the paper, release announcement, linked assets, earlier reports and corrections. Record each source and its date or locator. State what follows directly, what the chronology strongly supports, and what requires an experiment. Only propose a question if the author could supply missing information that would change the scientific record.

To attach a replay, return a JSON object with paper, op and expect. Line numbers start at 1 in the original TeX. Each input file must be listed above.
For difference (percentage points) or relative (percent change), give left, right and reported. Each has file, line and after (the unique literal immediately before the decimal). Relative change uses the right-hand value as the baseline and rounds to the precision of the reported value. Set expect to agrees or differs. Establish comparable units, direction, rounding and training conditions in your finding.
For literal, give file, line, where (a separate context anchor on that line) and text. For standalone-call, give file, definition (the file containing the newcommand definition) and a TeX command name without the backslash. Set expect to present or absent. Presence on a source line alone cannot establish that text appeared in the rendered paper. Inspect the rendered PDF and any indirect macro calls yourself.

Example syntax (replace the line and text from your own reading)
{
  "paper": "2202.03555v3",
  "op": "literal",
  "file": "paper.tex",
  "line": 1,
  "where": "context at that line",
  "text": "replace with the source text you want to check",
  "expect": "present"
}

Try your own check at https://atlas.xeroth.ai/source-checks/data2vec-wer-v3. Return the JSON with your finding, credit and AI disclosure. A source check that disagrees with your reading is kept as evidence.