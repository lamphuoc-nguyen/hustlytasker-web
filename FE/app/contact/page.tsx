import type { Metadata } from "next"
import Link from "next/link"

import PublicPage from "@/components/marketing/public-page"
import ContactCards from "@/components/marketing/contact-cards"
import { OPERATOR_STATEMENT } from "@/lib/support"

export const metadata: Metadata = {
  title: "Contact | HustlyTasker",
  description: "How to reach HustlyTasker for support, billing and privacy questions.",
}

/**
 * The contact page the navbar's "Contact Us" opens. It used to be a bare mailto: link, which does nothing on a
 * machine without a mail app — the page shows the addresses so they can be copied either way.
 */
export default function ContactPage() {
  return (
    <PublicPage>
      <section className="border-b border-border bg-muted/30">
        <div className="mx-auto max-w-5xl px-4 py-14 sm:px-6 lg:px-8">
          <p className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Contact</p>
          <h1 className="mt-2 font-heading text-3xl font-bold tracking-tight text-foreground sm:text-4xl">Get in touch</h1>
          <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-muted-foreground">
            Questions about your account, a plan or a payment — we usually reply within one business day.{" "}
            {OPERATOR_STATEMENT}.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
        <ContactCards />
        <p className="mt-10 text-sm leading-relaxed text-muted-foreground">
          Payments are processed by Paddle.com, our online reseller and Merchant of Record. For a receipt, a refund or a
          card question you can also contact Paddle through the link on your receipt or at{" "}
          <a href="https://paddle.net" target="_blank" rel="noopener noreferrer" className="font-medium text-foreground underline underline-offset-4">
            paddle.net
          </a>
          . See the{" "}
          <Link href="/refund" className="font-medium text-foreground underline underline-offset-4">
            Refund Policy
          </Link>
          .
        </p>
      </section>
    </PublicPage>
  )
}
