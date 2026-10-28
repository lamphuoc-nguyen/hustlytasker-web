"use client";

import { useEffect, useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  FileText,
  UserCog,
  CreditCard,
  Ban,
  Copyright,
  LogOut,
  ShieldAlert,
  RefreshCcw,
  Scale,
  Mail,
  CircleCheckBig,
  Clock,
  ChevronRight,
  ArrowUp,
  Printer,
  X,
  Wallet,
  Database,
  Activity,
  TrendingUp,
  Copy,
  Check,
} from "lucide-react";
import Link from "next/link";
import Navbar from "@/components/layout/navbar";
import Footer from "@/components/layout/footer";
import { Button } from "@/components/ui/button";
import { OPERATOR_STATEMENT, REFUND_WINDOW_DAYS, SUPPORT_EMAIL, SUPPORT_PHONE } from "@/lib/support";

/* ─────────────────────────────────────────────
   Content config
───────────────────────────────────────────── */
const LAST_UPDATED = "28/10/2026";

interface SectionDef {
  id: string;
  num: number;
  title: string;
  icon: LucideIcon;
}

const SECTIONS: SectionDef[] = [
  { id: "acceptance-of-terms", num: 1, title: "Acceptance of terms", icon: FileText },
  { id: "user-accounts", num: 2, title: "User accounts", icon: UserCog },
  { id: "plans-and-payment", num: 3, title: "Plans and payment", icon: CreditCard },
  { id: "acceptable-use", num: 4, title: "Acceptable use", icon: Ban },
  { id: "intellectual-property", num: 5, title: "Intellectual property", icon: Copyright },
  { id: "termination", num: 6, title: "Termination", icon: LogOut },
  { id: "limitation-of-liability", num: 7, title: "Limitation of liability", icon: ShieldAlert },
  { id: "changes-to-terms", num: 8, title: "Changes to these terms", icon: RefreshCcw },
  { id: "governing-law", num: 9, title: "Governing law", icon: Scale },
  { id: "contact", num: 10, title: "Contact", icon: Mail },
];

const ACCOUNT_MUST_DOS = [
  "Provide accurate and up-to-date information",
  "Not share your account with others",
  "Notify us immediately if you detect unauthorized access",
  "Comply with the laws that apply to you when using the Service",
];

const PLAN_SPECS = [
  {
    icon: Wallet,
    label: "Pricing",
    desc: "Listed in US dollars on the Pricing page and on the \"Plans & Billing\" page in the app. Sales tax or VAT may be added at checkout depending on your location; the checkout shows the full amount before you pay.",
  },
  {
    icon: CreditCard,
    label: "Payment",
    desc: "Our order process is conducted by our online reseller Paddle.com. Paddle.com is the Merchant of Record for all our orders: it processes the payment by card or the other methods offered at checkout, issues the invoice, and provides customer service for billing and returns. Your purchase is also subject to Paddle's buyer terms.",
  },
  {
    icon: RefreshCcw,
    label: "Renewal & cancellation",
    desc: "Subscriptions renew automatically at the end of each monthly or yearly period, charged to the same payment method. Cancel at any time from Settings › Plans & Billing: access continues until the end of the period already paid for, and no further charge is made. A canceled plan can be resumed before that date.",
  },
  {
    icon: Database,
    label: "Storage limit",
    desc: "Calculated from the size of files currently visible in your account (files in trash don't count).",
  },
  {
    icon: Activity,
    label: "Fair use",
    desc: "Each plan includes a monthly video-processing minute allowance (listed on the pricing page). If usage stays over the limit for an extended period, we'll reach out before applying any restriction.",
  },
  {
    icon: TrendingUp,
    label: "Plan changes",
    desc: "An upgrade or extra seats take effect immediately and are charged prorated for the rest of the current period. A downgrade takes effect at the next renewal.",
  },
];

const EXPIRY_STEPS = [
  { label: "Plan is active", desc: "Full functionality, no restrictions." },
  { label: "Ended — first 30 days", desc: "Read-only mode: you can still view and download all your data." },
  { label: "After 30 days", desc: "The account is locked; data is retained and restored as soon as the plan is reactivated." },
];

const NOT_ALLOWED = [
  "Use the Service for unlawful purposes",
  "Attempt to sabotage, hack, or disrupt the system",
  "Copy, resell, or redistribute the Service",
  "Upload content that infringes copyright or is harmful",
  "Create multiple accounts to abuse the Service",
];

/* ─────────────────────────────────────────────
   Small building blocks
───────────────────────────────────────────── */
function SectionHeading({ section }: { section: SectionDef }) {
  const Icon = section.icon;
  return (
    <div className="mb-4 flex items-center gap-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground text-sm font-bold font-heading">
        {section.num}
      </span>
      <h2 className="flex items-center gap-2 text-xl font-bold text-foreground font-heading">
        <Icon className="size-5 text-muted-foreground" aria-hidden />
        {section.title}
      </h2>
    </div>
  );
}

/* ─────────────────────────────────────────────
   Main component
───────────────────────────────────────────── */
export default function TermsPageClient() {
  const [showBackToTop, setShowBackToTop] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const onScroll = () => setShowBackToTop(window.scrollY > 480);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  function handleCopyEmail() {
    navigator.clipboard.writeText(SUPPORT_EMAIL).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  }

  return (
    <div className="flex min-h-full flex-col">
      <style>{`
        @media print {
          .ht-navbar, .ht-navbar-mobile, .terms-back-to-top, .terms-print-btn, footer {
            display: none !important;
          }
          .terms-content { max-width: 100% !important; }
        }
      `}</style>

      <Navbar />

      <main className="flex-1 pt-16">
        {/* ── Hero / header ── */}
        <div className="border-b border-border bg-muted/30">
          <div className="mx-auto max-w-5xl px-4 py-14 sm:px-6 lg:px-8">
            <p className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
              HustlyTasker · Legal
            </p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-foreground font-heading sm:text-4xl">
              Terms of Service
            </h1>
            <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-muted-foreground">
              These terms apply to every account that registers for and uses
              HustlyTasker. Please read them carefully before using the Service.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1.5 text-xs font-medium text-muted-foreground">
                <Clock className="size-3.5" aria-hidden />
                Last updated: {LAST_UPDATED}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1.5 text-xs font-medium text-muted-foreground">
                <FileText className="size-3.5" aria-hidden />
                10 sections
              </span>
              <button
                type="button"
                onClick={() => window.print()}
                className="terms-print-btn inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
              >
                <Printer className="size-3.5" aria-hidden />
                Print this page
              </button>
            </div>
          </div>
        </div>

        {/* ── Content ── */}
        <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="terms-content space-y-14">
            {/* 1. Acceptance of terms */}
              <section id={SECTIONS[0].id} className="scroll-mt-24">
                <SectionHeading section={SECTIONS[0]} />
                <p className="text-[15px] leading-relaxed text-muted-foreground">
                  HustlyTasker (&quot;the Service&quot;) is a web application
                  for creative and video teams to manage tasks, review work
                  with their clients, run payroll and invoice clients.{" "}
                  {OPERATOR_STATEMENT} (&quot;we&quot;, &quot;us&quot;).
                </p>
                <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
                  By registering for and using the Service, you agree to comply
                  with these Terms of Service. If you do not agree, please do
                  not use the Service.
                </p>
              </section>

              {/* 2. User accounts */}
              <section id={SECTIONS[1].id} className="scroll-mt-24">
                <SectionHeading section={SECTIONS[1]} />
                <p className="text-[15px] leading-relaxed text-muted-foreground">
                  You are responsible for keeping your account password
                  secure. HustlyTasker is not liable for any loss resulting
                  from your failure to secure your account. You must:
                </p>
                <ul className="mt-4 space-y-2.5" role="list">
                  {ACCOUNT_MUST_DOS.map((item) => (
                    <li key={item} className="flex items-start gap-2.5 text-[15px] text-foreground">
                      <CircleCheckBig className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                      {item}
                    </li>
                  ))}
                </ul>
              </section>

              {/* 3. Plans and payment */}
              <section id={SECTIONS[2].id} className="scroll-mt-24">
                <SectionHeading section={SECTIONS[2]} />
                <p className="text-[15px] leading-relaxed text-muted-foreground">
                  HustlyTasker operates on a paid subscription model. Using
                  the Service requires an active plan — a paid subscription,
                  a free trial (one per person, no card required), or a trial
                  or gift code issued by HustlyTasker. Plans and prices are
                  listed on the{" "}
                  <Link href="/pricing" className="font-medium text-foreground underline underline-offset-4">
                    Pricing
                  </Link>{" "}
                  page.
                </p>

                <dl className="mt-5 divide-y divide-border overflow-hidden rounded-xl border border-border">
                  {PLAN_SPECS.map(({ icon: Icon, label, desc }) => (
                    <div key={label} className="flex flex-col gap-2 p-4 sm:flex-row sm:gap-4 sm:p-5">
                      <dt className="flex shrink-0 items-center gap-2 text-sm font-semibold text-foreground sm:w-44">
                        <Icon className="size-4 text-muted-foreground" aria-hidden />
                        {label}
                      </dt>
                      <dd className="text-sm leading-relaxed text-muted-foreground">{desc}</dd>
                    </div>
                  ))}
                </dl>

                {/* Expiry timeline */}
                <div className="mt-6">
                  <p className="mb-4 flex items-center gap-2 text-sm font-semibold text-foreground">
                    <Clock className="size-4 text-muted-foreground" aria-hidden />
                    When a plan expires
                  </p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {EXPIRY_STEPS.map((step, i) => (
                      <div key={step.label} className="relative rounded-lg border border-border bg-card p-4">
                        <span className="mb-2 inline-flex size-6 items-center justify-center rounded-full bg-muted text-xs font-bold text-foreground">
                          {i + 1}
                        </span>
                        <p className="text-sm font-semibold text-foreground">{step.label}</p>
                        <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">{step.desc}</p>
                        {i < EXPIRY_STEPS.length - 1 && (
                          <ChevronRight
                            className="absolute top-1/2 -right-2.5 hidden size-4 -translate-y-1/2 text-muted-foreground sm:block"
                            aria-hidden
                          />
                        )}
                      </div>
                    ))}
                  </div>
                  <p className="mt-4 text-[15px] leading-relaxed text-muted-foreground">
                    You can ask for a full refund within {REFUND_WINDOW_DAYS}{" "}
                    days of the first payment of a new subscription; renewals
                    are not refunded except where the fault is ours. See the{" "}
                    <Link href="/refund" className="font-medium text-foreground underline underline-offset-4">
                      Refund Policy
                    </Link>
                    .
                  </p>
                </div>
              </section>

              {/* 4. Acceptable use */}
              <section id={SECTIONS[3].id} className="scroll-mt-24">
                <SectionHeading section={SECTIONS[3]} />
                <p className="text-[15px] leading-relaxed text-muted-foreground">
                  You <span className="font-semibold text-foreground">may NOT</span>:
                </p>
                <ul className="mt-4 space-y-2.5 rounded-xl border border-destructive/30 bg-destructive/10 p-4" role="list">
                  {NOT_ALLOWED.map((item) => (
                    <li key={item} className="flex items-start gap-2.5 text-[15px] text-foreground">
                      <X className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
                      {item}
                    </li>
                  ))}
                </ul>
              </section>

              {/* 5. Intellectual property */}
              <section id={SECTIONS[4].id} className="scroll-mt-24">
                <SectionHeading section={SECTIONS[4]} />
                <p className="mb-4 text-[15px] leading-relaxed text-muted-foreground">
                  The data you create (tasks, comments, files) belongs to
                  you. HustlyTasker only has the right to store and process
                  it in order to provide the Service. HustlyTasker&apos;s
                  source code, interface, and brand are our property.
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border border-border bg-card p-4">
                    <p className="text-sm font-semibold text-foreground">Yours</p>
                    <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
                      Tasks, comments, and files you create in HustlyTasker.
                    </p>
                  </div>
                  <div className="rounded-lg border border-border bg-card p-4">
                    <p className="text-sm font-semibold text-foreground">Ours</p>
                    <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
                      HustlyTasker&apos;s source code, interface, and brand.
                    </p>
                  </div>
                </div>
              </section>

              {/* 6. Termination */}
              <section id={SECTIONS[5].id} className="scroll-mt-24">
                <SectionHeading section={SECTIONS[5]} />
                <p className="text-[15px] leading-relaxed text-muted-foreground">
                  We reserve the right to suspend or delete your account if
                  you violate these Terms. You may delete your account at
                  any time from Settings.
                </p>
                <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/10 p-4">
                  <ShieldAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
                  <p className="text-sm leading-relaxed text-foreground">
                    When you delete your account, its data is{" "}
                    <span className="font-semibold">permanently deleted within 30 days</span>.
                  </p>
                </div>
              </section>

              {/* 7. Limitation of liability */}
              <section id={SECTIONS[6].id} className="scroll-mt-24">
                <SectionHeading section={SECTIONS[6]} />
                <div className="rounded-xl border border-border bg-muted/40 p-5">
                  <p className="text-[15px] leading-relaxed text-muted-foreground">
                    HustlyTasker is provided &quot;as is.&quot; We do not
                    guarantee the Service will always operate without
                    interruption or error.
                  </p>
                  <p className="mt-3 text-[15px] leading-relaxed text-foreground">
                    HustlyTasker&apos;s maximum liability will not exceed{" "}
                    <span className="font-semibold">
                      the fees you paid in the most recent 12 months
                    </span>
                    .
                  </p>
                </div>
              </section>

              {/* 8. Changes to these terms */}
              <section id={SECTIONS[7].id} className="scroll-mt-24">
                <SectionHeading section={SECTIONS[7]} />
                <p className="text-[15px] leading-relaxed text-muted-foreground">
                  We may update these Terms. Material changes will be
                  notified by email{" "}
                  <span className="font-semibold text-foreground">
                    at least 30 days
                  </span>{" "}
                  before taking effect. Continuing to use the Service after a
                  change means you accept the new terms.
                </p>
              </section>

              {/* 9. Governing law */}
              <section id={SECTIONS[8].id} className="scroll-mt-24">
                <SectionHeading section={SECTIONS[8]} />
                <p className="text-[15px] leading-relaxed text-muted-foreground">
                  These Terms are governed by the laws of Vietnam, including
                  Personal Data Protection Law No. 91/2025/QH15 and related
                  regulations.
                </p>
              </section>

              {/* 10. Contact */}
              <section id={SECTIONS[9].id} className="scroll-mt-24">
                <SectionHeading section={SECTIONS[9]} />
                <div className="flex flex-col items-start justify-between gap-4 rounded-xl border border-border bg-card p-5 sm:flex-row sm:items-center">
                  <div className="flex items-center gap-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted">
                      <Mail className="size-5 text-foreground" aria-hidden />
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-foreground">
                        For any questions, please reach out to
                      </p>
                      <a
                        href={`mailto:${SUPPORT_EMAIL}`}
                        className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                      >
                        {SUPPORT_EMAIL}
                      </a>
                      {SUPPORT_PHONE && (
                        <p className="text-sm text-muted-foreground">{SUPPORT_PHONE}</p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" onClick={handleCopyEmail}>
                      {copied ? (
                        <>
                          <Check className="size-3.5" aria-hidden />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="size-3.5" aria-hidden />
                          Copy
                        </>
                      )}
                    </Button>
                    <Button
                      size="sm"
                      nativeButton={false}
                      render={<a href={`mailto:${SUPPORT_EMAIL}`} />}
                    >
                      Email us
                    </Button>
                  </div>
                </div>
              </section>
          </div>
        </div>
      </main>

      {/* Back to top */}
      <button
        type="button"
        onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
        aria-label="Back to top"
        className={`terms-back-to-top fixed bottom-6 right-6 z-40 flex size-11 items-center justify-center rounded-full border border-border bg-background text-foreground shadow-lg transition-all hover:bg-muted ${
          showBackToTop ? "opacity-100 translate-y-0" : "pointer-events-none opacity-0 translate-y-2"
        }`}
      >
        <ArrowUp className="size-4.5" aria-hidden />
      </button>

      <Footer />
    </div>
  );
}
