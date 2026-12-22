for (const box of document.querySelectorAll(".copy-box")) {
  const button = box.querySelector("button");
  const code = box.querySelector("code");
  const status = box.querySelector("[role=status]");
  button.hidden = false;
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(code.textContent);
      status.textContent = "Copied. " + button.dataset.hint;
    } catch {
      const selection = window.getSelection();
      selection.selectAllChildren(code);
      status.textContent = "Use Copy on the selected text. " + button.dataset.hint;
    }
  });
}

const filter = document.getElementById("claim-filter");
if (filter) {
  const items = [...document.querySelectorAll("#claims .claim")];
  const searchable = items.map(item =>
    [item.id, item.querySelector("summary").textContent, item.querySelector(".claim-text").textContent].join(" ").toLowerCase());
  const input = filter.querySelector("input");
  const select = filter.querySelector("select");
  const status = filter.querySelector("[role=status]");
  const more = document.querySelector("#claims > button");
  const batch = 6;
  const labels = { gap: "Could not check", withdrawn: "Withdrawn checks", proved: "Formal proof", error: "Concern, discrepancy or disproof", calc: "Calculation or comparison", open: "Other checks", none: "Not yet checked" };
  for (const state of new Set(items.map(item => item.dataset.status))) {
    select.add(new Option(labels[state] || state, state));
  }
  let limit = batch;
  function show() {
    let count = 0;
    const query = input.value.trim().toLowerCase();
    for (const [index, item] of items.entries()) {
      const matches = (!select.value || item.dataset.status === select.value) &&
        searchable[index].includes(query);
      if (matches) count++;
      item.hidden = !matches || count > limit;
    }
    more.hidden = count <= limit;
    status.textContent = count ? "Showing " + Math.min(limit, count) + " of " + count : "No claims match. Try a different phrase or status.";
  }
  filter.hidden = items.length <= batch;
  filter.addEventListener("input", () => { limit = batch; show(); });
  more.addEventListener("click", () => {
    const next = limit;
    limit += batch;
    show();
    items.filter(item => !item.hidden)[next]?.querySelector("summary").focus();
  });
  function reveal() {
    const target = document.getElementById(location.hash.slice(1));
    if (target?.matches(".claim")) {
      input.value = select.value = "";
      limit = Math.max(batch, items.indexOf(target) + 1);
      show();
      const parent = target.parentElement.closest("details");
      if (parent) parent.open = true;
      target.querySelector("details").open = true;
    } else if (target?.matches(".finding")) {
      target.querySelector(".evidence").open = true;
    } else return;
    target.scrollIntoView();
  }
  show();
  reveal();
  window.addEventListener("hashchange", reveal);
}
