/**
 * card-project.mjs — a temporary project of one card, read on a page: what the
 * suites about a single rendered page share.
 */

import { makeTempRoot } from "./temp-dir.mjs"

/** The card's contract, with `base` as the styles it declares. */
export const cardContract = base => ({
  schemaVersion: 1,
  id: "card",
  title: "Card",
  sources: { code: { path: "components/card.tsx" } },
  anatomy: { root: { type: "container", element: "div" } },
  props: {},
  styles: { root: { base } },
})

/** The config's `rendered` block for the page at `url`, with `rest` added. */
export const cardOnPage = (baseUrl, url, rest) => ({
  baseUrl,
  components: { card: { url, elements: { root: ".card" } } },
  ...rest,
})

/** @returns {string} the project's root */
export const makeCardProject = (rendered, base) =>
  makeTempRoot("dd-card-", {
    "design-delta.json": {
      paths: { componentsDir: "components", contractsDir: "components" },
      rendered,
    },
    "components/card.tsx":
      "export function Card() { return <div className='card' /> }\n",
    "components/card.contract.json": cardContract(base),
  })
