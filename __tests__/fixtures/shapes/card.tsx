// Issue #131: a hook, a helper and a second component are all exported
// ABOVE the component the file is named for. File order must not decide.
export function useCard() {
  return {}
}

export const formatTitle = (title: string) => title.trim()

export type CardHeaderProps = { heading: string }

export function CardHeader({ heading }: CardHeaderProps) {
  return <header>{heading}</header>
}

export type CardProps = { elevated?: boolean }

export function Card({ elevated = false }: CardProps) {
  return <article data-elevated={elevated} />
}
