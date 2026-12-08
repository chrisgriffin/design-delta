// Issue #131: wrappers nested, `memo(forwardRef(...))`; the props type sits
// in the inner wrapper's second type argument.
import { forwardRef, memo } from "react"

type ToggleProps = { pressed?: boolean }

export const Toggle = memo(
  forwardRef<HTMLButtonElement, ToggleProps>((props, ref) => {
    const { pressed = false } = props
    return <button ref={ref} aria-pressed={pressed} />
  }),
)
