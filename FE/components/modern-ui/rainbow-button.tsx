import * as React from "react"

import { cn } from "@/lib/utils"

export interface RainbowButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  size?: "default" | "lg"
}

/**
 * A CTA button with an animated rainbow glow — sits outside the shared
 * `Button` primitive (components/ui/button.tsx) on purpose: that one is
 * built around a fixed set of semantic variants/sizes shared across the
 * whole app, while this is a one-off attention-grabbing treatment meant for
 * a single highlighted call to action (e.g. a pricing page's recommended
 * plan), not something every button should be able to opt into.
 *
 * Needs `--color-1`..`--color-5` and the `animate-rainbow` utility, both
 * defined in app/globals.css.
 */
export function RainbowButton({
  children,
  className,
  size = "default",
  ...props
}: RainbowButtonProps) {
  return (
    <button
      className={cn(
        "group relative inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border-0 bg-[length:200%] font-semibold whitespace-nowrap text-primary-foreground transition-colors [background-clip:padding-box,border-box,border-box] [background-origin:border-box] [border:calc(0.08*1rem)_solid_transparent] focus-visible:ring-2 focus-visible:ring-[hsl(var(--color-5))] focus-visible:ring-offset-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50",
        size === "lg" ? "h-14 px-8 text-base" : "h-11 px-6 text-sm",

        // The glow: a blurred, animated rainbow gradient sitting behind the
        // button, peeking out from beneath it.
        "before:absolute before:bottom-[-20%] before:left-1/2 before:z-0 before:h-1/5 before:w-3/5 before:-translate-x-1/2 before:animate-rainbow before:bg-[linear-gradient(90deg,hsl(var(--color-1)),hsl(var(--color-5)),hsl(var(--color-3)),hsl(var(--color-4)),hsl(var(--color-2)))] before:bg-[length:200%] before:[filter:blur(calc(0.8*1rem))]",

        // The button's own face: a solid fill layered over an animated
        // rainbow-gradient border (three stacked backgrounds — fill, fade,
        // border — is what lets the border show through as a ring around
        // the solid center).
        "bg-[linear-gradient(#121213,#121213),linear-gradient(#121213_50%,rgba(18,18,19,0.6)_80%,rgba(18,18,19,0)),linear-gradient(90deg,hsl(var(--color-1)),hsl(var(--color-5)),hsl(var(--color-3)),hsl(var(--color-4)),hsl(var(--color-2)))]",
        // `text-primary-foreground` already flips light/dark correctly for
        // this — it's near-white in the light theme (against the dark face
        // above) and near-black in the dark theme (against the white face
        // below), matching this app's own token values in globals.css.
        "dark:bg-[linear-gradient(#fff,#fff),linear-gradient(#fff_50%,rgba(255,255,255,0.6)_80%,rgba(0,0,0,0)),linear-gradient(90deg,hsl(var(--color-1)),hsl(var(--color-5)),hsl(var(--color-3)),hsl(var(--color-4)),hsl(var(--color-2)))]",

        className
      )}
      {...props}
    >
      {children}
    </button>
  )
}
