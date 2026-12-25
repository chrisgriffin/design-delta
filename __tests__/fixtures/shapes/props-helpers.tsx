// Issue #131: a props type built from helper types and method signatures.
import type { ComponentProps, PropsWithChildren } from "react"
import { cva, type VariantProps } from "class-variance-authority"

const buttonVariants = cva("button", {
  variants: {
    size: { sm: "button-sm", md: "button-md" },
    block: { true: "button-block", false: "" },
  },
})

type BaseProps = { label: string; legacy?: boolean; tone?: "info" | "warn" }

export type ActionProps = Omit<BaseProps, "legacy"> &
  PropsWithChildren<{ icon?: string }> &
  VariantProps<typeof buttonVariants> & {
    onChange(value: string): void
    onBlur?(): void
  }

export function Action(props: ActionProps) {
  return <button />
}

// Every arm readable but one: the button's own attributes, from a library.
export type NativeActionProps = Pick<BaseProps, "label"> &
  Partial<Pick<BaseProps, "tone">> &
  ComponentProps<"button">

export function NativeAction(props: NativeActionProps) {
  return <button />
}
