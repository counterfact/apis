import { existsSync, readFileSync } from "node:fs";
import ts from "typescript";

type Operation = { operationId?: string; tags?: Array<string> };
type Status = "implemented" | "random" | "empty" | "missing";

const methods = new Set([
  "get",
  "post",
  "put",
  "patch",
  "delete",
  "head",
  "options",
  "trace",
]);

const specification = JSON.parse(
  readFileSync(new URL("../openapi.json", import.meta.url), "utf8"),
) as { paths: Record<string, Record<string, Operation>> };

function classifyHandlers(url: URL): Map<string, Status> {
  const states = new Map<string, Status>();
  if (!existsSync(url)) return states;

  const source = ts.createSourceFile(
    url.href,
    readFileSync(url, "utf8"),
    ts.ScriptTarget.Latest,
    true,
  );
  for (const statement of source.statements) {
    if (
      !ts.isVariableStatement(statement) ||
      !statement.modifiers?.some(
        (entry) => entry.kind === ts.SyntaxKind.ExportKeyword,
      )
    ) {
      continue;
    }
    for (const { name, initializer } of statement.declarationList
      .declarations) {
      if (
        !ts.isIdentifier(name) ||
        !initializer ||
        !ts.isArrowFunction(initializer)
      ) {
        continue;
      }
      let body = initializer.body;
      if (ts.isBlock(body)) {
        const [statement] = body.statements;
        if (body.statements.length === 0) {
          states.set(name.text, "empty");
          continue;
        }
        if (
          body.statements.length === 1 &&
          statement &&
          ts.isReturnStatement(statement) &&
          statement.expression
        ) {
          body = statement.expression;
        }
      }
      const stub = /^\$\.response\[\d+\]\.(random|empty)\(\)$/.exec(
        body.getText(source),
      );
      states.set(
        name.text,
        stub ? (stub[1] as "random" | "empty") : "implemented",
      );
    }
  }
  return states;
}

const counts: Record<Status, number> = {
  implemented: 0,
  random: 0,
  empty: 0,
  missing: 0,
};
const remaining = [];
for (const [path, item] of Object.entries(specification.paths)) {
  const url = new URL(`../routes${path}.ts`, import.meta.url);
  const handlers = classifyHandlers(url);
  for (const [method, operation] of Object.entries(item)) {
    if (!methods.has(method)) continue;
    const verb = method.toUpperCase();
    const status = handlers.get(verb) ?? "missing";
    counts[status] += 1;
    if (status !== "implemented") {
      remaining.push({
        method: verb,
        path,
        operationId: operation.operationId,
        tag: operation.tags?.[0] ?? "Other",
        status,
      });
    }
  }
}

console.log(
  JSON.stringify(
    {
      contractOperations: Object.values(counts).reduce(
        (sum, count) => sum + count,
        0,
      ),
      ...counts,
      remaining: remaining.length,
      ...(process.argv.includes("--details") ? { operations: remaining } : {}),
    },
    null,
    2,
  ),
);
if (process.argv.includes("--check-complete") && remaining.length > 0) {
  process.exitCode = 1;
}
