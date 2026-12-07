import type { getFlagLinks } from "../../../../../../../types/paths/api/v2/flag-links/projects/{projectKey}/flags/{featureFlagKey}.types.js";
import type { createFlagLink } from "../../../../../../../types/paths/api/v2/flag-links/projects/{projectKey}/flags/{featureFlagKey}.types.js";
import { collection, respondJson } from "../../../../_.helpers.js";

export const GET: getFlagLinks = async ($) => {
  return respondJson($, 200, () =>
    collection(
      $.context.listFlagLinks($.path.projectKey, $.path.featureFlagKey),
      `/api/v2/flag-links/projects/${encodeURIComponent($.path.projectKey)}/flags/${encodeURIComponent($.path.featureFlagKey)}`,
    ),
  );
};

export const POST: createFlagLink = async ($) => {
  return respondJson($, 201, () =>
    $.context.createFlagLink($.path.projectKey, $.path.featureFlagKey, $.body),
  );
};
