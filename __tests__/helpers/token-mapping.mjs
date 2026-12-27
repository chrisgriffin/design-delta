/**
 * token-mapping.mjs — a `tokenMapping` that pairs the design's `blue-vivid/50`
 * with the code's `vividBlue.50`, and leaves an icons collection out.
 *
 * @param {string} prefix what every code token's id starts with
 */
export const vividMapping = prefix => ({
  collections: {
    global: { collection: "base", prefix },
    icons: { collection: "icons", prefix: null },
  },
  aliasFoldingRules: {
    groups: {
      color: [
        {
          when: { index: 0, endsWith: "-vivid" },
          template: "vivid{0^~}.{1+}",
        },
      ],
    },
  },
})
