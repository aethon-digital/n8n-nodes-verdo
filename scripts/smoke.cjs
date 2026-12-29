// Smoke test for the compiled node: runs execute() for each operation against a fake n8n
// context that records the HTTP request instead of sending it. Run after `npm run build`.
const assert = require("node:assert/strict");
const { Verdo } = require("../dist/nodes/Verdo/Verdo.node.js");
const { VerdoApi } = require("../dist/credentials/VerdoApi.credentials.js");

const node = new Verdo();
const cred = new VerdoApi();

function ctx(params, reply = {}) {
  const calls = [];
  return {
    calls,
    getInputData: () => [{ json: {} }],
    getNode: () => ({ name: "Verdo", type: "n8n-nodes-verdo.verdo", typeVersion: 1, parameters: {} }),
    getCredentials: async () => ({ apiKey: "vdok_test", baseUrl: "https://verdo.test/api/" }),
    getNodeParameter: (name, _i, fallback) => {
      if (name in params) return params[name];
      if (name === "choices.choice") return params.choices ?? fallback;
      return fallback;
    },
    continueOnFail: () => false,
    helpers: {
      httpRequestWithAuthentication: async function (credType, options) {
        calls.push({ credType, ...options });
        return reply;
      },
    },
  };
}

async function run(params, reply) {
  const c = ctx(params, reply);
  const out = await node.execute.call(c);
  return { call: c.calls[0], out: out[0] };
}

(async () => {
  const d = node.description;
  assert.equal(d.name, "verdo");
  assert.equal(d.usableAsTool, true);
  const resources = d.properties.find((p) => p.name === "resource").options.map((o) => o.value);
  assert.deepEqual(resources, ["decision", "pastDecision"]);
  const opProps = d.properties.filter((p) => p.name === "operation");
  for (const p of opProps) assert.ok(p.options.length <= 5, "at most 5 operations per resource");
  const ops = opProps.flatMap((p) => p.options.map((o) => o.value)).sort();
  assert.deepEqual(ops, ["cancel", "check", "create", "edit", "list", "precedent", "search"]);
  assert.deepEqual(d.icon, { light: "file:verdo.svg", dark: "file:verdo.dark.svg" });
  assert.ok(cred.icon && cred.icon.light && cred.icon.dark);
  assert.equal(cred.authenticate.properties.headers.Authorization, "=Bearer {{$credentials.apiKey}}");
  assert.equal(cred.test.request.url, "/zapier/auth/test");

  let r = await run(
    { operation: "create", title: "Ship it?", choices: [{ text: "Yes" }, { text: "No" }], createFields: { tags: "eng, ops", idempotencyKey: "k1" } },
    { id: "d1", url: "u", created: true },
  );
  assert.equal(r.call.credType, "verdoApi");
  assert.equal(r.call.method, "POST");
  assert.equal(r.call.url, "https://verdo.test/api/zapier/decisions");
  assert.deepEqual(r.call.body, { title: "Ship it?", options: ["Yes", "No"], method: "single_choice", deadline_hours: 48, authority_mode: "majority", anonymous: false, source_agent: "n8n", tags: ["eng", "ops"], idempotency_key: "k1" });
  assert.ok(!("participants" in r.call.body));
  assert.equal(r.out[0].json.id, "d1");

  r = await run({ operation: "check", decisionId: "d1" }, { decision: { decision_id: "d1", status: "decided", outcome: null, outcome_option_label: "Yes", authorization: { level: "preference" } } });
  assert.equal(r.call.url, "https://verdo.test/api/zapier/decisions/d1");
  // The chosen option is outcome_option_label; outcome is the later review verdict.
  assert.equal(r.out[0].json.outcome_option_label, "Yes");
  assert.equal(r.out[0].json.outcome, null);
  assert.equal(r.out[0].json.authorization.level, "preference");
  const check = opProps.flatMap((p) => p.options).find((o) => o.value === "check");
  assert.match(check.description, /chosen option/);
  assert.doesNotMatch(check.description, /outcome/);

  r = await run({ operation: "list", listFilters: { lifecycleStatus: ["active", "decided"], sourceAgent: "n8n" } }, { decisions: [{ id: "a" }, { id: "b" }] });
  assert.equal(r.call.url, "https://verdo.test/api/zapier/decisions/search");
  assert.deepEqual(r.call.qs, { lifecycle_status: "active,decided", source_agent: "n8n" });
  assert.equal(r.out.length, 2);

  r = await run({ operation: "search", query: "onboarding", limit: 5 }, { decisions: [{ id: "p1" }] });
  assert.equal(r.call.url, "https://verdo.test/api/zapier/decisions/precedent");
  assert.deepEqual(r.call.qs, { query: "onboarding", limit: 5 });
  assert.equal(r.out[0].json.execution_authorized, false);

  r = await run({ operation: "precedent", decisionId: "p1" }, { precedent: { id: "p1", winner: "Ship it" } });
  assert.equal(r.call.url, "https://verdo.test/api/zapier/decisions/p1/precedent");

  r = await run({ operation: "cancel", decisionId: "d1", reason: "Changed" }, { id: "d1", status: "cancelled" });
  assert.equal(r.call.url, "https://verdo.test/api/v1/decisions/d1/cancel");
  assert.deepEqual(r.call.body, { reason: "Changed" });

  r = await run({ operation: "edit", decisionId: "d1", editFields: { title: "Ship now?", options: "Yes, Later" } }, { id: "d1", changed: true });
  assert.equal(r.call.url, "https://verdo.test/api/v1/decisions/d1/edit");
  assert.deepEqual(r.call.body, { title: "Ship now?", options: ["Yes", "Later"] });

  await assert.rejects(run({ operation: "create", title: "Ship it?", choices: [{ text: "Yes" }] }), /2-10 options/);
  await assert.rejects(run({ operation: "edit", decisionId: "d1", editFields: {} }), /Nothing to edit/);

  console.log("smoke: all 7 operations + credential + guards OK");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
