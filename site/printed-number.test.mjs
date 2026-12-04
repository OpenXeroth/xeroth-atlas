import {test} from "node:test";
import assert from "node:assert/strict";
import {matchesPrinted,comparePrintedOutput} from "./printed-number.mjs";
import {sha,bytes} from "./record.mjs";
test("Printed-number decisions derive from the whole output, exact unit and decimal precision",async()=>{
  assert.ok(matchesPrinted(".050", ".05"));
  assert.ok(matchesPrinted("0.805","0.80"));
  assert.equal(matchesPrinted("0.8050000000000001","0.80"),false);
  assert.ok(matchesPrinted("-1.255e-8","-1.25e-8"));
  assert.throws(()=>matchesPrinted("Infinity","0.80"));
  const spec={quantity:"learning rate",unit:"1",printed:"0.8"};
  async function calc(value,overrides={}){return comparePrintedOutput(spec,{ran:true,exit:0,stdout:value,stdout_bytes:bytes(value).length,stdout_sha256:await sha(value),...overrides});}
  assert.deepEqual(await calc("learning rate\t0.800\t1\n"),{outcome:"matches",value:"0.800"});
  assert.equal((await calc("learning rate\t0.90\t1\n")).outcome,"differs");
  assert.equal((await calc("learning rate\t0.80\tpercent\n")).outcome,"invalid_output");
  assert.equal((await calc("learning rate\t0.80\t1\n",{stdout_bytes:12000})).outcome,"incomplete_output");
});
