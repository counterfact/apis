import type { getIps } from "../../../types/paths/api/v2/public-ip-list.types.js";
import { respondJson } from "./_.helpers.js";

export const GET: getIps = async ($) => {
  return respondJson($, 200, () => $.context.apiIpList());
};
