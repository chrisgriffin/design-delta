// Issue #131: a compound component's parts, none of them named Select.
export function SelectRoot({ value }: { value: string }) {
  return <div data-value={value} />
}

export function SelectItem({ label }: { label: string }) {
  return <div>{label}</div>
}
