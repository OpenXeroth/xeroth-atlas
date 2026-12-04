import { makePassage } from "./passage.mjs";
const form = document.querySelector("#passage"),
  output = document.querySelector("#receipt"),
  message = document.querySelector("#message");
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  output.value = "";
  message.textContent = "Checking the original file…";
  try {
    const url = form.dataset.checker,
      registry = await (await fetch(url)).json(),
      file = form.elements.file.files[0];
    if (file.size > Math.max(...Object.values(registry).map((s) => s.size)))
      throw Error("This file exceeds the registered source sizes.");
    const raw = new Uint8Array(await file.arrayBuffer());
    const w = await makePassage(
      registry,
      raw,
      form.elements.quote.value,
      form.elements.offset.value === ""
        ? null
        : Number(form.elements.offset.value),
    );
    const r = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify(w),
    });
    const result = await r.json();
    if (!r.ok) throw Error(result.error || "Passage verification failed.");
    output.value = JSON.stringify(w);
    message.textContent =
      "Verified " +
      result.file +
      " in " +
      result.paper +
      ", byte offset " +
      result.offset +
      ". Copy the receipt into your contribution.";
  } catch (e) {
    message.textContent = e.message;
  }
});
