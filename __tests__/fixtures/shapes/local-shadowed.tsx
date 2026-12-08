// Issue #131: the local Button is exported as Root, and ButtonImpl is what
// the module exports as Button, so `import { Button }` gets ButtonImpl.
const Button = ({ label }: { label: string }) => <button>{label}</button>
const ButtonImpl = ({ other }: { other: number }) => <a data-n={other} />

export { Button as Root }
export { ButtonImpl as Button }
