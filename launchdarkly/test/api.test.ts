import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import net from "node:net";
import test from "node:test";

import type { Environment } from "../types/components/schemas/Environment.js";
import type { DependentFlagsByEnvironment } from "../types/components/schemas/DependentFlagsByEnvironment.js";
import type { MultiEnvironmentDependentFlags } from "../types/components/schemas/MultiEnvironmentDependentFlags.js";
import type { FlagEnvironmentConfig } from "../routes/_.context.js";
import type { FeatureFlagScheduledChange } from "../types/components/schemas/FeatureFlagScheduledChange.js";
import type { upsertPayloadRep } from "../types/components/schemas/upsertPayloadRep.js";
import type { FlagLinkRep } from "../types/components/schemas/FlagLinkRep.js";
import type { FlagLinkCollectionRep } from "../types/components/schemas/FlagLinkCollectionRep.js";
import { fileURLToPath } from "node:url";
import { counterfact } from "counterfact";
import { Context } from "../routes/_.context.js";

const basePath = fileURLToPath(new URL("../", import.meta.url));
const openApiPath = fileURLToPath(new URL("../openapi.json", import.meta.url));
const token = "ld-simulator-token";

let port: number;
let context: Context;
let server: { stop(): Promise<void> } | undefined;

const getFreePort = async () =>
  new Promise<number>((resolve, reject) => {
    const probe = net.createServer();
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      if (address && typeof address === "object") resolve(address.port);
      else reject(new Error("failed to allocate a local port"));
      probe.close();
    });
    probe.on("error", reject);
  });

const request = (path: string, init: RequestInit = {}, authenticated = true) =>
  fetch(`http://127.0.0.1:${port}${path}`, {
    ...init,
    headers: {
      ...(authenticated ? { authorization: token } : {}),
      ...(init.body ? { "content-type": "application/json" } : {}),
      ...init.headers,
    },
  });

test.before(async () => {
  port = await getFreePort();
  const config = {
    adminApiToken: "",
    alwaysFakeOptionals: false,
    basePath,
    buildCache: false,
    generate: { prune: false, routes: false, types: false },
    openApiPath,
    overlays: [
      fileURLToPath(new URL("../semantic-patch.overlay.yaml", import.meta.url)),
    ],
    port,
    prefix: "",
    proxyPaths: new Map([["", false]]),
    proxyUrl: "",
    startAdminApi: false,
    startRepl: false,
    startServer: true,
    validateRequests: true,
    validateResponses: true,
    watch: { routes: false, types: false },
  };
  const app = await counterfact(config);
  server = await app.start(config);
  context = app.contextRegistry.find("/") as Context;
  context.reset();
});

test.after(async () => server?.stop());

test("enforces the local credential and supports a project-to-flag workflow", async () => {
  const unauthorized = await request("/api/v2/projects", {}, false);
  assert.equal(unauthorized.status, 401);
  assert.deepEqual(await unauthorized.json(), {
    code: "unauthorized",
    message: "Invalid simulator access token",
  });

  const project = await request("/api/v2/projects", {
    method: "POST",
    body: JSON.stringify({ key: "storefront", name: "Storefront" }),
  });
  assert.equal(project.status, 201);
  assert.equal(((await project.json()) as { key: string }).key, "storefront");

  const environment = await request(
    "/api/v2/projects/storefront/environments",
    {
      method: "POST",
      body: JSON.stringify({
        key: "preview",
        name: "Preview",
        color: "2f80ed",
      }),
    },
  );
  assert.equal(environment.status, 201);

  const flag = await request("/api/v2/flags/storefront", {
    method: "POST",
    body: JSON.stringify({
      key: "alternate-checkout",
      name: "Alternate checkout",
    }),
  });
  assert.equal(flag.status, 201);
  const created = (await flag.json()) as {
    _version: number;
    variations: Array<{ _id: string }>;
  };

  const enabled = await request(
    "/api/v2/flags/storefront/alternate-checkout?dryRun=false",
    {
      method: "PATCH",
      headers: {
        "content-type":
          "application/json; domain-model=launchdarkly.semanticpatch",
      },
      body: JSON.stringify({
        environmentKey: "preview",
        instructions: [
          { kind: "turnFlagOn" },
          {
            kind: "updateOffVariation",
            variationId: created.variations[1]!._id,
          },
        ],
      }),
    },
  );
  assert.equal(enabled.status, 200);
  assert.equal(
    ((await enabled.json()) as { _version: number })._version,
    created._version + 1,
  );

  const status = await request(
    "/api/v2/flag-statuses/storefront/preview/alternate-checkout",
  );
  assert.equal(status.status, 200);
  assert.equal(((await status.json()) as { name: string }).name, "active");

  const jsonPatch = await request(
    "/api/v2/flags/storefront/alternate-checkout",
    {
      method: "PATCH",
      body: JSON.stringify({
        patch: [
          {
            op: "add",
            path: "/description",
            value: "Rolls out the new checkout.",
          },
        ],
      }),
    },
  );
  assert.equal(jsonPatch.status, 200);
  assert.equal(
    context.getFlag("storefront", "alternate-checkout").description,
    "Rolls out the new checkout.",
  );
});

test("semantic patches are atomic and dry runs do not persist", async () => {
  context.reset();
  context.createProject({ key: "platform", name: "Platform" });
  const original = context.createFlag("platform", {
    key: "dark-mode",
    name: "Dark mode",
  });

  const rejected = await request("/api/v2/flags/platform/dark-mode", {
    method: "PATCH",
    headers: {
      "content-type":
        "application/json; domain-model=launchdarkly.semanticpatch",
    },
    body: JSON.stringify({
      environmentKey: "production",
      instructions: [
        { kind: "turnFlagOn" },
        { kind: "notImplementedByTheSimulator" },
      ],
    }),
  });
  assert.equal(rejected.status, 400);
  assert.equal(
    context.getFlag("platform", "dark-mode")._version,
    original._version,
  );
  assert.equal(
    (
      context.getFlag("platform", "dark-mode").environments.production as {
        on: boolean;
      }
    ).on,
    false,
  );

  const preview = await request(
    "/api/v2/flags/platform/dark-mode?dryRun=true",
    {
      method: "PATCH",
      headers: {
        "content-type":
          "application/json; domain-model=launchdarkly.semanticpatch",
      },
      body: JSON.stringify({
        environmentKey: "production",
        instructions: [{ kind: "turnFlagOn" }],
      }),
    },
  );
  assert.equal(preview.status, 200);
  assert.equal(
    (
      (await preview.json()) as {
        environments: { production: { on: boolean } };
      }
    ).environments.production.on,
    true,
  );
  assert.equal(
    (
      context.getFlag("platform", "dark-mode").environments.production as {
        on: boolean;
      }
    ).on,
    false,
  );
});

test("clients can create, update, list, and delete links attached to a flag", async () => {
  context.reset();
  context.createProject({ key: "checkout", name: "Checkout" });
  context.createFlag("checkout", { key: "new-flow", name: "New flow" });
  const path = "/api/v2/flag-links/projects/checkout/flags/new-flow";
  const empty = await request(path);
  assert.equal(empty.status, 200);
  assert.deepEqual(((await empty.json()) as FlagLinkCollectionRep).items, []);

  const create = await request(path, {
    method: "POST",
    body: JSON.stringify({
      key: "review",
      deepLink: "https://example.com/reviews/checkout",
      title: "Checkout review",
    }),
  });
  assert.equal(create.status, 201);
  assert.match(create.headers.get("content-type") ?? "", /^application\/json/);
  const original = (await create.json()) as FlagLinkRep;
  assert.equal(original._key, "review");
  assert.equal(original._deepLink, "https://example.com/reviews/checkout");

  const patch = await request(`${path}/${original._id}`, {
    method: "PATCH",
    body: JSON.stringify([
      { op: "replace", path: "/title", value: "Approved design" },
    ]),
  });
  assert.equal(patch.status, 200);
  assert.equal(((await patch.json()) as FlagLinkRep).title, "Approved design");
  const listed = await request(path);
  assert.deepEqual(
    ((await listed.json()) as FlagLinkCollectionRep).items.map(
      ({ title }) => title,
    ),
    ["Approved design"],
  );

  const removed = await request(`${path}/review`, { method: "DELETE" });
  assert.equal(removed.status, 204);
  assert.equal(await removed.text(), "");
  const secondDelete = await request(`${path}/review`, { method: "DELETE" });
  assert.equal(secondDelete.status, 404);
  assert.equal(
    ((await secondDelete.json()) as { code: string }).code,
    "not_found",
  );
  assert.deepEqual(
    ((await (await request(path)).json()) as FlagLinkCollectionRep).items,
    [],
  );
});

test("scheduled changes have a persistent environment-scoped HTTP lifecycle", async () => {
  context.reset();
  context.createProject({ key: "release", name: "Release" });
  context.createFlag("release", { key: "new-flow", name: "New flow" });
  const path =
    "/api/v2/projects/release/flags/new-flow/environments/production/scheduled-changes";
  const create = await request(path, {
    method: "POST",
    body: JSON.stringify({
      executionDate: 1_800_000_000_000,
      instructions: [{ kind: "turnFlagOn" }],
    }),
  });
  assert.equal(create.status, 201);
  const created = (await create.json()) as FeatureFlagScheduledChange;
  assert.equal(created.executionDate, 1_800_000_000_000);
  const detailPath = `${path}/${created._id}`;

  const updated = await request(detailPath, {
    method: "PATCH",
    headers: {
      "content-type":
        "application/json; domain-model=launchdarkly.semanticpatch",
    },
    body: JSON.stringify({
      instructions: [
        {
          kind: "replaceScheduledChangesInstructions",
          value: [{ kind: "turnFlagOff" }],
        },
      ],
    }),
  });
  assert.equal(updated.status, 200);
  const loaded = await request(detailPath);
  assert.equal(loaded.status, 200);
  const change = (await loaded.json()) as FeatureFlagScheduledChange;
  assert.equal(change._version, 2);
  assert.deepEqual(change.instructions, [{ kind: "turnFlagOff" }]);
  const listed = await request(path);
  assert.equal(listed.status, 200);
  assert.deepEqual(
    (
      (await listed.json()) as { items: Array<FeatureFlagScheduledChange> }
    ).items.map(({ _id }) => _id),
    [created._id],
  );

  const removed = await request(detailPath, { method: "DELETE" });
  assert.equal(removed.status, 204);
  assert.equal(await removed.text(), "");
  const missing = await request(detailPath);
  assert.equal(missing.status, 404);
  assert.equal(((await missing.json()) as { code: string }).code, "not_found");
  assert.deepEqual(
    context.listScheduledChanges({
      projectKey: "release",
      featureFlagKey: "new-flow",
      environmentKey: "production",
    }),
    [],
  );
});

test("project flag defaults can be read, replaced, and atomically patched", async () => {
  context.reset();
  context.createProject({ key: "payments", name: "Payments" });
  const path = "/api/v2/projects/payments/flag-defaults";
  const initial = await request(path);
  assert.equal(initial.status, 200);
  const original = (await initial.json()) as upsertPayloadRep;
  assert.deepEqual(original.tags, []);
  const put = await request(path, {
    method: "PUT",
    body: JSON.stringify({
      ...original,
      tags: ["billing"],
      temporary: false,
    }),
  });
  assert.equal(put.status, 200);
  assert.deepEqual(((await put.json()) as upsertPayloadRep).tags, ["billing"]);

  const bad = await request(path, {
    method: "PATCH",
    body: JSON.stringify([
      { op: "replace", path: "/tags", value: [] },
      { op: "replace", path: "/booleanDefaults/onVariation", value: 2 },
    ]),
  });
  assert.equal(bad.status, 400);
  assert.equal(
    ((await bad.json()) as { code: string }).code,
    "invalid_request",
  );
  const patch = await request(path, {
    method: "PATCH",
    body: JSON.stringify([
      { op: "add", path: "/tags/-", value: "customer-facing" },
    ]),
  });
  assert.equal(patch.status, 200);
  assert.deepEqual(((await patch.json()) as upsertPayloadRep).tags, [
    "billing",
    "customer-facing",
  ]);
  const flag = await request("/api/v2/flags/payments", {
    method: "POST",
    body: JSON.stringify({
      key: "settlement-status",
      name: "Settlement status",
    }),
  });
  assert.equal(flag.status, 201);
  const created = (await flag.json()) as {
    temporary: boolean;
    tags: Array<string>;
  };
  assert.equal(created.temporary, false);
  assert.deepEqual(created.tags, ["billing", "customer-facing"]);
});

test("flag copy and prerequisite queries agree across environments", async () => {
  context.reset();
  context.createProject({ key: "discovery", name: "Discovery" });
  context.createFlag("discovery", { key: "search", name: "Search" });
  context.createFlag("discovery", {
    key: "semantic-search",
    name: "Semantic search",
  });
  context.patchFlag("discovery", "semantic-search", {
    patch: [
      {
        op: "add",
        path: "/environments/test/prerequisites/-",
        value: { key: "search", variation: 0 },
      },
    ],
  });
  const flags = "/api/v2/flags/discovery";
  const before = await request(`${flags}/production/search/dependent-flags`);
  assert.equal(before.status, 200);
  assert.deepEqual(((await before.json()) as { items: unknown[] }).items, []);
  const copy = await request(`${flags}/semantic-search/copy`, {
    method: "POST",
    body: JSON.stringify({
      source: { key: "test" },
      target: { key: "production" },
      includedActions: ["updatePrerequisites"],
    }),
  });
  assert.equal(copy.status, 201);
  const response = (await copy.json()) as {
    environments: { production: FlagEnvironmentConfig };
  };
  assert.deepEqual(response.environments.production.prerequisites, [
    { key: "search", variation: 0 },
  ]);

  const after = await request(`${flags}/production/search/dependent-flags`);
  assert.equal(after.status, 200);
  assert.deepEqual(
    ((await after.json()) as DependentFlagsByEnvironment).items.map(
      ({ key }) => key,
    ),
    ["semantic-search"],
  );
  const all = await request(`${flags}/search/dependent-flags`);
  assert.equal(all.status, 200);
  assert.deepEqual(
    ((await all.json()) as MultiEnvironmentDependentFlags).items.map(
      ({ key, environments }) => [
        key,
        environments.map(({ key: environment }) => environment),
      ],
    ),
    [["semantic-search", ["production", "test"]]],
  );
});

test("API discovery returns local links, the pinned contract, and synthetic IP ranges", async () => {
  const root = await request("/api/v2");
  assert.equal(root.status, 200);
  const discovery = (await root.json()) as {
    links: { projects: { href: string } };
  };
  assert.equal(discovery.links.projects.href, "/api/v2/projects");

  const spec = await request("/api/v2/openapi.json");
  assert.equal(spec.status, 200);
  assert.match(spec.headers.get("content-type") ?? "", /^application\/json/);
  const expected = JSON.parse(await readFile(openApiPath, "utf8")) as object;
  assert.deepEqual(await spec.json(), expected);

  const versions = await request("/api/v2/versions", {
    headers: { "LD-API-Version": "beta" },
  });
  assert.equal(versions.status, 200);
  assert.deepEqual(await versions.json(), {
    validVersions: [20220603, 20240415],
    latestVersion: 20240415,
    currentVersion: 20240415,
    beta: true,
  });

  const ips = await request("/api/v2/public-ip-list");
  assert.equal(ips.status, 200);
  assert.deepEqual(await ips.json(), {
    addresses: ["192.0.2.0/24"],
    outboundAddresses: ["198.51.100.0/24"],
  });
});

test("HTTP tag discovery reflects flag creation and validates resource kinds", async () => {
  context.reset();
  context.createProject({
    key: "support",
    name: "Support",
    tags: ["support-web"],
  });
  const before = await request("/api/v2/tags?kind=flag&pre=support-");
  assert.equal(before.status, 200);
  assert.deepEqual(((await before.json()) as { items: string[] }).items, []);

  const created = await request("/api/v2/flags/support", {
    method: "POST",
    body: JSON.stringify({
      key: "new-inbox",
      name: "New inbox",
      tags: ["support-agent", "support-mobile"],
    }),
  });
  assert.equal(created.status, 201);
  const list = await request("/api/v2/tags?kind=flag&pre=support-");
  assert.equal(list.status, 200);
  const collection = (await list.json()) as {
    items: string[];
    totalCount: number;
  };
  assert.deepEqual(collection.items, ["support-agent", "support-mobile"]);
  assert.equal(collection.totalCount, 2);
  const invalid = await request("/api/v2/tags?kind=not-a-resource");
  assert.equal(invalid.status, 400);
  assert.equal(
    ((await invalid.json()) as { code: string }).code,
    "invalid_request",
  );
});

test("SDK key rotation is persisted and isolated from the REST credential", async () => {
  context.reset();
  context.createProject({ key: "shipping", name: "Shipping" });
  const path = "/api/v2/projects/shipping/environments/production";
  const original = context.getEnvironment("shipping", "production");
  const resetSdk = await request(`${path}/apiKey`, { method: "POST" });
  assert.equal(resetSdk.status, 200);
  const next = (await resetSdk.json()) as Environment;
  assert.notEqual(next.apiKey, original.apiKey);
  assert.equal(next.mobileKey, original.mobileKey);

  const resetMobile = await request(`${path}/mobileKey`, { method: "POST" });
  assert.equal(resetMobile.status, 200);
  const mobile = (await resetMobile.json()) as Environment;
  assert.notEqual(mobile.mobileKey, original.mobileKey);
  assert.equal(mobile.apiKey, next.apiKey);
  const read = await request(path);
  assert.equal(read.status, 200);
  assert.deepEqual(await read.json(), mobile);
  assert.equal(
    (await request(path, { headers: { authorization: mobile.apiKey } })).status,
    401,
  );
});

test("flag trigger management persists action changes and deletion over HTTP", async () => {
  context.reset();
  context.createProject({ key: "warehouse", name: "Warehouse" });
  context.createFlag("warehouse", {
    key: "optimized-packing",
    name: "Optimized packing",
  });
  const path = "/api/v2/flags/warehouse/optimized-packing/triggers/production";
  const create = await request(path, {
    method: "POST",
    body: JSON.stringify({
      integrationKey: "generic-trigger",
      instructions: [{ kind: "turnFlagOn" }],
    }),
  });
  assert.equal(create.status, 201);
  const trigger = (await create.json()) as { _id: string; enabled: boolean };
  assert.equal(trigger.enabled, true);
  const itemPath = `${path}/${trigger._id}`;
  const patch = await request(itemPath, {
    method: "PATCH",
    headers: {
      "content-type":
        "application/json; domain-model=launchdarkly.semanticpatch",
    },
    body: JSON.stringify({
      instructions: [
        {
          kind: "replaceTriggerActionInstructions",
          value: [{ kind: "turnFlagOff" }],
        },
      ],
    }),
  });
  assert.equal(patch.status, 200);
  const item = await request(itemPath);
  assert.equal(item.status, 200);
  assert.deepEqual(
    ((await item.json()) as { instructions: unknown[] }).instructions,
    [{ kind: "turnFlagOff" }],
  );
  const collection = await request(path);
  assert.equal(collection.status, 200);
  assert.deepEqual(
    ((await collection.json()) as { items: Array<{ _id: string }> }).items.map(
      ({ _id }) => _id,
    ),
    [trigger._id],
  );

  const removed = await request(itemPath, { method: "DELETE" });
  assert.equal(removed.status, 204);
  assert.equal(await removed.text(), "");
  assert.equal((await request(itemPath)).status, 404);
});
