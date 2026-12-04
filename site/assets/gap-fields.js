const reason = document.getElementById("gap-reason");
const group = document.getElementById("gap-inputs");
if (reason && group) {
  const requirements = JSON.parse(group.dataset.fields);
  function showFields() {
    const selected = requirements[reason.value] || [];
    for (const label of group.querySelectorAll("[data-gap-field]")) {
      const active = selected.includes(label.dataset.gapField);
      label.hidden = !active;
      label.querySelector("textarea").disabled = !active;
      label.querySelector("textarea").required = active;
    }
  }
  reason.addEventListener("change", showFields);
  showFields();
}
