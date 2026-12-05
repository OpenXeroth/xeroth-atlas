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
const { createHash } = require("node:crypto");
const challenges = {};
for (const folder of ["benford-replay","g2-mathlib-replay"]) {
  const directory = path.join(__dirname, "../examples",folder);
  const source = fs.readFileSync(path.join(directory,"Challenge.lean"));
  const receipt = JSON.parse(fs.readFileSync(path.join(directory,"receipt.json")));
  if(createHash("sha256").update(source).digest("hex") !== receipt.challenge_sha256)
    throw new Error("Fixed challenge differs from its receipt: "+folder);
  challenges[receipt.challenge_sha256] = source.toString("utf8");
}
fs.writeFileSync(path.join(__dirname,".generated/lean-challenges.json"),JSON.stringify(challenges));

const publicSQL = fs.readFileSync(path.join(__dirname, "../migrations/public.sql"), "utf8");
const exampleDir=path.join(__dirname,"../examples/benford-replay");
const referenceRun=JSON.parse(fs.readFileSync(path.join(exampleDir,"direct-references.json"),"utf8"));
const port=JSON.parse(fs.readFileSync(path.join(exampleDir,"port-4.36.0.json"),"utf8")).receipt;
const rerun=referenceRun.results[0];
if(rerun.verdict!=="verified" || rerun.receipt.direct_references?.schema!=="atlas.direct-lean-references/1" ||
    !rerun.receipt.direct_references.proof_theorems || !rerun.receipt.direct_references.statement_definitions ||
    ["theorem","toolchain_image","challenge_sha256","solution_sha256","challenge_export_sha256","solution_export_sha256","config_sha256"].some(key=>port[key]!==rerun.receipt[key]))
  throw new Error("The direct reference replay differs from the checked Benford port");
const bounds=JSON.parse(fs.readFileSync(path.join(exampleDir,"count-bounds.json"),"utf8"));
const solution=fs.readFileSync(path.join(exampleDir,bounds.source));
if(createHash("sha256").update(solution).digest("hex")!==bounds.receipt.solution_sha256 ||
    !Object.hasOwn(challenges,bounds.receipt.challenge_sha256))throw new Error("The worked proof differs from its kernel receipt");
fs.writeFileSync(path.join(__dirname,".generated/lean-solutions.json"),JSON.stringify({[bounds.receipt.solution_sha256]:solution.toString("utf8")}));
const errorImpactSQL = publicSQL.match(/-- Confirmed error and dependency views begin\n([\s\S]+?)-- Confirmed error and dependency views end/)[1];
// The old backup writer retained qualified_heads by name. Keep it independently restorable
// across mixed Worker versions and check that the two dependency definitions cannot drift.
const impactBodies=[...errorImpactSQL.matchAll(/impacts\(id,revision,source_id,source_revision,report_id,report_revision,report_seq\) AS \(([\s\S]*?)\n\)\nSELECT/g)];
if(impactBodies.length!==2 || impactBodies[0][1]!==impactBodies[1][1])throw Error("Error impact definitions differ");
const statements=errorImpactSQL.split(";").map(s=>s.trim()).filter(Boolean);
fs.writeFileSync(path.join(__dirname, ".generated/error-impacts.json"), JSON.stringify(statements));
