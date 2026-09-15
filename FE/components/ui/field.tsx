import { cn } from "@/lib/utils"

function FieldGroup({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="field-group" className={cn("flex flex-col gap-4", className)} {...props} />
}

/**
 * `orientation="horizontal"` (default stays "vertical", the original
 * label-above-input layout every existing caller already relies on) lays a
 * field's content and its control (e.g. a Switch) side by side — for a
 * toggle row: icon + title + description on one side, the control on the
 * other, per FieldContent below.
 */
function Field({
  className,
  orientation = "vertical",
  ...props
}: React.ComponentProps<"div"> & { orientation?: "vertical" | "horizontal" }) {
  return (
    <div
      data-slot="field"
      data-orientation={orientation}
      className={cn(
        "flex flex-col gap-1.5",
        orientation === "horizontal" && "flex-row items-center justify-between gap-4",
        className
      )}
      {...props}
    />
  )
}

/** Groups a horizontal Field's title/description away from its control (Switch, etc.) so the two sides can justify-between. */
function FieldContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div data-slot="field-content" className={cn("flex min-w-0 flex-1 flex-col gap-1", className)} {...props} />
  )
}

function FieldLabel({ className, ...props }: React.ComponentProps<"label">) {
  return (
    <label
      data-slot="field-label"
      className={cn("text-[13px] font-medium text-foreground", className)}
      {...props}
    />
  )
}

/** A field's heading when it's more than a plain label — e.g. wrapping an icon + title + description block. */
function FieldTitle({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="field-title" className={cn("text-sm font-medium text-foreground", className)} {...props} />
}

function FieldDescription({ className, ...props }: React.ComponentProps<"p">) {
  return (
    <p data-slot="field-description" className={cn("text-xs text-muted-foreground", className)} {...props} />
  )
}

function FieldError({ className, ...props }: React.ComponentProps<"p">) {
  return <p data-slot="field-error" className={cn("text-xs text-destructive", className)} {...props} />
}

export { FieldGroup, Field, FieldContent, FieldLabel, FieldTitle, FieldDescription, FieldError }
