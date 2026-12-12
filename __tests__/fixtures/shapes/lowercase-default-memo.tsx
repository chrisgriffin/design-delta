// Issue #131: a lowercase function wrapped at the default export.
import { memo } from "react"

type P = { label: string }

function button({ label }: P) {
  return <button>{label}</button>
}

export default memo(button)
