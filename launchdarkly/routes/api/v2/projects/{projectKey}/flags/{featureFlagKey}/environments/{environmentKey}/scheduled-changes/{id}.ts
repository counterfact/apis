import type { getFeatureFlagScheduledChange } from "../../../../../../../../../../types/paths/api/v2/projects/{projectKey}/flags/{featureFlagKey}/environments/{environmentKey}/scheduled-changes/{id}.types.js";
import type { patchFlagConfigScheduledChange } from "../../../../../../../../../../types/paths/api/v2/projects/{projectKey}/flags/{featureFlagKey}/environments/{environmentKey}/scheduled-changes/{id}.types.js";
import type { deleteFlagConfigScheduledChanges } from "../../../../../../../../../../types/paths/api/v2/projects/{projectKey}/flags/{featureFlagKey}/environments/{environmentKey}/scheduled-changes/{id}.types.js";
import { respondEmpty, respondJson } from "../../../../../../../_.helpers.js";

export const GET: getFeatureFlagScheduledChange = async ($) => {
  return respondJson($, 200, () =>
    $.context.getScheduledChange($.path, $.path.id),
  );
};

export const PATCH: patchFlagConfigScheduledChange = async ($) => {
  return respondJson($, 200, () =>
    $.context.patchScheduledChange(
      $.path,
      $.path.id,
      $.body,
      $.query.ignoreConflicts,
    ),
  );
};

export const DELETE: deleteFlagConfigScheduledChanges = async ($) => {
  return respondEmpty($, () =>
    $.context.deleteScheduledChange($.path, $.path.id),
  );
};
