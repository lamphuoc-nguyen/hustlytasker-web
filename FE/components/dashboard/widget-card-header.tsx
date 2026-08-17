interface WidgetCardHeaderProps {
  title: string
  action?: React.ReactNode
}

export default function WidgetCardHeader({ title, action }: WidgetCardHeaderProps) {
  return (
    <div className="flex items-center justify-between">
      <h3 className="text-base font-semibold text-foreground">{title}</h3>
      {action}
    </div>
  )
}
