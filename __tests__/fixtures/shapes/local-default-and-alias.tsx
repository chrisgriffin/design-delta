// Issue #131: one function exported as Root and as the default. Title Select
// reaches it only through `default`, so it is imported as a default.
function Select({ label }: { label: string }) {
  return <select aria-label={label} />
}

export { Select as Root }
export default Select
