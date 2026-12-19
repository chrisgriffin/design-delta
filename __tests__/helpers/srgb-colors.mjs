/**
 * srgb-colors.mjs — DTCG color values, as a token's `$value` holds them, for
 * the suites that write token trees of their own.
 */

import { deepFreeze } from "./frozen.mjs"

export const RED = deepFreeze({ colorSpace: "srgb", components: [1, 0, 0] })
export const BLUE = deepFreeze({ colorSpace: "srgb", components: [0, 0, 1] })
