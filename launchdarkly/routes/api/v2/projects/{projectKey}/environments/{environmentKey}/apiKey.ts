import type { resetEnvironmentSDKKey } from "../../../../../../../types/paths/api/v2/projects/{projectKey}/environments/{environmentKey}/apiKey.types.js";
import { respondJson } from "../../../../_.helpers.js";

export const POST: resetEnvironmentSDKKey = async ($) => {
  return respondJson($, 200, () =>
    $.context.resetEnvironmentKey(
      $.path.projectKey,
      $.path.environmentKey,
      "apiKey",
      $.query.expiry,
    ),
  );
};
