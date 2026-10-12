import type { ComponentProps } from "react"
import * as LucideIcons from "lucide-react"

type LucideIconName = keyof typeof LucideIcons

/**
 * reui's data-grid ships icon names per icon-library (lucide/tabler/phosphor/...)
 * so consumers can swap libraries via components.json. This project only ships
 * lucide-react, so only the `lucide` name is resolved; the other library props
 * are accepted (to keep call sites copy-paste compatible with upstream reui)
 * but otherwise ignored.
 */
interface IconPlaceholderProps extends ComponentProps<"svg"> {
  lucide: LucideIconName
  tabler?: string
  hugeicons?: string
  phosphor?: string
  remixicon?: string
}

export function IconPlaceholder({
  lucide,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  tabler,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  hugeicons,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  phosphor,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  remixicon,
  ...props
}: IconPlaceholderProps) {
  const Icon = LucideIcons[lucide] as React.ComponentType<ComponentProps<"svg">>
  return <Icon {...props} />
}
