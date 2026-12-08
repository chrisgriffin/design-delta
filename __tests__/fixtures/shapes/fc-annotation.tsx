// Issue #131: the props type named by a `React.FC<P>` annotation, the arrow's
// own parameter left bare.
import * as React from "react"

type TagProps = { label: string }

export const Tag: React.FC<TagProps> = ({ label }) => <em>{label}</em>
