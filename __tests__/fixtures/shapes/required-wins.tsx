// Issue #131: a member one intersected arm requires is required, whichever
// arm comes first.
type Base = { label: string; tone?: "info" | "warn" }

export function PartialFirst(props: Partial<Base> & Base) {
  return <span>{props.label}</span>
}

export function BaseFirst(props: Base & Partial<Base>) {
  return <span>{props.label}</span>
}

export function Picked(
  props: Partial<Pick<Base, "label">> & Pick<Base, "label">,
) {
  return <span>{props.label}</span>
}

interface Loosened extends Partial<Base> {
  label: string
}

export function Extended(props: Loosened) {
  return <span>{props.label}</span>
}
