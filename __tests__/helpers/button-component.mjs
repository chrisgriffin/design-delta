/**
 * button-component.mjs — a one-prop `button` with its contract, the smallest
 * contracted component a synthetic project can carry, for the suites that
 * track a component's state over time (`snapshot`, `movers`).
 */

import { SYNTHETIC_PATHS } from "./synthetic-project.mjs"

export function contractedButton() {
  const dir = `${SYNTHETIC_PATHS.componentsDir}/button`
  return {
    name: "button",
    dir: "button",
    tsx: "export type ButtonProps = { label: string }\nexport function Button({ label }: ButtonProps) { return null }\n",
    contract: {
      id: "button",
      title: "Button",
      sources: { code: { path: `${dir}/button.tsx` } },
      props: { label: { type: "string", required: true } },
    },
  }
}
