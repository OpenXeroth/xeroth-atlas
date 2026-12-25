// Statements that the pinned Lean and both checkers have run (tests/fixtures/lean-statement.json), as the checker reports them.
import data from "../tests/fixtures/lean-statement.json" with {type:"json"};
import {blindContributorPack} from "./blind-contributor.mjs";
import {sha} from "./record.mjs";

export const statements=data.statements;
export async function checkerReport(key,milestone="claim"){
  const {check,reading,blind}=structuredClone(statements[key]);
  if(check.status==="closed")return {...check,milestone};
  return {...check,milestone,blind_readback:{protocol:"atlas.blind-reading/2",model:"a reader for tests",status:"read",declaration_sha256:await sha(blind),instructions_sha256:(await blindContributorPack()).sha256,report:reading}};
}
