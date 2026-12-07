import type { resetEnvironmentMobileKey } from "../../../../../../../types/paths/api/v2/projects/{projectKey}/environments/{environmentKey}/mobileKey.types.js";
import { respondJson } from "../../../../_.helpers.js";

export const POST: resetEnvironmentMobileKey = async ($) => {
  return respondJson($, 200, () =>
    $.context.resetEnvironmentKey(
      $.path.projectKey,
      $.path.environmentKey,
      "mobileKey",
    ),
  );
};
