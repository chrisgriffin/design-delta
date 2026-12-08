// Issue #131: a declaration named Select, exported only as Root. Select is a
// local name, not an export, so title Select finds nothing here.
const Select = ({ label }: { label: string }) => <select aria-label={label} />
const Item = ({ value }: { value: string }) => <option value={value} />

export { Select as Root, Item }
