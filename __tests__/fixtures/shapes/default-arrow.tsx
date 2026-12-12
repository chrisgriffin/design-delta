// Issue #131: an anonymous default-exported arrow.
type BadgeProps = { count: number }

export default ({ count }: BadgeProps) => <span>{count}</span>
