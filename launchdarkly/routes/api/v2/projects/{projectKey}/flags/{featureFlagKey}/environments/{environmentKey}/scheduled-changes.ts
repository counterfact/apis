import type { getFlagConfigScheduledChanges } from "../../../../../../../../../types/paths/api/v2/projects/{projectKey}/flags/{featureFlagKey}/environments/{environmentKey}/scheduled-changes.types.js";
import type { postFlagConfigScheduledChanges } from "../../../../../../../../../types/paths/api/v2/projects/{projectKey}/flags/{featureFlagKey}/environments/{environmentKey}/scheduled-changes.types.js";
import { collection, respondJson } from "../../../../../../_.helpers.js";
import { scheduledChangesPath } from "../../../../../../../../_.context.js";

export const GET: getFlagConfigScheduledChanges = async ($) => {
  return respondJson($, 200, () =>
    collection(
      $.context.listScheduledChanges($.path),
      scheduledChangesPath($.path),
    ),
  );
};

export const POST: postFlagConfigScheduledChanges = async ($) => {
  return respondJson($, 201, () =>
    $.context.createScheduledChange($.path, $.body, $.query.ignoreConflicts),
  );
};
