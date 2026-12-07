import assert from "node:assert/strict";
import test from "node:test";

import {
  Context,
  DomainError,
  SIMULATOR_TOKEN,
  type FlagEnvironmentConfig,
} from "../routes/_.context.js";
import { reset } from "../scenarios/index.js";

function context(): Context {
  return new Context({} as never);
}

function scenarioContext(value: Context) {
  return {
    context: value,
    loadContext: () => value,
    routes: {},
    route: () => ({}),
  } as never;
}

async function baseline(): Promise<Context> {
  const value = context();
  await reset(scenarioContext(value));
  return value;
}

test("reset installs deterministic projects, environments, flags, and standard segments", async () => {
  const value = await baseline();

  assert.deepEqual(
    value.listProjects().map((project) => project.key),
    ["commerce-platform", "internal-tools"],
  );
  assert.equal(value.listEnvironments("commerce-platform").length, 3);
  assert.equal(value.listFlags("commerce-platform").length, 12);
  assert.equal(value.listFlags("internal-tools").length, 2);
  assert.equal(value.listSegments("commerce-platform", "production").length, 3);
  assert.ok(
    value
      .listSegments("commerce-platform", "production")
      .every((segment) => segment.unbounded === false),
  );
});

test("reads return clones and authentication uses only the fixed simulator token", async () => {
  const value = await baseline();
  const project = value.getProject("commerce-platform");
  project.name = "Mutation outside context";

  assert.equal(value.getProject("commerce-platform").name, "Commerce Platform");
  assert.equal(value.isAuthorized(SIMULATOR_TOKEN), true);
  assert.equal(value.isAuthorized("wrong-token"), false);
  assert.equal(value.isAuthorized(undefined), false);
});

test("CRUD preserves parent relationships and reports explicit domain errors", async () => {
  const value = await baseline();
  value.createEnvironment("commerce-platform", {
    key: "demo",
    name: "Demo",
    color: "eb5757",
  });
  const flag = value.createFlag("commerce-platform", {
    key: "demo-banner",
    name: "Demo banner",
  });
  value.createSegment("commerce-platform", "demo", {
    key: "sales-engineers",
    name: "Sales engineers",
  });

  assert.ok(flag.environments.demo);
  assert.equal(
    value.patchEnvironment("commerce-platform", "demo", [
      { op: "replace", path: "/name", value: "Customer demo" },
    ]).name,
    "Customer demo",
  );
  assert.equal(
    value.patchSegment("commerce-platform", "demo", "sales-engineers", {
      patch: [{ op: "add", path: "/included/-", value: "user-casey" }],
    }).included?.[0],
    "user-casey",
  );

  assert.throws(
    () =>
      value.createSegment("commerce-platform", "demo", {
        key: "large-import",
        name: "Large import",
        unbounded: true,
      }),
    (error) =>
      error instanceof DomainError &&
      error.status === 400 &&
      error.detail.code === "invalid_request",
  );
});

test("feature flag semantic updates are atomic and dry runs do not persist or bump version", async () => {
  const value = await baseline();
  const before = value.getFlag("commerce-platform", "checkout-redesign");
  const semanticContentType =
    "application/json; domain-model=launchdarkly.semanticpatch";

  const preview = value.patchFlag(
    "commerce-platform",
    "checkout-redesign",
    {
      environmentKey: "production",
      instructions: [
        { kind: "turnFlagOn" },
        {
          kind: "addTargets",
          variationId: before.variations[0]!._id,
          values: ["user-preview"],
        },
      ],
    },
    { dryRun: true, contentType: semanticContentType },
  );

  assert.equal(
    (preview.environments.production as FlagEnvironmentConfig).on,
    true,
  );
  assert.equal(
    value.getFlag("commerce-platform", "checkout-redesign")._version,
    before._version,
  );
  assert.equal(
    (
      value.getFlag("commerce-platform", "checkout-redesign").environments
        .production as FlagEnvironmentConfig
    ).on,
    false,
  );

  assert.throws(
    () =>
      value.patchFlag(
        "commerce-platform",
        "checkout-redesign",
        {
          instructions: [
            { kind: "updateName", value: "Should roll back" },
            { kind: "validButUnsupportedInstruction" },
          ],
        },
        { contentType: semanticContentType },
      ),
    (error) => error instanceof DomainError && error.status === 400,
  );
  assert.equal(
    value.getFlag("commerce-platform", "checkout-redesign").name,
    before.name,
  );
});

test("JSON and merge patches persist once and statuses are derived by environment", async () => {
  const value = await baseline();
  const before = value.getFlag("commerce-platform", "checkout-redesign");

  value.patchFlag("commerce-platform", "checkout-redesign", {
    patch: [
      { op: "replace", path: "/description", value: "A revised checkout" },
    ],
  });
  const merged = value.patchFlag(
    "commerce-platform",
    "checkout-redesign",
    { merge: { tags: ["checkout", "candidate"] } },
    { contentType: "application/merge-patch+json" },
  );

  assert.equal(merged._version, before._version + 2);
  assert.deepEqual(merged.tags, ["checkout", "candidate"]);
  assert.equal(
    value.getFlagStatus("commerce-platform", "production", "checkout-redesign")
      .name,
    "inactive",
  );
  assert.deepEqual(
    Object.keys(
      value.getFlagStatusesAcrossEnvironments(
        "commerce-platform",
        "checkout-redesign",
      ).environments,
    ),
    ["production", "staging", "development"],
  );
});

test("flag links are isolated by flag and discarded when their flag is deleted", async () => {
  const value = await baseline();
  const body = {
    key: "checkout-design",
    deepLink: "https://example.com/designs/checkout",
    title: "Checkout design",
    metadata: { team: "checkout" },
  };
  const created = value.createFlagLink(
    "commerce-platform",
    "checkout-redesign",
    body,
  );
  body.metadata.team = "changed externally";
  assert.equal(
    value.listFlagLinks("commerce-platform", "checkout-redesign")[0]?._metadata
      ?.team,
    "checkout",
  );
  assert.deepEqual(value.listFlagLinks("commerce-platform", "search-v2"), []);
  assert.throws(
    () =>
      value.patchFlagLink(
        "commerce-platform",
        "checkout-redesign",
        created._id,
        [
          { op: "replace", path: "/title", value: "Changed" },
          { op: "remove", path: "/_id", value: null },
        ],
      ),
    { status: 400 },
  );
  assert.equal(
    value.listFlagLinks("commerce-platform", "checkout-redesign")[0]?.title,
    "Checkout design",
  );

  value.deleteFlag("commerce-platform", "checkout-redesign");
  value.createFlag("commerce-platform", {
    key: "checkout-redesign",
    name: "New checkout",
  });
  assert.deepEqual(
    value.listFlagLinks("commerce-platform", "checkout-redesign"),
    [],
  );
});

test("scheduled flag changes run in order and are removed after applying", async () => {
  const value = await baseline();
  const scope = {
    projectKey: "commerce-platform",
    featureFlagKey: "search-v2",
    environmentKey: "staging",
  };
  const first = value.createScheduledChange(scope, {
    executionDate: 1_800_000_000_000,
    instructions: [{ kind: "turnFlagOn" }],
  });
  assert.throws(
    () =>
      value.createScheduledChange(scope, {
        executionDate: first.executionDate,
        instructions: [{ kind: "turnFlagOff" }],
      }),
    { status: 409 },
  );
  const next = value.createScheduledChange(scope, {
    executionDate: first.executionDate + 1000,
    instructions: [{ kind: "turnFlagOff" }],
  });
  assert.throws(
    () =>
      value.patchScheduledChange(scope, next._id, {
        instructions: [
          {
            kind: "updateScheduledChangesExecutionDate",
            value: first.executionDate + 500,
          },
          { kind: "unknownInstruction" },
        ],
      }),
    { status: 400 },
  );
  assert.equal(
    value.getScheduledChange(scope, next._id).executionDate,
    next.executionDate,
  );

  value.applyScheduledChangesThrough(first.executionDate);
  assert.deepEqual(
    value.listScheduledChanges(scope).map(({ _id }) => _id),
    [next._id],
  );
  assert.equal(
    (
      value.getFlag(scope.projectKey, scope.featureFlagKey).environments
        .staging as FlagEnvironmentConfig
    ).on,
    true,
  );
  value.applyScheduledChangesThrough(next.executionDate);
  assert.deepEqual(value.listScheduledChanges(scope), []);
  assert.equal(
    (
      value.getFlag(scope.projectKey, scope.featureFlagKey).environments
        .staging as FlagEnvironmentConfig
    ).on,
    false,
  );
});

test("project defaults affect only later flags and explicit fields take precedence", async () => {
  const value = await baseline();
  const project = "commerce-platform";
  const existing = value.getFlag(project, "checkout-redesign");
  const defaults = value.getFlagDefaults(project);
  defaults.booleanDefaults = {
    ...defaults.booleanDefaults,
    trueDisplayName: "Enabled",
    onVariation: 1,
    offVariation: 0,
  };
  defaults.tags = ["managed"];
  value.putFlagDefaults(project, defaults);

  const created = value.createFlag(project, {
    key: "new-defaults",
    name: "New defaults",
  });
  assert.deepEqual(created.tags, ["managed"]);
  assert.equal(created.variations[0]?.name, "Enabled");
  assert.equal(
    (created.environments.staging as FlagEnvironmentConfig).fallthrough
      .variation,
    1,
  );
  assert.equal(
    (created.environments.staging as FlagEnvironmentConfig).offVariation,
    0,
  );
  value.createEnvironment(project, {
    key: "preview",
    name: "Preview",
    color: "7f58af",
  });
  const preview = value.getFlag(project, created.key).environments
    .preview as FlagEnvironmentConfig;
  assert.equal(preview.fallthrough.variation, 1);
  assert.equal(preview.offVariation, 0);
  assert.deepEqual(
    value.getFlag(project, existing.key).variations,
    existing.variations,
  );

  const explicit = value.createFlag(project, {
    key: "explicit-defaults",
    name: "Explicit defaults",
    tags: [],
    defaults: { onVariation: 0, offVariation: 1 },
  });
  assert.deepEqual(explicit.tags, []);
  assert.equal(
    (explicit.environments.staging as FlagEnvironmentConfig).offVariation,
    1,
  );
});

test("flag copy enforces environment versions and copies only selected fields", async () => {
  const value = await baseline();
  const project = "commerce-platform";
  const key = "search-v2";
  const starting = value.patchFlag(project, key, {
    patch: [
      { op: "replace", path: "/environments/staging/on", value: true },
      { op: "replace", path: "/environments/staging/offVariation", value: 0 },
    ],
  });
  const source = starting.environments.staging as FlagEnvironmentConfig;
  const target = starting.environments.production as FlagEnvironmentConfig;
  const request = {
    source: { key: "staging", currentVersion: source.version },
    target: { key: "production", currentVersion: target.version },
    includedActions: ["updateOn" as const],
  };
  const copied = value.copyFlagConfiguration(project, key, request);
  const updated = copied.environments.production as FlagEnvironmentConfig;
  assert.equal(updated.on, true);
  assert.equal(updated.offVariation, target.offVariation);
  assert.equal(updated.salt, target.salt);
  assert.equal(updated.version, target.version + 1);
  assert.deepEqual(copied.environments.staging, source);
  assert.throws(() => value.copyFlagConfiguration(project, key, request), {
    status: 409,
  });
  assert.equal(value.getFlag(project, key)._version, copied._version);
});

test("version discovery uses the pinned release and negotiates request version metadata", () => {
  const value = context();
  assert.deepEqual(value.apiVersions(), {
    validVersions: [20220603, 20240415],
    latestVersion: 20240415,
    currentVersion: 20240415,
    beta: false,
  });
  assert.equal(value.apiVersions("20220603").currentVersion, 20220603);
  assert.equal(value.apiVersions("beta").beta, true);
  assert.equal(value.apiVersions("20191212").currentVersion, 20240415);
});

test("tag discovery reflects current state and filters archived flags", async () => {
  const value = await baseline();
  const project = "commerce-platform";
  value.createFlag(project, {
    key: "tagged",
    name: "Tagged",
    tags: ["temporary-tag", "temporary-tag"],
  });
  assert.deepEqual(value.listTags({ kind: "flag", pre: "temporary-" }).items, [
    "temporary-tag",
  ]);
  value.patchFlag(project, "tagged", {
    instructions: [{ kind: "archiveFlag" }],
  });
  assert.deepEqual(
    value.listTags({ kind: "flag", pre: "temporary-" }).items,
    [],
  );
  assert.deepEqual(
    value.listTags({ kind: "flag", pre: "temporary-", archived: true }).items,
    ["temporary-tag"],
  );
  assert.deepEqual(
    value.listTags({ kind: "project", pre: "temporary-" }).items,
    [],
  );
  value.deleteFlag(project, "tagged");
  assert.deepEqual(
    value.listTags({ pre: "temporary-", archived: true }).items,
    [],
  );
});

test("rotating one SDK key preserves the other credential and other environments", async () => {
  const value = await baseline();
  const project = "commerce-platform";
  const original = value.getEnvironment(project, "staging");
  const legalExpiry = 1_800_000_000_000;
  const rotated = value.resetEnvironmentKey(
    project,
    "staging",
    "apiKey",
    legalExpiry,
  );
  assert.notEqual(rotated.apiKey, original.apiKey);
  assert.equal(rotated.mobileKey, original.mobileKey);
  assert.deepEqual(value.getEnvironment(project, "staging"), rotated);
  assert.notEqual(
    value.getEnvironment(project, "production").apiKey,
    rotated.apiKey,
  );
  assert.throws(
    () => value.resetEnvironmentKey(project, "staging", "apiKey", -1),
    { status: 400 },
  );
  assert.deepEqual(value.getEnvironment(project, "staging"), rotated);
});

test("trigger edits are atomic, and URL rotation is visible in its environment", async () => {
  const value = await baseline();
  const scope = {
    projectKey: "commerce-platform",
    featureFlagKey: "search-v2",
    environmentKey: "staging",
  };
  const original = value.createFlagTrigger(scope, {
    integrationKey: "generic-trigger",
  });
  assert.throws(
    () =>
      value.patchFlagTrigger(scope, original._id, {
        instructions: [
          { kind: "disableTrigger" },
          { kind: "unknownInstruction" },
        ],
      }),
    { status: 400 },
  );
  assert.deepEqual(value.getFlagTrigger(scope, original._id), original);
  const changed = value.patchFlagTrigger(scope, original._id, {
    instructions: [{ kind: "cycleTriggerUrl" }, { kind: "disableTrigger" }],
  });
  assert.notEqual(changed.triggerURL, original.triggerURL);
  assert.equal(changed.enabled, false);
  assert.equal(changed._version, original._version + 1);
  assert.deepEqual(
    value.listFlagTriggers({ ...scope, environmentKey: "production" }),
    [],
  );
});
