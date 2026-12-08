// Issue #131: exported under another name, `export { X as Y }`.
export type LinkProps = { href: string }

function LinkImpl({ href }: LinkProps) {
  return <a href={href} />
}

export { LinkImpl as Link }
