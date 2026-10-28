import type { Metadata } from "next"
import Link from "next/link"

import PublicPage from "@/components/marketing/public-page"
import PricingPlans from "@/components/marketing/pricing-plans"
import { TRIAL_DAYS } from "@/lib/pricing-plans"
import { REFUND_WINDOW_DAYS, SUPPORT_EMAIL, SUPPORT_MAILTO } from "@/lib/support"

export const metadata: Metadata = {
  title: "Pricing | HustlyTasker",
  description: `HustlyTasker plans and prices in USD — Studio, Agency and Scale, with a ${TRIAL_DAYS}-day free trial.`,
}

const BILLING_FAQ = [
  {
    q: "How does the free trial work?",
    a: `Every plan starts with a ${TRIAL_DAYS}-day free trial. No card is needed to start it, and nothing is charged unless you choose a plan and pay.`,
  },
  {
    q: "Who handles the payment?",
    a: "Our order process is conducted by our online reseller Paddle.com. Paddle is the Merchant of Record for all our orders: it takes the payment, issues the invoice, and handles sales tax and VAT.",
  },
  {
    q: "Do prices include tax?",
    a: "Prices are in US dollars. Depending on where you are, sales tax or VAT may be added at checkout; the checkout shows the full amount before you pay.",
  },
  {
    q: "How does renewal and cancellation work?",
    a: "A subscription renews automatically at the end of each month or year. You can cancel any time from Settings › Plans & Billing: you keep access until the end of the period you already paid for, and you won't be charged again.",
  },
  {
    q: "Can I change plans or add seats?",
    a: "Yes. An upgrade takes effect straight away and you're charged the prorated difference for the rest of the period. Extra seats are billed per seat on the same interval as your plan.",
  },
  {
    q: "Can I get a refund?",
    a: `You can ask for a full refund within ${REFUND_WINDOW_DAYS} days of the first payment of a new subscription. See the Refund Policy for the details.`,
  },
]

export default function PricingPage() {
  return (
    <PublicPage>
      <section className="border-b border-border bg-muted/30">
        <div className="mx-auto max-w-6xl px-4 py-14 text-center sm:px-6 lg:px-8">
          <p className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Pricing</p>
          <h1 className="mt-2 font-heading text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            One plan for your whole team
          </h1>
          <p className="mx-auto mt-3 max-w-2xl text-[15px] leading-relaxed text-muted-foreground">
            Every plan includes task management, video review with your clients, payroll and invoicing. Pick the size that
            fits — start with a {TRIAL_DAYS}-day free trial, no card required.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8">
        <PricingPlans />
        <p className="mt-8 text-center text-sm text-muted-foreground">
          Prices in USD. Need more than 60 seats or a custom agreement?{" "}
          <a href={SUPPORT_MAILTO} className="font-medium text-foreground underline underline-offset-4">
            Email {SUPPORT_EMAIL}
          </a>
          .
        </p>
      </section>

      <section className="border-t border-border">
        <div className="mx-auto max-w-3xl px-4 py-14 sm:px-6 lg:px-8">
          <h2 className="font-heading text-2xl font-bold text-foreground">Billing questions</h2>
          <dl className="mt-6 divide-y divide-border">
            {BILLING_FAQ.map(({ q, a }) => (
              <div key={q} className="py-5">
                <dt className="text-[15px] font-semibold text-foreground">{q}</dt>
                <dd className="mt-2 text-[15px] leading-relaxed text-muted-foreground">{a}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-6 text-sm text-muted-foreground">
            Read the full{" "}
            <Link href="/terms" className="font-medium text-foreground underline underline-offset-4">
              Terms of Service
            </Link>{" "}
            and{" "}
            <Link href="/refund" className="font-medium text-foreground underline underline-offset-4">
              Refund Policy
            </Link>
            .
          </p>
        </div>
      </section>
    </PublicPage>
  )
}
