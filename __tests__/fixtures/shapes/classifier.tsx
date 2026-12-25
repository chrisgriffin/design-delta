// Issue #131: types the classifier must not call a slot.
import type { ReactNode } from "react"

export type GaugeProps = {
  checked?: boolean | "indeterminate"
  width?: `${number}px`
  align?: "start" | `${string}-end`
  icon?: ReactNode
  footer?: ReactNode | string
  meta?: { id: string }
  render?: () => void
}

export function Gauge(props: GaugeProps) {
  return <div />
}
