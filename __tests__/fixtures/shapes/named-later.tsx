// Issue #131: declared as a plain function, exported by a later
// `export { Button }` statement.
export type ButtonProps = { label: string; disabled?: boolean }

function Button({ label }: ButtonProps) {
  return <button>{label}</button>
}

export { Button }
