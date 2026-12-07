import type { getTags } from "../../../types/paths/api/v2/tags.types.js";
import { respondJson } from "./_.helpers.js";

export const GET: getTags = async ($) => {
  return respondJson($, 200, () => $.context.listTags($.query));
};
