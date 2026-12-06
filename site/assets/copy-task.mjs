const button=document.getElementById("copy-task");
const details=document.getElementById("task-text");
const task=document.getElementById("research-brief");
const status=document.getElementById("copy-status");
if (navigator.clipboard?.writeText) {
  button.hidden=false;
  details.open=false;
  button.addEventListener("click",async()=>{
    try {
      await navigator.clipboard.writeText(task.value);
      status.textContent="Copied. Paste into Claude.";
    } catch {
      details.open=true;
      task.focus();
      task.select();
      status.textContent="Use Copy on the selected text, then paste into Claude.";
    }
  });
}
