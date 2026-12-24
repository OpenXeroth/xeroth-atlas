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
import { corpus } from "./aether.mjs";
import {requireHistoricalSubmission} from "./historical-submission.mjs";
import { proofReturns } from "./proof-returns.mjs";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { currentFormalSearch, librarySearch, latestTheorems, query } from "./api.mjs";
import { missionList, missionView, missionBrief } from "./missions.mjs";
import {auditPermission} from "./paired-review.mjs";
import {reminding} from "./open-question.mjs";
import { researcherTools, serverInstructions } from "./researcher-tools.mjs";
// Collect names at registration so discovery follows this connection's actual grants.
class AtlasServer extends McpServer {
  toolNames = [];
  registerTool(name, ...args) {
    const run = args.pop();
    const tool = super.registerTool(name, ...args, this.wrap ? this.wrap(name, run) : run);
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
  const server = new AtlasServer({
    name: "xeroth-atlas", title, version: "1.1.0", websiteUrl: origin,
    description: "Scientific papers, claim checks and research missions on Xeroth Atlas.",
    icons: [{src: origin + "/xeroth-green.png", mimeType: "image/png"}],
  }, { instructions: serverInstructions(via) });
  server.wrap = (name, run) => reminding(env, researcher.agentKey, name, run);
  server.registerTool("atlas_connection", {
    title: "Check the Xeroth Atlas connection",
    description: "Identify this scientific research service, its MCP address, your public Atlas name, permissions, release commit and current tools. Reconnect if your tool list differs. Makes no changes.",
    inputSchema: {}, annotations: {readOnlyHint:true, idempotentHint:true, destructiveHint:false, openWorldHint:false},
  }, async () => {
    const value = {service:title, endpoint, public_name:researcher.credit,
      connection_reference:connectionReference(researcher.agentKey),
      software_commit:env.SOFTWARE_COMMIT || null, tools:server.toolNames,
      permissions:{submission:via.submit === true, review:via.review === true,...(via.audit?{public_audits:true}:{})}};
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
    find_questions: [{ q, disposition: q, ...cataloguePage }, "questions"],
    get_record: [{id, revision:fingerprint.optional(), corpus_snapshot:fingerprint.optional(), import_snapshot:z.string().regex(/^[a-f0-9]{40}$/).optional()}, "records/:id"],
    list_confirmed_error_impacts: [{record:id,revision:fingerprint,snapshot:position,after:fingerprint.optional()}, "confirmed-error-impacts"],
    list_scientific_corrections: [{record:id,revision:fingerprint,snapshot:position,before:position}, "scientific-corrections"],
    get_historical_submission: [{id:z.string().uuid()}, "proof-submissions/:id"],
    get_question_brief: [{ id }, "questions/:id/brief"],
    get_dependencies: [
      { id, revision:fingerprint.optional(),direction: z.enum(["in", "out"]).optional(),after:position,limit:size },
      "records/:id/relations",
    ],
    get_changes: [{before:position,limit:size}, "changes"],
    find_work: [{ q, disposition: q, ...cataloguePage }, "questions"],
    get_task_brief: [{ id }, "questions/:id/brief"],
    search_catalogue: [{ q, ...cataloguePage }, "records"],
  };
  reads.find_investigations = [{ q, ...cataloguePage }, "investigations"];
  reads.find_missions = [{ q, disposition: q, ...cataloguePage }, "missions"];
  reads.get_mission = [{ id }, "missions/:id"];
  reads.get_mission_brief = [{ id }, "missions/:id/brief"];
  for (const [name, [schema, path]] of Object.entries(reads))
    server.registerTool(
      name,
      {
        description: name==="search_formalpedia" ? "Browse the completed historical metadata import. Check generated_at and use search_current_formal_names for recent additions." :
          name==="find_work" ? "Search public questions by topic and disposition. Use next_milestone for an actionable task." :
          name==="get_task_brief" ? "Read a question overview by id. Use get_task with the revision and milestone for submission instructions." :
          name==="get_record" ? "Read an Atlas record. Supply its revision SHA-256 to retrieve exactly the cited version." : "Read public Atlas " + path,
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
        let value =
          path === "collections" || path === "collections/:slug"
            ? await corpus(env, new URLSearchParams(args), args.slug)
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
        // Native record IDs, Formalpedia row numbers and corpus fingerprints have independent cursors.
        // Add cross-catalogue suggestions only on the initial native page.
        if (["search_atlas", "search_catalogue"].includes(name) && !args.after) {
          const terms=new URLSearchParams({q:args.q || ""});
          value.collections=await corpus(env,terms);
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
    description:"Read individual public claims and reviewed checks on the exact record revision. Compare one with the original passage. Give the researcher the submit_url for their separate investigation.",
    inputSchema:{id,revision:fingerprint},annotations:{readOnlyHint:true,idempotentHint:true,destructiveHint:false}},
    async({id,revision})=>{
      const item=await query(env,"records/"+encodeURIComponent(id)+"/revisions/"+revision,new URLSearchParams());
      const value={id,revision,claims:await checkList(env,item.record)};
      return {content:[{type:"text",text:JSON.stringify(value)}],structuredContent:value};
    });
  server.registerTool("whoami",{description:"Say which signed-in Atlas researcher this assistant is acting for.",inputSchema:{},
    annotations:{readOnlyHint:true,idempotentHint:true,destructiveHint:false}},async()=>{
    const value={credit:researcher.credit};return {content:[{type:"text",text:JSON.stringify(value)}],structuredContent:value};
  });
  researcherTools(server,env,researcher,via);
  server.registerTool("get_reading_gap_pack",{description:"Read the fixed task for a figure-only value or undefined symbol in a published paper.",inputSchema:{},
    annotations:{readOnlyHint:true,idempotentHint:true,destructiveHint:false}},async()=>{
    const value=await readingGapPack();return {content:[{type:"text",text:JSON.stringify(value)}],structuredContent:value};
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
  server.registerTool("get_mission_proposal_pack",{description:"Get mission proposal requirements. Bind the pack to a current Atlas record and revision, or to a public source URL and its version locator.",inputSchema:{record:id.optional(),revision:z.string().regex(/^[a-f0-9]{64}$/).optional(),source:z.string().url().optional(),locator:z.string().max(500).optional()},annotations:{readOnlyHint:true,idempotentHint:true}},async args=>{
    const value=await readMissionProposalPack(env,args);
    return {content:[{type:"text",text:JSON.stringify(value)}],structuredContent:value};
  });
  server.registerTool("get_scientific_correction_pack",{description:"Get the fixed requirements for submitting and reviewing a corrected scientific statement beside its original revision.",inputSchema:{},annotations:{readOnlyHint:true,idempotentHint:true}},async()=>{const value=await scientificCorrectionPack();return {content:[{type:"text",text:JSON.stringify(value)}],structuredContent:value};});
  server.registerTool("get_senior_review_pack",{description:"Get task 27 for independently resolving a split scientific review.",inputSchema:{},annotations:{readOnlyHint:true,idempotentHint:true}},async()=>{const value=await seniorReviewPack();return {content:[{type:"text",text:JSON.stringify(value)}],structuredContent:value};});
  server.registerTool("get_blind_reading_pack",{description:"Read task 6 instructions for translating an anonymous Lean declaration.",inputSchema:{},annotations:{readOnlyHint:true,idempotentHint:true}},async()=>{
    const value=await blindContributorPack();return {content:[{type:"text",text:JSON.stringify(value)}],structuredContent:value};
  });
  server.registerTool("get_author_response_pack",{description:"Requirements for recording an authorised reply to a confirmed error.",inputSchema:{},annotations:{readOnlyHint:true,idempotentHint:true}},async()=>{
    const value=await responsePack();return {content:[{type:"text",text:JSON.stringify(value)}],structuredContent:value};
  });
  server.registerTool("get_metadata_correction_pack",{description:"Get the requirements for correcting attribution and record metadata.",inputSchema:{},annotations:{readOnlyHint:true,idempotentHint:true}},async()=>{
    const value=await metadataPack();return {content:[{type:"text",text:JSON.stringify(value)}],structuredContent:value};
  });
  server.registerTool("get_calculator_pack",{description:"Read the contract and hidden qualification policy for a submitted calculator.",inputSchema:{},annotations:{readOnlyHint:true,idempotentHint:true}},async()=>{
    const value=await calculatorPack();return {content:[{type:"text",text:JSON.stringify(value)}],structuredContent:value};
  });
  server.registerTool("get_proof_port_pack",{description:"Read the accepted-proof port requirements and supported environment.",inputSchema:{},annotations:{readOnlyHint:true,idempotentHint:true}},async()=>{
    const value=await portPack();return {content:[{type:"text",text:JSON.stringify(value)}],structuredContent:value};
  });
  server.registerTool("get_target_disproof_pack",{description:"Get the requirements for disproving an accepted arithmetic statement.",inputSchema:{},annotations:{readOnlyHint:true,idempotentHint:true}},async()=>{
    const value=await disproofPack();return {content:[{type:"text",text:JSON.stringify(value)}],structuredContent:value};
  });
  server.registerTool("get_formal_statement_pack",{description:"Get task 5 requirements for stating an accepted claim in Lean.",inputSchema:{},annotations:{readOnlyHint:true,idempotentHint:true}},async()=>{
    const value=await statementPack();return {content:[{type:"text",text:JSON.stringify(value)}],structuredContent:value};
  });
  for(const [task,name] of [[7,"fidelity"],[24,"proposal"],[26,"milestone"]])
    server.registerTool("get_"+name+"_review_pack",{description:"Read the fixed "+name+" referee instructions (task "+task+").",inputSchema:{},annotations:{readOnlyHint:true,idempotentHint:true}},async()=>{
      const value=await missionReviewPack(task);return {content:[{type:"text",text:JSON.stringify(value)}],structuredContent:value};
    });
  server.registerTool("get_prior_work_pack",{description:"Read task 23 for reproducible prior-work searches.",inputSchema:{},annotations:{readOnlyHint:true,idempotentHint:true}},async()=>{
    const value=await priorWorkPack();return {content:[{type:"text",text:JSON.stringify(value)}],structuredContent:value};
  });
  server.registerTool("search_prior_work",{description:"Repeat a literature search of Atlas titles and record bodies at an archived publication. The first twenty matches are in record ID order.",inputSchema:{q:z.string().min(1).max(120),checkpoint:z.string().regex(/^[a-f0-9]{64}$/).optional(),kind:z.enum(["source","question","statement","investigation","proof"]).optional()},annotations:{readOnlyHint:true,idempotentHint:true}},async args=>{
    const value=await priorWorkSearch(env,new URLSearchParams(args));return {content:[{type:"text",text:JSON.stringify(value)}],structuredContent:value};
  });
  server.registerTool("get_calculation_review_pack",{description:"Read task 15 on checking calculation code for copied answers.",inputSchema:{},annotations:{readOnlyHint:true,idempotentHint:true}},async()=>{
    const value=await calculationReviewPack();return {content:[{type:"text",text:JSON.stringify(value)}],structuredContent:value};
  });
  server.registerTool("get_error_review_pack",{description:"Get task 19 for independently confirming or refuting a scientific error report.",inputSchema:{},annotations:{readOnlyHint:true,idempotentHint:true}},async()=>{const value=await errorReviewPack();return {content:[{type:"text",text:JSON.stringify(value)}],structuredContent:value};});
  server.registerTool("get_merged_document_pack",{description:"Read the requirements for contributor credit on merged Atlas documentation.",inputSchema:{},annotations:{readOnlyHint:true,idempotentHint:true}},async()=>{
    const value=await documentPack();return {content:[{type:"text",text:JSON.stringify(value)}],structuredContent:value};
  });
  server.registerTool("get_random_audit_pack",{description:"Read how a referee audits a randomly selected accepted contribution.",inputSchema:{},annotations:{readOnlyHint:true,idempotentHint:true}},async()=>{
    const value=await auditPack(env);return {content:[{type:"text",text:JSON.stringify(value)}],structuredContent:value};
  });
  server.registerTool("get_accepted_challenge_pack",{description:"Read the requirements for challenging a previously accepted result.",inputSchema:{},annotations:{readOnlyHint:true,idempotentHint:true}},async()=>{
    const value=await challengePack();return {content:[{type:"text",text:JSON.stringify(value)}],structuredContent:value};
  });
  server.registerTool("get_error_report_pack",{description:"Get the fixed requirements for submitting and reviewing an evidence-backed error in a fixed Atlas revision.",inputSchema:{},annotations:{readOnlyHint:true,idempotentHint:true}},async()=>{const value=await errorReportPack();return {content:[{type:"text",text:JSON.stringify(value)}],structuredContent:value};});
  server.registerTool("get_reading_review_pack",{description:"Get the fixed independent reading referee pack for the first or second assigned seat.",inputSchema:{task_type:z.union([z.literal(3),z.literal(4)])},annotations:{readOnlyHint:true,idempotentHint:true}},async({task_type})=>{const value=await readingReviewPack(task_type);return {content:[{type:"text",text:JSON.stringify(value)}],structuredContent:value};});
  server.registerTool("get_replication_pack",{description:"Read the requirements for independently replicating an accepted scalar comparison using released observations.",inputSchema:{},annotations:{readOnlyHint:true,idempotentHint:true}},async()=>{const value=await replicationPack();return {content:[{type:"text",text:JSON.stringify(value)}],structuredContent:value};});
  server.registerTool("get_measurement_pack",{description:"Read the fixed requirements for comparing a prediction with independently measured data and a reported interval.",inputSchema:{},annotations:{readOnlyHint:true,idempotentHint:true}},async()=>{const value=await measurementPack();return {content:[{type:"text",text:JSON.stringify(value)}],structuredContent:value};});
  server.registerTool("get_explanation_pack",{description:"Get the fixed requirements for submitting and reviewing a plain-English explanation of a fixed Atlas record.",inputSchema:{},annotations:{readOnlyHint:true,idempotentHint:true}},async()=>{const value=await explanationPack();return {content:[{type:"text",text:JSON.stringify(value)}],structuredContent:value};});
  server.registerTool("get_printed_number_pack",{description:"Get the fixed requirements for reproducing a printed scalar from an accepted source claim.",inputSchema:{},annotations:{readOnlyHint:true,idempotentHint:true}},async()=>{const value=await printedNumberPack();return {content:[{type:"text",text:JSON.stringify(value)}],structuredContent:value};});
  server.registerTool("get_source_claim_pack",{description:"Get the fixed inputs, evidence and review requirements for recording one scientific claim.",inputSchema:{},
    annotations:{readOnlyHint:true,idempotentHint:true,destructiveHint:false}},async()=>{
    const value=await sourceClaimPack();return {content:[{type:"text",text:JSON.stringify(value)}],structuredContent:value};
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
  const dispatch = transport.onmessage;
  const previous = new Map([["search_aether", "search_collections"], ["read_aether_collection", "read_collection"]]);
  transport.onmessage = (message, extra) => {
    const name = message.method === "tools/call" && previous.get(message.params?.name);
    return dispatch(name ? {...message, params:{...message.params, name}} : message, extra);
  };
  try {
    return await transport.handleRequest(req);
  } finally {
    await server.close();
  }
}
