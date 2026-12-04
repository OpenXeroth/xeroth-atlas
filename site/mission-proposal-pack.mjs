import template from "../schemas/mission-proposal-pack-v1.json" with {type:"json"};
import {canonical,sha} from "./record.mjs";

export async function missionProposalPack(target = null) {
  const body={...template,target};
  return {body,sha256:await sha(canonical(body))};
}
