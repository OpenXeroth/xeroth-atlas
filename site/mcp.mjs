import {asking,reminding,reviewing} from "./open-question.mjs";
import {conversationHelp,startConversation,whichConversation} from "./conversations.mjs";
import {checkList} from "./claim-check.mjs";
import {connectionReference} from "./agent-keys.mjs";
import {documentPack} from "./document-credit.mjs";
import {auditPack} from "./random-audit.mjs";
import {challengePack} from "./scientific-challenge.mjs";
import {responsePack} from "./author-response.mjs";
import {metadataPack} from "./metadata-correction.mjs";
import {calculatorPack} from "./calculator-trial.mjs";
import {portPack} from "./contributor-proof-port.mjs";
import {disproofPack} from "./target-disproof.mjs";
import {blindContributorPack} from "./blind-contributor.mjs";
import {statementPack} from "./formal-statement.mjs";
import {priorWorkSearch,priorWorkPack} from "./prior-work-search.mjs";
import {seniorReviewPack} from "./senior-service.mjs";
import {calculationReviewPack} from "./calculation-review.mjs";
import {missionReviewPack} from "./mission-review.mjs";
import {errorReviewPack} from "./error-review-service.mjs";
import {readingGapPack,listReadingGaps} from "./source-reading-gap.mjs";
import {sourceClaimPack,listSourceClaims} from "./source-claim.mjs";
import { checkSourcePassage, passageSources } from "./source-passage.mjs";
import { readMilestonePack } from "./milestone-pack.mjs";
import {readMissionProposalPack} from "./desk.mjs";
import {scientificCorrectionPack} from "./scientific-correction.mjs";
import {errorReportPack} from "./error-report.mjs";
import {readingReviewPack} from "./reading-review.mjs";
import {replicationPack} from "./independent-replication.mjs";
import {measurementPack} from "./measurement.mjs";
import {explanationPack} from "./record-explanation.mjs";
import {printedNumberPack} from "./printed-number.mjs";
import { reportedTest,reportedPassage } from "./reported-test.mjs";
import { fisherExact } from "./fisher.mjs";
import { checkTable } from "./rounded-counts.mjs";
import { corpus, filePart } from "./aether.mjs";
import { dependencies } from "./connections.mjs";
import { raised, raisedQuestion } from "./raised-questions.mjs";
import { collection } from "./public.mjs";
import { searchAll } from "./search.mjs";
import {requireHistoricalSubmission} from "./historical-submission.mjs";
import { proofReturns } from "./proof-returns.mjs";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { sha } from "./record.mjs";
import { currentFormalSearch, librarySearch, latestTheorems, query } from "./api.mjs";
import { missionList, missionView, missionBrief } from "./missions.mjs";
import {auditPermission} from "./paired-review.mjs";
import {ownerAssistant} from "./owner-tools.mjs";
import { refusal, researcherTools, serverInstructions } from "./researcher-tools.mjs";
// Collect names at registration so discovery follows this connection's actual grants.
class AtlasServer extends McpServer {
  toolNames = [];
  registerTool(name, {inputSchema: input = {}, ...config}, run) {
    // Every tool takes the chat's number, so that Atlas can keep one chat's work apart from another's.
    const conversation = z.string().max(20).optional().describe(conversationHelp);
    const inputSchema = input instanceof z.ZodType ? input.extend({conversation}) : {...input, conversation};
    const tool = super.registerTool(name, {...config, inputSchema}, this.wrap(name, run));
    this.toolNames.push(name);
    return tool;
  }
}
export async function mcp(req, env, researcher, via) {
  if (req.method !== "POST")
    return new Response(null, { status: 405, headers: { allow: "POST" } });
  const origin = new URL(req.url).origin;
  const endpoint = origin + "/mcp";
  const title = "Xeroth Atlas";
  if(via.review && await auditPermission(env,researcher))via={...via,audit:true};
  if(await ownerAssistant(env,researcher,via))via={...via,owner:true};
  const server = new AtlasServer({
    name: "xeroth-atlas", title, version: "1.1.0", websiteUrl: origin,
    description: "Scientific papers, claim checks and research missions on Xeroth Atlas.",
    icons: [{src: origin + "/xeroth-green.png", mimeType: "image/png"}],
  }, { instructions: serverInstructions(via) });
  // An app that keeps its session for a whole chat shows by it which chat is asking. Atlas gave it that session's name.
  const opened = req.headers.get("mcp-session-id");
  researcher.transport = /^[0-9a-f-]{36}$/.test(opened || "") ? await sha(researcher.agentKey + ":" + opened) : null;
  server.wrap = (name, run) => async ({conversation, ...args} = {}, extra) => {
    try { researcher.chat = await whichConversation(env, researcher, conversation); } catch (e) { return refusal(e); }
    if (!researcher.chat && researcher.transport && reviewing.has(name)) researcher.chat = {id: await startConversation(env, researcher), known: false};
    return reminding(env, asking(researcher), name, run)(args, extra);
  };
  server.registerTool("atlas_connection", {
    title: "Check the Xeroth Atlas connection",
    description: "Identify this scientific research service, its MCP address, your public Atlas name, permissions, release commit and current tools. Reconnect if your tool list differs. Makes no changes.",
    inputSchema: {}, annotations: {readOnlyHint:true, idempotentHint:true, destructiveHint:false, openWorldHint:false},
  }, async () => {
    const value = {service:title, endpoint, public_name:researcher.credit,
      connection_reference:connectionReference(researcher.agentKey),
      software_commit:env.SOFTWARE_COMMIT || null, tools:server.toolNames,
      permissions:{submission:via.submit === true, review:via.review === true,...(via.owner?{owner:true}:{}),...(via.audit?{public_audits:true}:{})}};
    return {content:[{type:"text", text:JSON.stringify(value)}], structuredContent:value};
  });
  const id = z.string().min(1).max(128),
    q = z.string().max(120).optional();
  const size=z.number().int().min(1).max(100).optional();
  const position=z.union([z.number().int().nonnegative().safe(),z.string().regex(/^[0-9]{1,16}$/)]).optional();
  const fingerprint=z.string().regex(/^[a-f0-9]{64}$/);
  const cataloguePage={after:z.string().max(256).optional(),snapshot:position,limit:size};
  const reads = {
    search_collections: [
      {
        q,
        family: q,
        view: z.enum(["changes"]).optional(),
        after: q,
        snapshot: q,
      },
      "collections",
    ],
    read_collection: [
      {
        slug: id,
        q,
        kind: q,
        state: q,
        record: z.string().max(600).optional(),
        offset: z.number().int().nonnegative().optional().describe("For a long program or proof, the next_offset of the previous reply"),
        after: q,
        snapshot: q,
      },
      "collections/:slug",
    ],
    find_proof_returns: [
      {
        q,
        status: q,
        paper: q,
        after: q,
        snapshot: q,
        view: z.enum(["changes"]).optional(),
      },
      "proof-returns",
    ],
    get_latest_exported_theorem: [
      { theorem: z.string().min(1).max(300), environment: q },
      "library/live",
    ],
    search_current_formal_names: [{q:z.string().min(1).max(300),allow_previous:z.literal("1").optional().describe("Search the last complete export while the newest one is indexing")}, "library/current"],
    search_formalpedia: [
      { q, after: z.string().optional(), snapshot: z.string().optional() },
      "library",
    ],
    search_atlas: [{ q, kind: q, field: q, ...cataloguePage }, "records"],
    find_questions: [{ q, disposition: q, raised:z.string().max(240).optional().describe("The id of a question that the map raises"), ...cataloguePage }, "questions"],
    get_record: [{id, revision:fingerprint.optional(), corpus_snapshot:fingerprint.optional(), import_snapshot:z.string().regex(/^[a-f0-9]{40}$/).optional()}, "records/:id"],
    list_confirmed_error_impacts: [{record:id,revision:fingerprint,snapshot:position,after:fingerprint.optional()}, "confirmed-error-impacts"],
    list_scientific_corrections: [{record:id,revision:fingerprint,snapshot:position,before:position}, "scientific-corrections"],
    get_historical_submission: [{id:z.string().uuid()}, "proof-submissions/:id"],
    get_question_brief: [{ id }, "questions/:id/brief"],
    get_dependencies: [
      { paper:z.string().max(80).optional().describe("arXiv number of a paper, such as 2009.02824"), result:z.string().max(60).optional().describe("A result of that paper as it is printed, such as Theorem 2, or its record, such as c004. Leave it out for the papers that use this one"),
        direction: z.enum(["in", "out"]).optional(), id:id.optional().describe("Instead of a paper: an Atlas record"), revision:fingerprint.optional(),after:position,limit:size },
      "records/:id/relations",
    ],
    get_changes: [{before:position,limit:size}, "changes"],
  };
  reads.find_investigations = [{ q, ...cataloguePage }, "investigations"];
  reads.find_missions = [{ q, disposition: q, ...cataloguePage }, "missions"];
  reads.get_mission = [{ id }, "missions/:id"];
  reads.get_mission_brief = [{ id }, "missions/:id/brief"];
  const about={
    search_collections:"List the paper collections Atlas has read, by topic or family.",
    read_collection:"Read one paper's collection: its claims, reported errors, results, programs and proofs. Send record for one of them. A claim comes with its whole record: source, what it says, conditions, what it rests on, what was found, where the proof fails, the corrected statement, what relied on it and its history. kind=error lists the reported errors.",
    find_proof_returns:"List theorem targets with their proof status, by topic, paper or status.",
    get_latest_exported_theorem:"Read one theorem from the newest Formalpedia export by its full name.",
    search_current_formal_names:"Search theorem and definition names in the newest Formalpedia export.",
    search_formalpedia:"Browse the completed historical metadata import. Check generated_at and use search_current_formal_names for recent additions.",
    search_atlas:"Search everything in Atlas by words: missions and results, and under published the claims, reported errors and checks of every paper. Send the paper or key of a match to read_collection.",
    find_questions:"List research questions by topic and disposition. Under raised it lists what the map asks and no mission has taken up. Send raised with one of their ids for everything Atlas holds on it. Use next_milestone for work you can start.",
    get_record:"Read an Atlas record. Supply its revision SHA-256 to retrieve exactly the cited version.",
    list_confirmed_error_impacts:"List the results that depend on a record with a confirmed error.",
    list_scientific_corrections:"List accepted corrections to an exact record revision.",
    get_historical_submission:"Read a proof submission from before Atlas, by its id.",
    get_question_brief:"Read a question as a short text overview.",
    get_dependencies:"Answer “what rests on this result?” (in) and “what does it rest on?” (out). Send a paper and a result, such as 2009.02824 and Theorem 2. The answer names each result, how one uses the other, the passage that shows it, and any error reported in what it rests on. With id it lists the links of an Atlas record.",
    get_changes:"List recent publications, newest first.",
    find_investigations:"List accepted findings, by topic.",
    find_missions:"List research missions with their milestone progress, by topic and disposition.",
    get_mission:"Read a mission: its question, known results, sources and every milestone with its state.",
    get_mission_brief:"Read a mission as a short text overview.",
  };
  for (const [name, [schema, path]] of Object.entries(reads))
    server.registerTool(
      name,
      {
        description: about[name],
        inputSchema: schema,
        annotations: {
          readOnlyHint: true,
          idempotentHint: true,
          destructiveHint: false,
        },
      },
      async (args) => {
        if (path.startsWith("missions")) {
          let value;
          if (path === "missions") {
            const result = await query(
              env,
              "questions",
              new URLSearchParams(args),
            );
            value = {
              results: await missionList(env, result.results),
              next: result.next,
              snapshot: result.snapshot,
            };
          } else {
            const m = await missionView(
              env,
              await query(
                env,
                "questions/" + encodeURIComponent(args.id),
                new URLSearchParams(),
              ),
            );
            value = path.endsWith("brief")
              ? { id: m.id, markdown: missionBrief(m) }
              : m;
          }
          return {
            content: [{ type: "text", text: JSON.stringify(value) }],
            structuredContent: value,
          };
        }
        let value = name === "get_dependencies" && !args.id ? await dependencies(env, args) : name === "find_questions" && args.raised ? await raisedQuestion(env, args.raised) :
          path === "collections" || path === "collections/:slug"
            ? await collection(env, new URLSearchParams(args), args.slug)
            : path === "proof-returns"
              ? await proofReturns(env, new URLSearchParams(args))
              : path === "proof-submissions/:id" ? await requireHistoricalSubmission(env,args.id)
              : path === "library/current" ? await currentFormalSearch(env,new URLSearchParams(args))
              : path === "library/live"
                ? await latestTheorems(env, new URLSearchParams(args))
                : path === "library"
                  ? await librarySearch(env, new URLSearchParams(args))
                  : await query(
                      env,
                      path.replace(":id", encodeURIComponent(args.id || ""))+(name==="get_record" && args.revision ? "/revisions/"+args.revision : ""),
                      new URLSearchParams(args),
                    );
        if (value.record?.file) value.record.file = filePart(value.record.file, args.offset);
        if (name === "find_questions" && !args.raised && !args.after && !args.disposition)
          value.raised = (await raised(env, { subject: args.q })).filter((x) => !x.missions.length).slice(0, 12).map(({ id, question, field }) => ({ id, question, field }));
        // Native record IDs, Formalpedia row numbers and corpus fingerprints have independent cursors.
        // Add cross-catalogue suggestions only on the initial native page.
        if (name==="search_atlas" && !args.after) {
          const terms=new URLSearchParams({q:args.q || ""});
          value.collections=await corpus(env,terms);
          value.published=(await searchAll(env,terms)).records;
          if(!args.field && (!args.kind || ["statement","definition"].includes(args.kind))){
            value.formalpedia=await librarySearch(env,new URLSearchParams({q:args.q||"",limit:"10"}));
          }
        }
        return {
          content: [{ type: "text", text: JSON.stringify(value) }],
          structuredContent: value,
        };
      },
    );
  server.registerTool("get_claim_checks",{
    description:"Read individual public claims and reviewed checks on the exact record revision. Compare one with the original passage. Submit a check with contribute, kind claim_check, or give the researcher its submit_url.",
    inputSchema:{id,revision:fingerprint},annotations:{readOnlyHint:true,idempotentHint:true,destructiveHint:false}},
    async({id,revision})=>{
      const item=await query(env,"records/"+encodeURIComponent(id)+"/revisions/"+revision,new URLSearchParams());
      const value={id,revision,claims:await checkList(env,item.record)};
      return {content:[{type:"text",text:JSON.stringify(value)}],structuredContent:value};
    });
  researcherTools(server,env,researcher,via);
  // One tool for every rule set. Twenty-six separate tools each returned one short fixed document.
  const rules={reading_gap:readingGapPack,scientific_correction:scientificCorrectionPack,senior_review:seniorReviewPack,blind_reading:blindContributorPack,
    author_response:responsePack,metadata_correction:metadataPack,calculator:calculatorPack,proof_port:portPack,target_disproof:disproofPack,formal_statement:statementPack,
    fidelity_review:()=>missionReviewPack(7),proposal_review:()=>missionReviewPack(24),milestone_review:()=>missionReviewPack(26),prior_work:priorWorkPack,
    calculation_review:calculationReviewPack,error_review:errorReviewPack,merged_document:documentPack,random_audit:()=>auditPack(env),accepted_challenge:challengePack,
    error_report:errorReportPack,first_reading_review:()=>readingReviewPack(3),second_reading_review:()=>readingReviewPack(4),replication:replicationPack,
    measurement:measurementPack,explanation:explanationPack,printed_number:printedNumberPack,source_claim:sourceClaimPack,
    mission_proposal:args=>readMissionProposalPack(env,args)};
  server.registerTool("get_rules",{description:"Read the acceptance rules for one kind of contribution or review. For mission_proposal, name the starting record and revision, or a public source and locator.",
    inputSchema:{kind:z.enum(Object.keys(rules)),record:id.optional(),revision:fingerprint.optional(),source:z.string().url().optional(),locator:z.string().max(500).optional()},
    annotations:{readOnlyHint:true,idempotentHint:true,destructiveHint:false}},async({kind,...args})=>{
    const value=await rules[kind](args);return {content:[{type:"text",text:JSON.stringify(value)}],structuredContent:value};
  });
  server.registerTool("list_recorded_reading_gaps",{description:"List accepted reading gaps for an exact paper version.",
    inputSchema:{paper:z.string().max(64),before:z.string().regex(/^[1-9][0-9]{0,13}$/).optional()},
    annotations:{readOnlyHint:true,idempotentHint:true,destructiveHint:false}},async args=>{
    const value=await listReadingGaps(env,new URLSearchParams(args));return {content:[{type:"text",text:JSON.stringify(value)}],structuredContent:value};
  });
  server.registerTool("list_recorded_source_claims",{description:"Read accepted source claims from an exact registered paper revision. Pass the returned cursor to read more.",
    inputSchema:{paper:z.string().max(64),before:z.string().regex(/^[1-9][0-9]{0,13}$/).optional()},
    annotations:{readOnlyHint:true,idempotentHint:true,destructiveHint:false}},async args=>{
    const value=await listSourceClaims(env,new URLSearchParams(args));return {content:[{type:"text",text:JSON.stringify(value)}],structuredContent:value};
  });
  server.registerTool("search_prior_work",{description:"Repeat a literature search of Atlas titles and record bodies at an archived publication. The first twenty matches are in record ID order.",inputSchema:{q:z.string().min(1).max(120),checkpoint:z.string().regex(/^[a-f0-9]{64}$/).optional(),kind:z.enum(["source","question","statement","investigation","proof"]).optional()},annotations:{readOnlyHint:true,idempotentHint:true}},async args=>{
    const value=await priorWorkSearch(env,new URLSearchParams(args));return {content:[{type:"text",text:JSON.stringify(value)}],structuredContent:value};
  });
  server.registerTool("list_source_passage_files",{
    description:"List the exact paper revisions, original file hashes and source roots admitted for passage verification.",inputSchema:{},
    annotations:{readOnlyHint:true,idempotentHint:true,destructiveHint:false}
  },async()=>({content:[{type:"text",text:JSON.stringify(passageSources)}],structuredContent:passageSources}));
  server.registerTool("verify_source_passage",{
    description:"Verify the quoted UTF-8 bytes at an exact position in a registered original paper source.",
    inputSchema:{receipt:z.object({checker:z.enum(["atlas.source-passage/1","atlas.source-passage/2"]),attestation:z.record(z.string(),z.unknown()).optional(),file_sha256:z.string().length(64),offset:z.number().int().nonnegative(),quote:z.string().max(160),
      chunks:z.array(z.object({data:z.string().max(32),siblings:z.array(z.string().length(64)).max(23)})).min(1).max(11)})},
    annotations:{readOnlyHint:true,idempotentHint:true,destructiveHint:false}
  },async({receipt})=>{
    const source=await checkSourcePassage(receipt);
    const value={paper:source.paper,file:source.file,offset:receipt.offset,quote:receipt.quote,scope:"Exact source bytes at the stated offset"};
    return {content:[{type:"text",text:JSON.stringify(value)}],structuredContent:value};
  });
  server.registerTool("get_milestone_task_pack",{
    description:"Read the instructions, fixed inputs, output schema and checks for a specific published mission revision and milestone.",
    inputSchema:{record:id,revision:z.string().regex(/^[a-f0-9]{64}$/),milestone:z.string().regex(/^m[1-9][0-9]?$/),evidence_kind:id,gap:z.literal("1").optional()},
    annotations:{readOnlyHint:true,idempotentHint:true,destructiveHint:false}
  },async args=>{
    const value=await readMilestonePack(env,args);
    return {content:[{type:"text",text:JSON.stringify(value)}],structuredContent:value};
  });
  server.registerTool("read_reported_test_passage",{
    description:"Transcribe one reported statistic with its original quote and UTF-8 offset. Calculate only when conventional, unadjusted tails are confirmed.",
    inputSchema:{passage:z.string().min(1).max(8000),conventional_tails:z.boolean().optional()},annotations:{readOnlyHint:true,idempotentHint:true,openWorldHint:false}
  },async({passage,conventional_tails})=>{
    const value=reportedPassage(passage,conventional_tails===true);
    return {content:[{type:"text",text:JSON.stringify(value)}],structuredContent:value};
  });
  server.registerTool("check_reported_test",{
    description:"Check consistency of a printed statistic and p value with rounding. Two-sided t, z and r, upper-tail F, chi2, Q and Qb. Example: counts 't 28 2.0', reported '<.05'.",
    inputSchema:{counts:z.string().max(80),reported:z.string().max(32)},
    annotations:{readOnlyHint:true,idempotentHint:true,openWorldHint:false},
  },async({counts,reported})=>{
    const value=reportedTest(counts,reported);
    return {content:[{type:"text",text:JSON.stringify(value)}],structuredContent:value};
  });
  server.registerTool("check_fisher_exact",{
    description:"Return the exact conditional Fisher probability and check a printed probability or inequality from a 2 by 2 table of independent observations.",
    inputSchema:{table:z.tuple([z.tuple([z.number().int().nonnegative(),z.number().int().nonnegative()]),z.tuple([z.number().int().nonnegative(),z.number().int().nonnegative()])]),
      alternative:z.enum(["two-sided","less","greater"]),reported:z.string().max(32).optional(),relation:z.enum(["rounded","<","<=",">",">="]).optional()},
    annotations:{readOnlyHint:true,idempotentHint:true,openWorldHint:false},
  },async({table,alternative,reported,relation})=>{
    const result=fisherExact(table,alternative,reported,relation);
    return {content:[{type:"text",text:JSON.stringify(result)}],structuredContent:result};
  });
  server.registerTool("check_pooled_proportion", {
    description: "Check integer counts for disjoint subgroups and their unweighted pool. Supply proportions as printed decimal strings, preserving trailing zeros.",
    inputSchema: {
      groups: z.array(z.object({size:z.number().int().min(1).max(99999999), proportion:z.string().max(8)})).min(2).max(100),
      pooled: z.string().max(8), ties: z.enum(["either","up"]),
    },
    annotations: {readOnlyHint:true, idempotentHint:true, openWorldHint:false},
  }, async ({groups,pooled,ties}) => {
    const input = groups.map(group => group.size + " " + group.proportion).join("\n");
    const result = {method:"rounded-pooled-counts/v1",ties,...checkTable(input,pooled,ties)};
    return {content:[{type:"text",text:JSON.stringify(result)}], structuredContent:result};
  });
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  // Keep saved read calls working without advertising retired names. Translate
  // only after transport parsing and size checks, before SDK schema validation.
  let opening = false;
  const dispatch = transport.onmessage;
  const previous = new Map([["search_aether", "search_collections"], ["read_aether_collection", "read_collection"]]);
  transport.onmessage = (message, extra) => {
    opening ||= message.method === "initialize";
    const name = message.method === "tools/call" && previous.get(message.params?.name);
    return dispatch(name ? {...message, params:{...message.params, name}} : message, extra);
  };
  try {
    const response = await transport.handleRequest(req);
    if (opening && response.ok) response.headers.set("mcp-session-id", crypto.randomUUID());
    return response;
  } finally {
    await server.close();
  }
}
