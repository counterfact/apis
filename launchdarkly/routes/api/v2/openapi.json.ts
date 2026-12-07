import type { getOpenapiSpec } from "../../../types/paths/api/v2/openapi.json.types.js";
import { respondJson } from "./_.helpers.js";

export const GET: getOpenapiSpec = async ($) => {
  return respondJson($, 200, () => $.context.apiOpenApi());
};
