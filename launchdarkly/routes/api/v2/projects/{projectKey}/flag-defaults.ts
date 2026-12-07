import type { getFlagDefaultsByProject } from "../../../../../types/paths/api/v2/projects/{projectKey}/flag-defaults.types.js";
import type { patchFlagDefaultsByProject } from "../../../../../types/paths/api/v2/projects/{projectKey}/flag-defaults.types.js";
import type { putFlagDefaultsByProject } from "../../../../../types/paths/api/v2/projects/{projectKey}/flag-defaults.types.js";
import { contentType, respondJson } from "../../_.helpers.js";

export const GET: getFlagDefaultsByProject = async ($) => {
  return respondJson($, 200, () =>
    $.context.getFlagDefaults($.path.projectKey),
  );
};

export const PATCH: patchFlagDefaultsByProject = async ($) => {
  return respondJson($, 200, () => {
    const format = contentType($.x.headers)?.toLowerCase();
    const body = format?.includes("merge-patch+json")
      ? ($.body as unknown as Record<string, unknown>)
      : $.body;
    return $.context.patchFlagDefaults($.path.projectKey, body);
  });
};

export const PUT: putFlagDefaultsByProject = async ($) => {
  return respondJson($, 200, () =>
    $.context.putFlagDefaults($.path.projectKey, $.body),
  );
};
