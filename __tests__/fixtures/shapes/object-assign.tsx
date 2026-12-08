// Issue #131: a compound component, `Object.assign(Root, {...})`.
type MenuProps = { open?: boolean }

const MenuRoot = ({ open = false }: MenuProps) => <ul data-open={open} />
const MenuItem = () => <li />

export const Menu = Object.assign(MenuRoot, { Item: MenuItem })
