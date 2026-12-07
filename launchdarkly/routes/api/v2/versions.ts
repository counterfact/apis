import type { getVersions } from "../../../types/paths/api/v2/versions.types.js";
import { respondJson } from "./_.helpers.js";

export const GET: getVersions = async ($) => {
  return respondJson($, 200, () =>
    $.context.apiVersions($.x.headers["ld-api-version"] as string | undefined),
  );
};
