// Issue #131: a lowercase function declaration exported as the default.
type P = { label: string }

export default function button({ label }: P) {
  return <button>{label}</button>
}
