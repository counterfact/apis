import type { getDependentFlagsByEnv } from "../../../../../../../types/paths/api/v2/flags/{projectKey}/{environmentKey}/{featureFlagKey}/dependent-flags.types.js";
import { respondJson } from "../../../../_.helpers.js";

export const GET: getDependentFlagsByEnv = async ($) => {
  return respondJson($, 200, () =>
    $.context.listDependentFlagsByEnvironment($.path),
  );
};
