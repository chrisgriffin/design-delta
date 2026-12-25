// Issue #131: a lowercase NAMED export renders as a DOM tag when imported, so
// it is a helper, never a component.
type P = { label: string }

export const button = ({ label }: P) => <button>{label}</button>
