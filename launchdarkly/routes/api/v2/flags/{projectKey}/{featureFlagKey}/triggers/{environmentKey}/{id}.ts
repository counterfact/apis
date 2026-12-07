import type { getTriggerWorkflowById } from "../../../../../../../../types/paths/api/v2/flags/{projectKey}/{featureFlagKey}/triggers/{environmentKey}/{id}.types.js";
import type { patchTriggerWorkflow } from "../../../../../../../../types/paths/api/v2/flags/{projectKey}/{featureFlagKey}/triggers/{environmentKey}/{id}.types.js";
import type { deleteTriggerWorkflow } from "../../../../../../../../types/paths/api/v2/flags/{projectKey}/{featureFlagKey}/triggers/{environmentKey}/{id}.types.js";
import { respondEmpty, respondJson } from "../../../../../_.helpers.js";

export const GET: getTriggerWorkflowById = async ($) => {
  return respondJson($, 200, () => $.context.getFlagTrigger($.path, $.path.id));
};

export const PATCH: patchTriggerWorkflow = async ($) => {
  return respondJson($, 200, () =>
    $.context.patchFlagTrigger($.path, $.path.id, $.body),
  );
};

export const DELETE: deleteTriggerWorkflow = async ($) => {
  return respondEmpty($, () => $.context.deleteFlagTrigger($.path, $.path.id));
};
