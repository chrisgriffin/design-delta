// Issue #131: a lowercase arrow, default-exported by identifier. The importer
// names a default export, so its local name's case says nothing.
type P = { label: string }

const button = ({ label }: P) => <button>{label}</button>

export default button
