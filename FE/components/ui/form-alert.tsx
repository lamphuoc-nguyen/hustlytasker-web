import { AlertCircle, CheckCircle2 } from "lucide-react";

import { cn } from "@/lib/utils";

const VARIANTS = {
  error: {
    role: "alert" as const,
    // Light fills alone came out as a pale pink card in the dark theme; the dark: pair tints the dark surface instead.
    container: "border-red-200 bg-red-50 text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300",
    iconWrap: "bg-red-100 text-red-600 dark:bg-red-500/15 dark:text-red-400",
    icon: AlertCircle,
  },
  success: {
    role: "status" as const,
    container:
      "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300",
    iconWrap: "bg-emerald-100 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400",
    icon: CheckCircle2,
  },
};

interface FormAlertProps {
  variant: keyof typeof VARIANTS;
  children: React.ReactNode;
  className?: string;
}

export function FormAlert({ variant, children, className }: FormAlertProps) {
  const { role, container, iconWrap, icon: Icon } = VARIANTS[variant];

  return (
    <div
      role={role}
      className={cn(
        "flex w-full items-start gap-2.5 rounded-xl border px-4 py-3 text-[13px] leading-relaxed shadow-[0_1px_2px_rgba(0,0,0,0.04)] animate-in fade-in slide-in-from-top-1 duration-300",
        container,
        className,
      )}
    >
      <span
        aria-hidden
        className={cn(
          "mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full",
          iconWrap,
        )}
      >
        <Icon className="h-3.5 w-3.5" strokeWidth={2.5} />
      </span>
      <p className="pt-px font-medium">{children}</p>
    </div>
  );
}
