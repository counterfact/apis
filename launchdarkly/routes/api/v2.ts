import type { getRoot } from "../../types/paths/api/v2.types.js";
import { respondJson } from "./v2/_.helpers.js";

export const GET: getRoot = async ($) => {
  return respondJson($, 200, () => $.context.apiRoot());
};
