// Issue #131: `forwardRef(Inner)`, the wrapped function named, not inline.
import { forwardRef } from "react"

type FieldProps = { name: string; size?: "sm" | "md" }

function FieldInner(props, ref) {
  return <input ref={ref} />
}

export const Field = forwardRef<HTMLInputElement, FieldProps>(FieldInner)
