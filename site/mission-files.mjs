// A mission can name a file by its SHA-256. Whoever takes it on has to be able to open that file without an account.
const held=new Map([
  ["dbe8be919c507a7a558904ce96f0282c02867ee482209a6325456aefea41422e",
    {name:"not_reproduced.md",bytes:582617,url:"https://atlas.xeroth.ai/mission-files/dbe8be919c507a7a558904ce96f0282c02867ee482209a6325456aefea41422e.md",
      about:"Atlas’s register of printed numbers that its calculations did not reproduce, as it stood on 2 December 2026"}],
]);
// Revisions of records are 64 characters too, and are checked with the links they belong to.
const named=text=>[...new Set(String(text||"").replace(/\/revisions\/[0-9a-f]{64}/g,"").match(/(?<![0-9a-f/])[0-9a-f]{64}(?![0-9a-f])/g)||[])];
const milestonesIn=mission=>mission.milestones ?? mission.mission?.milestones ?? [];
async function find(env,sha256){
  if(held.has(sha256))return {sha256,...held.get(sha256)};
  const archive=env.PUBLISHED_ARCHIVE||env.ARCHIVE,object=archive?.head && await archive.head("objects/sha256/"+sha256.slice(0,2)+"/"+sha256);
  return object ? {sha256,name:"file in the public archive",bytes:object.size,url:"https://archive.atlas.xeroth.ai/objects/sha256/"+sha256.slice(0,2)+"/"+sha256} : null;
}
// The files Atlas serves among those a mission names.
export async function missionFiles(env,mission){
  const o=mission.opportunity||{},text=[o.resources,o.first_action,o.deliverable,...milestonesIn(mission).flatMap(m=>[m.task,m.done_when])].join("\n");
  return (await Promise.all(named(text).slice(0,40).map(h=>find(env,h)))).filter(Boolean);
}
// For the proposer and the referees: every hash in a completion test, and whether a reader without an account can open the file.
export async function fileNotices(env,mission){
  const notices=[];
  for(const m of milestonesIn(mission))for(const h of named(m.done_when)){
    const file=await find(env,h);
    notices.push(file ? "The test of "+m.id+" names the file with SHA-256 "+h+". Atlas serves it at "+file.url :
      "The test of "+m.id+" names SHA-256 "+h+", and Atlas holds no file with it. If the work starts from that file, the mission has to say where anyone can download it. If it is something the work must produce, say so.");
  }
  return notices;
}
