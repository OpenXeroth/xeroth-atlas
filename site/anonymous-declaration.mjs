// Replay the restricted arithmetic reader's variable renaming from the immutable original.
export function anonymousDeclaration(source,theorem){
 if(typeof source!=="string" || typeof theorem!=="string" || /\/-|["`]/.test(source))return null;
 const clean=source.replace(/--[^\n]*/g,"");
 const name="[A-Za-z_][A-Za-z_0-9]*(?:\\.[A-Za-z_][A-Za-z_0-9]*)*";
 const header=new RegExp("^((?:[ \\t]*(?:import "+name+"|namespace "+name+"|set_option autoImplicit false)?[ \\t]*\\n)*)[ \\t]*theorem\\s+("+name+")\\s+([\\s\\S]+?)\\s*:=\\s*by\\s+sorry\\s*(?:end(?:[ \\t]+"+name+")?\\s*)*$").exec(clean);
 if(!header)return null;
 const scopes=[...header[1].matchAll(/^\s*namespace\s+([A-Za-z_][A-Za-z_0-9.]*)/gm)].map(m=>m[1]);
 if([...scopes,header[2]].join(".")!==theorem)return null;
 const names=new Map(),parts=["theorem anonymous_target"];
 const expression=text=>{
  const normalized=text.trim().replace(/\s+/g," ");
  if(!normalized || /[^A-Za-z0-9_ ()+*%<>=^/≤≥≠∧∨¬→↔-]/u.test(normalized))return null;
  const words=normalized.match(/[A-Za-z_][A-Za-z_0-9]*/g)||[];
  if(words.some(w=>!names.has(w) && !["Nat","Int","True","False"].includes(w)))return null;
  return normalized.replace(/[A-Za-z_][A-Za-z_0-9]*/g,w=>names.get(w)??w);
 };
 let rest=header[3].trim();
 while(rest.startsWith("(")){
  const group=/^\(\s*([A-Za-z_][A-Za-z_0-9]*(?:\s+[A-Za-z_][A-Za-z_0-9]*)*)\s*:\s*([^()]+)\)\s*/.exec(rest);
  if(!group)return null;
  const vars=group[1].trim().split(/\s+/),type=expression(group[2]);
  if(!type || new Set(vars).size!==vars.length || vars.some(v=>names.has(v)||["Nat","Int","True","False"].includes(v)))return null;
  for(const v of vars)names.set(v,"v"+(names.size+1));
  parts.push("("+vars.map(v=>names.get(v)).join(" ")+" : "+type+")");rest=rest.slice(group[0].length);
 }
 const conclusion=rest.startsWith(":") && expression(rest.slice(1));
 return conclusion?[...parts,":",conclusion].join(" "):null;
}
