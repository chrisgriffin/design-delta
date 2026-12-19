// Issue #131: `export default memo(Chip)`, the wrapper applied at the export.
import { memo } from "react"

type ChipProps = { text: string }

function Chip({ text }: ChipProps) {
  return <span>{text}</span>
}

export default memo(Chip)
