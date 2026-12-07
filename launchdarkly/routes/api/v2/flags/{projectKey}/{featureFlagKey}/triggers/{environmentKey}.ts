import type { getTriggerWorkflows } from "../../../../../../../types/paths/api/v2/flags/{projectKey}/{featureFlagKey}/triggers/{environmentKey}.types.js";
import type { createTriggerWorkflow } from "../../../../../../../types/paths/api/v2/flags/{projectKey}/{featureFlagKey}/triggers/{environmentKey}.types.js";
import { collection, respondJson } from "../../../../_.helpers.js";
import { flagTriggersPath } from "../../../../../../_.context.js";

export const GET: getTriggerWorkflows = async ($) => {
  return respondJson($, 200, () =>
    collection($.context.listFlagTriggers($.path), flagTriggersPath($.path)),
  );
};

export const POST: createTriggerWorkflow = async ($) => {
  return respondJson($, 201, () => $.context.createFlagTrigger($.path, $.body));
};
