// Blocks have a leading zero byte; internal nodes have a leading one byte.
const width = 16;
const enc = new TextEncoder();
const check = (ok, message) => {
  if (!ok) throw Error(message);
};
const hex = (bytes) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
const unhex = (s) => Uint8Array.from(s.match(/../g), (x) => parseInt(x, 16));
const hash = async (bytes) =>
  new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
const leaf = (raw) => hash(Uint8Array.of(0, ...raw));
const join = (l, r) => hash(Uint8Array.of(1, ...l, ...r));
const keys = (obj, list) =>
  obj &&
  typeof obj === "object" &&
  !Array.isArray(obj) &&
  Object.keys(obj).sort().join(",") === list.slice().sort().join(",");

export async function verifyPassage(registry, receipt) {
  check(
    keys(receipt, ["checker", "file_sha256", "offset", "quote", "chunks"]) &&
      receipt.checker === "atlas.source-passage/1",
    "Invalid passage receipt",
  );
  check(
    typeof receipt.file_sha256 === "string" &&
      Object.hasOwn(registry, receipt.file_sha256),
    "Unknown source fingerprint",
  );
  const source = registry[receipt.file_sha256],
    start = receipt.offset;
  check(
    Number.isSafeInteger(start) &&
      start >= 0 &&
      typeof receipt.quote === "string" &&
      receipt.quote.isWellFormed() &&
      receipt.quote.trim(),
    "Invalid quote or byte offset",
  );
  const quoted = enc.encode(receipt.quote);
  check(
    quoted.length <= 160 && start + quoted.length <= source.size,
    "Passage exceeds the source or excerpt limits",
  );
  const first = Math.floor(start / width),
    last = Math.floor((start + quoted.length - 1) / width);
  check(
    Array.isArray(receipt.chunks) && receipt.chunks.length === last - first + 1,
    "Missing passage chunk",
  );
  const recovered = [];
  for (const [i, chunk] of receipt.chunks.entries()) {
    let at = first + i,
      n = Math.ceil(source.size / width);
    check(
      keys(chunk, ["data", "siblings"]) &&
        typeof chunk.data === "string" &&
        /^([a-f0-9]{2}){1,16}$/.test(chunk.data),
      "Invalid passage chunk",
    );
    const data = unhex(chunk.data);
    check(
      data.length === Math.min(width, source.size - at * width),
      "Incorrect chunk length",
    );
    check(
      Array.isArray(chunk.siblings) &&
        chunk.siblings.length === Math.ceil(Math.log2(n)),
      "Incorrect passage path length",
    );
    recovered.push(...data);
    let h = await leaf(data);
    for (const s of chunk.siblings) {
      check(
        typeof s === "string" && /^[a-f0-9]{64}$/.test(s),
        "Invalid sibling hash",
      );
      if (at % 2 === 0 && at + 1 === n) check(s === hex(h), "Invalid odd node");
      const other = unhex(s);
      h = at % 2 ? await join(other, h) : await join(h, other);
      at = Math.floor(at / 2);
      n = Math.ceil(n / 2);
    }
    check(hex(h) === source.root, "Passage does not match the pinned source");
  }
  check(
    quoted.every((byte, i) => recovered[(start % width) + i] === byte),
    "Quoted text differs from the source at this byte offset",
  );
  return source;
}

export async function makePassage(registry, raw, quote, offset) {
  const file = hex(await hash(raw)),
    entry = registry[file];
  check(
    entry && raw.length === entry.size,
    "Select an exact registered TeX file from its versioned author archive",
  );
  offset = locatePassage(raw, quote, offset);
  let layer = [];
  for (let i = 0; i < raw.length; i += width)
    layer.push(leaf(raw.subarray(i, i + width)));
  layer = await Promise.all(layer);
  const layers = [layer];
  while (layer.length > 1) {
    const next = [];
    for (let i = 0; i < layer.length; i += 2)
      next.push(join(layer[i], layer[i + 1] || layer[i]));
    layer = await Promise.all(next);
    layers.push(layer);
  }
  check(
    hex(layer[0]) === entry.root,
    "The source tree differs from the registered root",
  );
  const chunks = passageChunks(raw, layers, offset, enc.encode(quote).length);
  return {
    checker: "atlas.source-passage/1",
    file_sha256: file,
    offset,
    quote,
    chunks,
  };
}

export function locatePassage(raw, quote, offset) {
  const pattern = enc.encode(quote);
  check(
    pattern.length > 0 && pattern.length <= 160 && quote.trim(),
    "Quote between 1 and 160 UTF-8 bytes",
  );
  if (offset == null) {
    let first = -1;
    for (let i = 0; i <= raw.length - pattern.length; i++)
      if (raw[i] === pattern[0] && pattern.every((b, j) => raw[i + j] === b)) {
        check(
          first === -1,
          "This quote occurs more than once. Supply its exact byte offset",
        );
        first = i;
      }
    offset = first;
  }
  check(
    Number.isSafeInteger(offset) &&
      offset >= 0 &&
      offset + pattern.length <= raw.length &&
      pattern.every((b, j) => raw[offset + j] === b),
    "The exact passage is absent at the selected location",
  );
  return offset;
}

export function passageChunks(raw, layers, offset, length) {
  const chunks = [];
  for (
    let i = Math.floor(offset / width);
    i <= Math.floor((offset + length - 1) / width);
    i++
  ) {
    let at = i;
    const siblings = [];
    for (const nodes of layers.slice(0, -1)) {
      siblings.push(hex(nodes.at((at ^ 1) < nodes.length ? (at ^ 1) : at)));
      at = Math.floor(at / 2);
    }
    chunks.push({
      data: hex(raw.subarray(i * width, (i + 1) * width)),
      siblings,
    });
  }
  return chunks;
}
