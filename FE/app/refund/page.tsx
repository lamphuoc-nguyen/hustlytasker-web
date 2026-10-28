import type { Metadata } from "next"
import Link from "next/link"

import PublicPage from "@/components/marketing/public-page"
import { OPERATOR_STATEMENT, REFUND_WINDOW_DAYS, SUPPORT_EMAIL, SUPPORT_MAILTO, SUPPORT_PHONE } from "@/lib/support"

export const metadata: Metadata = {
  title: "Refund Policy | HustlyTasker",
  description: `HustlyTasker's refund policy: a full refund within ${REFUND_WINDOW_DAYS} days of your first payment.`,
}

const LAST_UPDATED = "28/10/2026"

const SECTIONS: { title: string; body: React.ReactNode }[] = [
  {
    title: `${REFUND_WINDOW_DAYS}-day refund on your first payment`,
    body: (
      <p>
        If HustlyTasker isn&apos;t right for you, ask for a refund within {REFUND_WINDOW_DAYS} days of the first payment of a
        new subscription and you&apos;ll get the full amount of that payment back. No reason is needed. The subscription is
        canceled when the refund is made.
      </p>
    ),
  },
  {
    title: "Renewals",
    body: (
      <>
        <p>
          Renewal payments (the second month or year onwards) aren&apos;t refunded, in whole or in part. Cancel before the
          renewal date and you won&apos;t be charged again: you keep access until the end of the period you already paid for.
        </p>
        <p className="mt-3">
          If you were charged for a renewal you didn&apos;t expect, contact us within {REFUND_WINDOW_DAYS} days of the charge
          and we&apos;ll look at it case by case.
        </p>
      </>
    ),
  },
  {
    title: "Plan changes and seats",
    body: (
      <p>
        An upgrade or extra seats are charged at once for the rest of the current period (prorated). A downgrade takes
        effect at the next renewal, and the difference is credited to your next bill rather than refunded.
      </p>
    ),
  },
  {
    title: "When we're at fault",
    body: (
      <p>
        If you were charged twice, charged after canceling, or couldn&apos;t use the Service because of a fault on our side,
        we refund the affected amount whenever you tell us.
      </p>
    ),
  },
  {
    title: "Free trials and codes",
    body: (
      <p>
        Free trials cost nothing and need no card, so there is nothing to refund. Trial and gift codes have no cash value.
      </p>
    ),
  },
  {
    title: "How to ask for a refund",
    body: (
      <>
        <p>
          Email{" "}
          <a href={SUPPORT_MAILTO} className="font-medium text-foreground underline underline-offset-4">
            {SUPPORT_EMAIL}
          </a>
          {SUPPORT_PHONE ? ` or call ${SUPPORT_PHONE}` : ""} from the address on your account, with the date of the payment.
          You can also contact Paddle directly through the link on your receipt or at{" "}
          <a href="https://paddle.net" className="font-medium text-foreground underline underline-offset-4" target="_blank" rel="noopener noreferrer">
            paddle.net
          </a>
          .
        </p>
        <p className="mt-3">
          Our order process is conducted by our online reseller Paddle.com, the Merchant of Record for all our orders.
          Refunds are issued by Paddle to the original payment method, usually within 5–10 business days depending on your
          bank.
        </p>
      </>
    ),
  },
  {
    title: "Your statutory rights",
    body: (
      <p>
        This policy doesn&apos;t affect any rights you have under the consumer law of your country, including any right to
        withdraw from a purchase.
      </p>
    ),
  },
]

export default function RefundPolicyPage() {
  return (
    <PublicPage>
      <div className="border-b border-border bg-muted/30">
        <div className="mx-auto max-w-5xl px-4 py-14 sm:px-6 lg:px-8">
          <p className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">HustlyTasker · Legal</p>
          <h1 className="mt-2 font-heading text-3xl font-bold tracking-tight text-foreground sm:text-4xl">Refund Policy</h1>
          <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-muted-foreground">
            How refunds work for HustlyTasker subscriptions. {OPERATOR_STATEMENT}.
          </p>
          <p className="mt-5 inline-flex rounded-full border border-border bg-background px-3 py-1.5 text-xs font-medium text-muted-foreground">
            Last updated: {LAST_UPDATED}
          </p>
        </div>
      </div>

      <div className="mx-auto max-w-3xl space-y-12 px-4 py-12 text-[15px] leading-relaxed text-muted-foreground sm:px-6 lg:px-8">
        {SECTIONS.map(({ title, body }, i) => (
          <section key={title}>
            <h2 className="mb-3 flex items-center gap-3 font-heading text-xl font-bold text-foreground">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-sm font-bold text-primary-foreground">
                {i + 1}
              </span>
              {title}
            </h2>
            {body}
          </section>
        ))}
        <p className="border-t border-border pt-8 text-sm">
          See also the{" "}
          <Link href="/terms" className="font-medium text-foreground underline underline-offset-4">
            Terms of Service
          </Link>{" "}
          and{" "}
          <Link href="/pricing" className="font-medium text-foreground underline underline-offset-4">
            Pricing
          </Link>
          .
        </p>
      </div>
    </PublicPage>
  )
}
