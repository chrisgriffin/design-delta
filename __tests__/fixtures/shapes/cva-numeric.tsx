// Round-4 finding on #156: a cva variant keyed by numbers. VariantProps gives
// the component the number literals `1 | 2` for `cols`, the same values a
// hand-written `cols?: 1 | 2` does; a quoted key (`"1"`) is a string there.
import { cva, type VariantProps } from "class-variance-authority"

const grid = cva("grid", {
  variants: {
    cols: { 1: "grid-1", 2: "grid-2" },
    gap: { "1": "gap-1", "2": "gap-2" },
  },
})

export type GridProps = VariantProps<typeof grid>

export function Grid(props: GridProps) {
  return <div />
}

export type TypedGridProps = { cols?: 1 | 2; gap?: "1" | "2" }

export function TypedGrid(props: TypedGridProps) {
  return <div />
}
