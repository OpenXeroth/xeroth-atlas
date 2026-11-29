import { examples, sources, replay } from "./replay.mjs";
const form = document.querySelector("#replay"),
  topic = form.dataset.topic,
  source = sources[topic];
const output = document.querySelector("#result");
form.recipe.value = JSON.stringify(
  { paper: source.paper, ...examples[topic][0][1] },
  null,
  2,
);
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    const files = Array.from(form.files.files);
    const read = async (name) => {
      if (!Object.hasOwn(source.files, name))
        throw Error("File outside the registered source.");
      const file = files.find(
        (f) =>
          f.name === name.split("/").pop() ||
          f.webkitRelativePath.endsWith("/" + name),
      );
      if (!file) throw Error("Choose the source file " + name + ".");
      const bytes = await file.arrayBuffer();
      const hash = Array.from(
        new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
        (b) => b.toString(16).padStart(2, "0"),
      ).join("");
      if (hash !== source.files[name])
        throw Error("Source hash differs for " + name + ".");
      return new TextDecoder("utf-8", { fatal: true })
        .decode(bytes)
        .split(/\r?\n/);
    };
    output.textContent = JSON.stringify(
      await replay(topic, JSON.parse(form.recipe.value), read),
      null,
      2,
    );
  } catch (error) {
    output.textContent = error.message;
  }
});
