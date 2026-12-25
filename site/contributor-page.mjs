// Everything on the public record under one name. A completed review has one entry, whichever way it went.
import {all} from "./record.mjs";
import {atlasText} from "./atlas-copy.mjs";
import {esc,heading,link,listing,page,url} from "./views.mjs";

const named=(list,role="")=>`EXISTS(SELECT 1 FROM json_each(r.body,'$.content.${list}') a WHERE json_extract(a.value,'$.name')=?${role?` AND json_extract(a.value,'$.role')='${role}'`:""})`;
const reviewed=`((r.kind='fault' AND ${named("authors","reviewer")}) OR (r.kind='review_decision' AND ${named("contributors","assessment")}))`;

export async function contributorPage(env,name){
  const reviews=await all(env,`SELECT r.id,r.revision,r.title,r.kind,json_extract(r.body,'$.content.created_at') AS at,json_extract(r.body,'$.content.field') AS field,json_extract(r.body,'$.content.fault.proposal') AS proposal
    FROM revisions r JOIN heads USING(id,revision) WHERE ${reviewed} ORDER BY r.seq DESC LIMIT 200`,name,name);
  const rows=await all(env,`SELECT DISTINCT r.id,r.title,r.kind FROM revisions r JOIN heads USING(id,revision)
    WHERE (${named("authors")} OR ${named("contributors")}) AND NOT ${reviewed} LIMIT 100`,name,name,name,name);
  return page(name,heading(name)+"<p>Public attribution by displayed name.</p>"+(rows.length || !reviews.length?listing(rows):"")+
    (reviews.length?"<h2>Completed reviews</h2><ul class=listing>"+reviews.map(r=>
      "<li>"+link("/records/"+url(r.id)+"/revisions/"+r.revision,atlasText(r.title))+"<div class=dim>"+
        esc([r.at?.slice(0,10),r.field,r.proposal?"Returned to its author":r.kind==="fault"?"Fault confirmed":"Accepted"].filter(Boolean).join(" · "))+"</div></li>").join("")+"</ul>":""));
}
