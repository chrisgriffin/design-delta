// Issue #131: a lowercase function exported through `export { x as default }`.
type P = { label: string }

function button({ label }: P) {
  return <button>{label}</button>
}

export { button as default }
