import type { getDependentFlags } from "../../../../../../types/paths/api/v2/flags/{projectKey}/{featureFlagKey}/dependent-flags.types.js";
import { respondJson } from "../../../_.helpers.js";

export const GET: getDependentFlags = async ($) => {
  return respondJson($, 200, () =>
    $.context.listDependentFlags($.path.projectKey, $.path.featureFlagKey),
  );
};
