// Issue #131: the file a Card contract names exports only CardHeader (Card
// itself is declared some other way). CardHeader is not Card.
export function CardHeader({ heading }: { heading: string }) {
  return <header>{heading}</header>
}
