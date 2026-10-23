import { mergeProps } from "@base-ui/react/merge-props"
import { useRender } from "@base-ui/react/use-render"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const badgeVariants = cva(
  [
    "relative inline-flex shrink-0 items-center justify-center w-fit border border-transparent font-medium whitespace-nowrap outline-none transition-shadow",
    "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*=size-])]:size-3",
  ],
  {
    variants: {
      // This project's theme doesn't define --info/--success/--warning/--focus/
      // --invert tokens (only --primary/--secondary/--destructive), and its
      // --destructive-foreground is opaque (white in light, dark ink in dark) reserved for text on a solid
      // destructive background (see button.tsx) — reusing it here for outline/
      // light text would render invisible. So semantic colors below use this
      // app's existing Tailwind-palette convention (see lib/constants/task.ts,
      // members-view.tsx's rolePillStyles) instead of new theme tokens, and
      // outline/light destructive read `text-destructive` (already the
      // readable-tint token, per button.tsx's own destructive variant).
      //
      // E7 (AA, >= 4.5:1 in light and dark, pinned by
      // lib/constants/task.contrast.test.ts): the solid info/success/warning
      // fills carry ink (`text-primary-foreground`, #171816 in both themes —
      // white on a -500 fill read 2.1–2.7:1). Light semantic text is -700, and
      // -800 for amber and emerald (and for amber on paper: -700 is 4.45:1).
      // Dark destructive-light keeps the light 10 % tint: at 15 % its text fell
      // to 4.4:1 over a menu.
      variant: {
        default: "bg-primary text-primary-foreground",
        outline: "border-border bg-transparent dark:bg-input/32",
        secondary: "bg-secondary text-secondary-foreground",
        info: "bg-sky-500 text-primary-foreground",
        success: "bg-emerald-500 text-primary-foreground",
        warning: "bg-amber-500 text-primary-foreground",
        destructive: "bg-destructive text-destructive-foreground",
        "primary-light":
          "border-primary/10 bg-primary/10 text-primary-ink dark:border-primary/25 dark:bg-primary/15",
        "warning-light":
          "border-amber-500/15 bg-amber-500/10 text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/15 dark:text-amber-400",
        "success-light":
          "border-emerald-500/15 bg-emerald-500/10 text-emerald-800 dark:border-emerald-500/25 dark:bg-emerald-500/15 dark:text-emerald-400",
        "info-light":
          "border-sky-500/15 bg-sky-500/10 text-sky-700 dark:border-sky-500/25 dark:bg-sky-500/15 dark:text-sky-400",
        "destructive-light":
          "border-destructive/15 bg-destructive/10 text-destructive dark:border-destructive/25 dark:text-destructive",
        "primary-outline":
          "bg-background border-border text-primary-ink dark:bg-input/30",
        "warning-outline":
          "bg-background border-border text-amber-800 dark:bg-input/30 dark:text-amber-400",
        "success-outline":
          "bg-background border-border text-emerald-800 dark:bg-input/30 dark:text-emerald-400",
        "info-outline":
          "bg-background border-border text-sky-700 dark:bg-input/30 dark:text-sky-400",
        "destructive-outline":
          "bg-background border-border text-destructive dark:bg-input/30",
      },
      // 12 px floor (WP3.D): `sm` reads at 12 px like `default`, only tighter; `xs` is 11 px, for counters only.
      size: {
        xs: "px-1 py-0.25 text-[11px] leading-none h-4 min-w-4 gap-1",
        sm: "px-1 py-0.25 text-xs leading-none h-4.5 min-w-4.5 gap-1",
        default: "px-1.25 py-0.5 text-xs h-5 min-w-5 gap-1",
        lg: "px-1.5 py-0.5 text-xs h-5.5 min-w-5.5 gap-1",
        xl: "px-2 py-0.75 text-sm h-6 min-w-6 gap-1.5",
      },
      /** `default`: active style radius. `full`: pill radius. */
      radius: {
        default:
          "rounded-sm",
        full: "rounded-full",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
      radius: "default",
    },
  }
)

interface BadgeProps extends useRender.ComponentProps<"span"> {
  variant?: VariantProps<typeof badgeVariants>["variant"]
  size?: VariantProps<typeof badgeVariants>["size"]
  radius?: VariantProps<typeof badgeVariants>["radius"]
}

function Badge({
  className,
  variant,
  size,
  radius,
  render,
  ...props
}: BadgeProps) {
  const defaultProps = {
    "data-slot": "badge",
    className: cn(badgeVariants({ variant, size, radius, className })),
  }

  return useRender({
    defaultTagName: "span",
    render,
    props: mergeProps<"span">(defaultProps, props),
  })
}

export { Badge, badgeVariants, type BadgeProps }