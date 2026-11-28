const fs = require("node:fs"),
  path = require("node:path");
const Ajv = require("ajv/dist/2020").default;
const addFormats = require("ajv-formats");
const standalone = require("ajv/dist/standalone").default;
const ajv = new Ajv({ strict: false, code: { source: true } });
addFormats(ajv);
const spec = {};
for (const name of ["record", "status", "observation", "replay-receipt"]) {
  const schema = JSON.parse(
    fs.readFileSync(path.join(__dirname, "../schemas", name + ".json")),
  );
  ajv.addSchema(schema, name);
  spec[name.replace("-receipt", "Receipt")] = name;
}
fs.mkdirSync(path.join(__dirname, ".generated"), { recursive: true });
fs.writeFileSync(
  path.join(__dirname, ".generated/validators.cjs"),
  standalone(ajv, spec),
);
