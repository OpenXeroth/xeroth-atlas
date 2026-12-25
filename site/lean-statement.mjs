// One statement in Lean: what its file may hold, and the texts that Atlas makes from it. The checker, the scout and the offline
// archive make the same texts (atlas/lean_statement.py), so a receipt for one of them can be recognised anywhere.
import {insist} from "./record.mjs";

const IDENT=/[\p{L}_][\p{L}\p{N}_'!?]*(?:\.[\p{L}_][\p{L}\p{N}_'!?]*)*/gu;
// What would let a file change the meaning of its own text, add an assumption or run a program.
const BARRED=new Set(["axiom","constant","opaque","unsafe","partial","macro","macro_rules","syntax","declare_syntax_cat","elab","elab_rules","notation","notation3","infix","infixl","infixr","prefix","postfix",
  "extern","export","implemented_by","csimp","initialize","builtin_initialize","run_cmd","run_elab","run_meta","run_tac","native_decide","unseal"]);
const DECLARES=new Set(["theorem","lemma","def","abbrev","structure","class","inductive","instance"]);
const HOLE=/:=\s*(?:by\s+)?sorry(?![\p{L}\p{N}_'!?])/gu;
const words=text=>text.match(IDENT)||[];

// The file without its comments. A comment is for the reader, and a blind reader must not see it.
function withoutComments(source){
  let out="",depth=0;
  for(let i=0;i<source.length;){
    const two=source.slice(i,i+2);
    if(two==="/-"){depth++;i+=2;continue;}
    if(two==="-/" && depth){depth--;i+=2;continue;}
    if(depth){if(source[i]==="\n")out+="\n";i++;continue;}
    if(two==="--"){while(i<source.length && source[i]!=="\n")i++;continue;}
    out+=source[i++];
  }
  insist(!depth,"A comment in the Lean statement does not end");
  return out.split("\n").map(l=>l.trimEnd()).filter(Boolean).join("\n")+"\n";
}

// Every declaration with its full name, in order. The last one is the theorem that is to be proved.
export function readStatement(source){
  insist(!/["`\0]/.test(source),"The Lean statement can't hold quotation marks or backticks");
  const clean=withoutComments(source);
  insist(!/^\s*#/m.test(clean),"The Lean statement can't run commands that begin with #");
  const barred=words(clean).find(w=>BARRED.has(w));
  insist(!barred,"The Lean statement can hold imports, definitions and one theorem. It can't use "+barred);
  insist([...clean.matchAll(/^\s*set_option\s+(\S+)/gm)].every(m=>["autoImplicit","maxHeartbeats","synthInstance.maxHeartbeats"].includes(m[1])),"The Lean statement can set only autoImplicit and maxHeartbeats");
  insist(words(source).filter(w=>w==="sorry").length===1 && (source.match(HOLE)||[]).length===1,"The Lean statement needs exactly one sorry, as the proof of its last theorem");
  const scopes=[],declared=[],namespaces=[];
  for(const line of clean.split("\n")){
    const [first,...rest]=words(line);
    if(first==="namespace" || first==="section" || first==="mutual" || first==="noncomputable" && rest[0]==="section"){
      const name=first==="namespace"?rest[0]:null;
      insist(first!=="namespace" || name,"A namespace in the Lean statement has no name");
      scopes.push(name);if(name)namespaces.push(name);
      continue;
    }
    if(first==="end"){insist(scopes.length,"The Lean statement ends a section that it did not open");scopes.pop();continue;}
    const all=[first,...rest],at=all.findIndex(w=>DECLARES.has(w));
    if(at<0 || all.slice(0,at).some(w=>!["noncomputable","private","protected","local","scoped","simp","ext","reducible"].includes(w)))continue;
    const kind=all[at],after=line.slice(line.indexOf(kind)+kind.length).match(new RegExp("^\\s+("+IDENT.source+")","u"));
    declared.push({kind,name:after ? [...scopes.filter(Boolean),after[1]].join(".") : null});
  }
  const last=declared.at(-1);
  insist(last && ["theorem","lemma"].includes(last.kind) && last.name,"The Lean statement must end with the theorem to be proved");
  return {theorem:last.name,clean,declared,namespaces};
}

// The statement as a blind reader sees it: no comments, and neutral names for everything that the file itself names.
export function blindText(source){
  const {theorem,clean,declared,namespaces}=readStatement(source),names=new Map(),spaces=new Map();
  let n=0;
  for(const d of declared)if(d.name){
    const neutral=d.name===theorem ? "target" : "d"+(++n),parts=d.name.split(".");
    for(let i=parts.length-1;i>=0;i--){const key=parts.slice(i).join(".");if(!names.has(key))names.set(key,neutral);}
  }
  for(const s of namespaces)if(!spaces.has(s))spaces.set(s,"n"+(spaces.size+1));
  return clean.split("\n").map(line=>/^\s*(?:namespace|end|open)\b/.test(line) ?
    line.replace(IDENT,w=>spaces.get(w)??names.get(w)??w) :
    line.replace(IDENT,w=>{
      const parts=w.split(".");
      for(let i=parts.length;i>0;i--){const known=names.get(parts.slice(0,i).join("."));if(known)return [known,...parts.slice(i)].join(".");}
      return w;
    })).join("\n");
}

// A Lean file without its comments, and the texts that it still quotes. Everything else stays in its column, because Lean reads those.
export function codeOnly(source){
  const c=[...source.replace(/\r\n?/g,"\n")],out=[],quoted=[];
  let line="",cut=false,depth=0;
  const finish=()=>{if(!cut || line.trim())out.push(cut?line.trimEnd():line);line="";cut=false;};
  const copy=n=>{const text=c.slice(i,i+n).join("");i+=n;for(const [k,part] of text.split("\n").entries()){if(k)finish();line+=part;}return text;};
  let i=0;
  while(i<c.length){
    if(c[i]==="\n"){finish();i++;continue;}
    const two=c[i]+(c[i+1]||"");
    if(depth || two==="/-"){
      const n=two==="/-" || two==="-/" ? 2 : 1;
      depth+=two==="/-" ? 1 : two==="-/" ? -1 : 0;
      line+=" ".repeat(n);cut=true;i+=n;continue;
    }
    if(two==="--"){while(i<c.length && c[i]!=="\n")i++;cut=true;continue;}
    const rest=c.slice(i,i+40).join(""),name=/[\p{L}\p{N}_'!?]/u.test(c[i-1]||""),raw=!name && /^r(#*)"/.exec(rest);
    const letter=!name && /^'(?:\\(?:x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4}|[^\n])|[^'\\\n])'/u.exec(rest);
    if(letter){copy([...letter[0]].length);continue;}
    if(raw || c[i]==='"' || c[i]==="«"){
      const close=raw ? ['"',...raw[1]] : c[i]==="«" ? ["»"] : ['"'];
      let end=i+(raw ? raw[0].length : 1);
      while(end<c.length && !close.every((x,k)=>c[end+k]===x))end+=!raw && c[i]==='"' && c[end]==="\\" ? 2 : 1;
      quoted.push(copy(Math.min(end+close.length,c.length)-i));continue;
    }
    line+=c[i++];
  }
  if(line || cut)finish();
  insist(!depth,"A comment in the Lean file does not end");
  return {code:out.join("\n").replace(/\n*$/,"\n"),quoted};
}

// Whether a file that nobody reads says something to people: a web address, a long quoted text, or a sentence as a name of its own.
// A name is the file's own after a word that introduces names, inside a bracket before its colon, and at the start of a line before a colon, as a field or an auxiliary definition.
// This finds the plain cases. A sentence can also be written as many short names, and then only a report about the file helps.
const NAME=/[\p{L}_][\p{L}\p{N}_'!?]*/gu,STARTS=/(?<![\p{L}\p{N}_'!?.])(?:(?:theorem|lemma|def|abbrev|opaque|structure|class|inductive|instance|namespace|section|alias|universe|have|let|rec|mut|set|replace|by_cases|generalize|suffices|obtain|intros?|rintro|rename_i|next|case|with|fun|λ)(?![\p{L}\p{N}_'!?.])|\|)([^:=↦\n]*)|(?:∀|∃)([^:,\n]*)|[({⦃[]([^:=,(){}[\]⦃⦄\n]*):(?!=)|(?<=^[ \t]*)([\p{L}_][\p{L}\p{N}_'!?.]*)(?=(?:\s*[({⦃[][^(){}[\]⦃⦄\n]*[)}⦄\]])*\s*:)/gmu;
export function speaks({code,quoted}){
  const own=[...code.matchAll(STARTS)].flatMap(m=>(m[1]??m[2]??m[3]??m[4]).match(NAME)||[]);
  return /:\/\/|\bwww\./i.test(code) || quoted.some(q=>[...q].length>40 || /[\p{L}\p{N}-]\.\p{L}{2,}/u.test(q)) || own.some(name=>[...name].length>40);
}

const TACTICS={standard:["rfl","assumption","decide","simp","omega","simp_all","grind"]};
TACTICS.mathlib=[...TACTICS.standard,"norm_num","linarith","positivity","aesop","tauto","ring"];
// The attempt that Atlas makes on its own. A statement that it proves is trivial or weaker than what it stands for.
export function automaticProof(source,profile){
  const tries=TACTICS[profile].map(t=>"    | ("+t+"; done)").join("\n");
  return source.replace(HOLE,()=>":= by\n  first\n"+tries+"\n    | (intros; first\n"+tries.replaceAll("    |","      |")+")");
}

export const EXAMPLE="AtlasExample.assumptions_hold",DISPROOF="AtlasDisproof.statement_is_false";
const MEANS=`
open Lean Elab Term Meta in
/-- Says that the assumptions of a statement never hold. It looks for them behind the file's own definitions too, in each part of an "and" and behind "there is". -/
partial def atlasFail (type : Expr) : MetaM Expr := withTransparency .all <| forallTelescope type fun xs body => do
  let env ← getEnv
  let name := body.getAppFn.constName?.getD \`\`False
  let mut parts := #[]
  if [\`\`And, \`\`Exists, \`ExistsUnique].contains name || (env.getModuleIdxFor? name).isNone then
    if let some next ← unfoldDefinition? body then
      parts := #[← atlasFail (← whnfCore next)]
    else if let some (.inductInfo i) := env.find? name then
      if let [c] := i.ctors then
        if i.numIndices == 0 && !i.isRec then
          parts ← forallTelescope (← inferType (mkAppN (.const c body.getAppFn.constLevels!) body.getAppArgs)) fun fields _ => fields.mapM fun f => do
            let fails ← atlasFail (← inferType f)
            mkForallFVars (fields.filter fun g => fails.containsFVar g.fvarId!) fails
  let fails := (parts.filter (!·.isFalse)).toList
  mkForallFVars xs (fails.tail.foldl mkOr (fails.headD (.const \`\`False [])))
open Lean Elab Term Meta in
elab "atlas_statement% " x:ident : term => do
  let c ← getConstInfo (← realizeGlobalConstNoOverload x)
  return c.instantiateTypeLevelParams (c.levelParams.map fun _ => .zero)
open Lean Elab Term Meta in
elab "atlas_assumptions_fail% " x:ident : term => do
  let c ← getConstInfo (← realizeGlobalConstNoOverload x)
  atlasFail (c.instantiateTypeLevelParams (c.levelParams.map fun _ => .zero))
`;
const about=(name,meaning)=>(source,proof)=>{
  const text="import Lean\n"+source.replace(/\n*$/,"\n")+MEANS+"theorem _root_."+name+" : ¬ ("+meaning+" "+readStatement(source).theorem+") := ";
  return {challenge:text+"by sorry\n",solution:text+proof.replace(/\n*$/,"\n")};
};
// The author's worked example: values for which every assumption of the statement holds. With one, the assumptions can't contradict each other.
export const exampleFiles=about(EXAMPLE,"atlas_assumptions_fail%");
// A proof that the statement is false.
export const disproofFiles=about(DISPROOF,"atlas_statement%");
