// Round-4 finding on #156: one function exported under several wrappers, each
// with its own props type. Every export reads its own.
import { forwardRef } from "react"

type AProps = { alpha?: string }
type BProps = { beta?: boolean }
type CProps = { gamma: string }

function Inner(props, ref) {
  return <div ref={ref} />
}

export const A = forwardRef<HTMLDivElement, AProps>(Inner)
export const B = forwardRef<HTMLDivElement, BProps>(Inner)
export default forwardRef<HTMLDivElement, CProps>(Inner)
