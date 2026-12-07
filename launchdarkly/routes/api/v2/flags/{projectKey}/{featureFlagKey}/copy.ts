import type { copyFeatureFlag } from "../../../../../../types/paths/api/v2/flags/{projectKey}/{featureFlagKey}/copy.types.js";
import { respondJson } from "../../../_.helpers.js";

export const POST: copyFeatureFlag = async ($) => {
  return respondJson($, 201, () =>
    $.context.copyFlagConfiguration(
      $.path.projectKey,
      $.path.featureFlagKey,
      $.body,
    ),
  );
};
