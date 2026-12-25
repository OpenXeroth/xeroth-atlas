// The tests run on Node's SQLite. The site's own database refuses larger statements and rows, so the tests get its limits
// (measured in the Worker runtime on 25 December 2026, and https://developers.cloudflare.com/durable-objects/platform/limits/).
import {createRequire,syncBuiltinESMExports} from "node:module";
const sqlite=createRequire(import.meta.url)("node:sqlite"),{DatabaseSync}=sqlite;
const limits={length:2097152,sqlLength:100000,column:100,exprDepth:100,compoundSelect:5,vdbeOp:25000,functionArg:100,likePatternLength:50,variableNumber:100,triggerDepth:10};
sqlite.DatabaseSync=class extends DatabaseSync{
  constructor(...args){super(...args);if(this.limits)Object.assign(this.limits,limits);}
};
syncBuiltinESMExports();
