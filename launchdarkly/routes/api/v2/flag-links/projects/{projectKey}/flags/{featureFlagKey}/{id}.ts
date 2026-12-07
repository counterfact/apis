import type { updateFlagLink } from "../../../../../../../../types/paths/api/v2/flag-links/projects/{projectKey}/flags/{featureFlagKey}/{id}.types.js";
import type { deleteFlagLink } from "../../../../../../../../types/paths/api/v2/flag-links/projects/{projectKey}/flags/{featureFlagKey}/{id}.types.js";
import { respondEmpty, respondJson } from "../../../../../_.helpers.js";

export const PATCH: updateFlagLink = async ($) => {
  return respondJson($, 200, () =>
    $.context.patchFlagLink(
      $.path.projectKey,
      $.path.featureFlagKey,
      $.path.id,
      $.body,
    ),
  );
};

export const DELETE: deleteFlagLink = async ($) => {
  return respondEmpty($, () =>
    $.context.deleteFlagLink(
      $.path.projectKey,
      $.path.featureFlagKey,
      $.path.id,
    ),
  );
};
