// A pre-output attachment can be recognised without guessing its language or
// trusting its filename. Its entire content must match a different program's
// independently captured stdout, including whitespace. An exit failure never qualifies.
export function savedOutputs(receipt){
  return receipt.checks.filter(c=>c.status==="did_not_run" && receipt.checks.some(run=>
    run.file!==c.file && run.status==="succeeded" && run.exit===0 && run.stdout_bytes>0 &&
    run.stdout_sha256===c.file)).map(c=>c.file);
}
