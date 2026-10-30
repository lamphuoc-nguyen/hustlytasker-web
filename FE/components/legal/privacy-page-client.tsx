"use client";

import { useEffect, useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  Database,
  UserRound,
  FileText,
  Server,
  Settings,
  ShieldCheck,
  Lock,
  Ban,
  History,
  KeyRound,
  Cookie,
  Network,
  Cloud,
  Send,
  Video,
  CreditCard,
  Link2,
  ListChecks,
  CircleCheckBig,
  Archive,
  Trash2,
  Clock3,
  Timer,
  Baby,
  RefreshCcw,
  Mail,
  Clock,
  ArrowUp,
  Printer,
  Copy,
  Check,
} from "lucide-react";
import Navbar from "@/components/layout/navbar";
import Footer from "@/components/layout/footer";
import { Button } from "@/components/ui/button";
import { PRIVACY_EMAIL, SUPPORT_EMAIL } from "@/lib/support";

/* ─────────────────────────────────────────────
   Content config
───────────────────────────────────────────── */
const LAST_UPDATED = "28/10/2026";
const PRIVACY_PATH = "/legal/privacy";

interface SectionDef {
  id: string;
  num: number;
  title: string;
  icon: LucideIcon;
}

const SECTIONS: SectionDef[] = [
  { id: "data-we-collect", num: 1, title: "Data we collect", icon: Database },
  { id: "how-we-use-data", num: 2, title: "How we use your data", icon: Settings },
  { id: "data-security", num: 3, title: "Data security", icon: ShieldCheck },
  { id: "cookies-and-storage", num: 4, title: "Cookies and storage", icon: Cookie },
  { id: "third-party-sharing", num: 5, title: "Third-party sharing", icon: Network },
  { id: "your-rights", num: 6, title: "Your rights (Vietnam's PDPL)", icon: ListChecks },
  { id: "data-retention", num: 7, title: "Data retention", icon: Archive },
  { id: "children", num: 8, title: "Children under 16", icon: Baby },
  { id: "policy-changes", num: 9, title: "Policy changes", icon: RefreshCcw },
  { id: "contact", num: 10, title: "Contact", icon: Mail },
];

const DATA_GROUPS = [
  {
    icon: UserRound,
    label: "Account information",
    items: [
      "Email, display name, password (hashed)",
      "Phone number (optional)",
      "Avatar (if you upload one)",
      "Billing: your plan, payments and Paddle customer ID — card details are entered with Paddle and never reach us",
    ],
  },
  {
    icon: FileText,
    label: "Usage data",
    items: ["Tasks, comments, and files you create", "Workspace member information", "Work history and performance metrics"],
  },
  {
    icon: Server,
    label: "Technical data",
    items: ["IP address, user agent (for audit logs + brute-force protection)", "Login times and access devices", "Session cookies to keep you signed in"],
  },
];

const DATA_USAGE = [
  "Provide and operate the Service",
  "Authenticate your identity when you sign in",
  "Send notification emails (task assigned, deadlines, ...)",
  "Analyze usage to improve the product",
  "Prevent fraud, spam, and abuse",
  "Comply with the law when there's a valid request",
];

const SECURITY_MEASURES = [
  { icon: Lock, label: "Password hashing", desc: "Passwords are hashed with bcrypt (cost 12) — plaintext is never recoverable." },
  { icon: ShieldCheck, label: "Encrypted connections", desc: "HTTPS/TLS is required for all communication." },
  { icon: Database, label: "Data isolation", desc: "Database isolation per workspace — data never leaks between organizations." },
  { icon: Ban, label: "Brute-force protection", desc: "Login attempts are rate-limited (5 failed tries → 15-minute lockout)." },
  { icon: History, label: "Audit log", desc: "An immutable audit log records every important action." },
  { icon: KeyRound, label: "Password reset OTP", desc: "SHA-256 hashed, expires in 10 minutes, max 5 attempts." },
];

const COOKIES = [
  { name: "session", desc: "Session JWT (httpOnly, Secure, SameSite=Lax).", duration: '7 days (30 days if "Remember me" is checked)' },
  { name: "tracking_session_id", desc: "Short-lived session UUID for analytics.", duration: "30 minutes" },
  { name: "NEXT_LOCALE", desc: "Preferred language for the client portal.", duration: "No expiry" },
];

const VENDORS = [
  { icon: Server, name: "DigitalOcean", role: "Application hosting and database (Singapore)" },
  { icon: Cloud, name: "Cloudflare R2", role: "File and image storage" },
  { icon: Video, name: "Mux", role: "Video processing and playback for reviews" },
  { icon: CreditCard, name: "Paddle", role: "Payments, invoices and sales tax — Merchant of Record for our orders" },
  { icon: Send, name: "Resend", role: "Transactional email delivery" },
  { icon: Link2, name: "Google, Dropbox", role: "Sign in with Google and folder connections, only if you connect them" },
];

const PDPL_RIGHTS = [
  "View the personal data we store about you",
  "Correct inaccurate information",
  "Delete your account and all associated data",
  "Withdraw consent to data processing",
  "Object to certain types of processing",
  "File a complaint with the competent authority",
];

const RETENTION = [
  { icon: Clock3, label: "Active accounts", desc: "Data is kept for as long as your account remains active." },
  { icon: Trash2, label: "After account deletion", desc: "Data is deleted within 30 days." },
  { icon: History, label: "Audit log", desc: "Kept for 90 days for security purposes." },
  { icon: ShieldCheck, label: "Login attempts", desc: "Kept for 90 days." },
  { icon: Timer, label: "Email tokens & OTP", desc: "Deleted immediately after they expire." },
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

function ContactCard({ label, email }: { label: string; email: string }) {
  const [copied, setCopied] = useState(false);

  function handleCopy() {
    navigator.clipboard.writeText(email).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  }

  return (
    <div className="flex flex-col items-start justify-between gap-4 rounded-xl border border-border bg-card p-5 sm:flex-row sm:items-center">
      <div className="flex items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted">
          <Mail className="size-5 text-foreground" aria-hidden />
        </span>
        <div>
          <p className="text-sm font-semibold text-foreground">{label}</p>
          <a
            href={`mailto:${email}`}
            className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            {email}
          </a>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" onClick={handleCopy}>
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
        <Button size="sm" nativeButton={false} render={<a href={`mailto:${email}`} />}>
          Email us
        </Button>
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────
   Main component
───────────────────────────────────────────── */
export default function PrivacyPageClient() {
  const [showBackToTop, setShowBackToTop] = useState(false);

  useEffect(() => {
    const onScroll = () => setShowBackToTop(window.scrollY > 480);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <div className="flex min-h-full flex-col">
      <style>{`
        @media print {
          .ht-navbar, .ht-navbar-mobile, .privacy-back-to-top, .privacy-print-btn, footer {
            display: none !important;
          }
          .privacy-content { max-width: 100% !important; }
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
              Privacy Policy
            </h1>
            <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-muted-foreground">
              This policy explains how HustlyTasker collects, uses, and
              protects your personal data.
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
                className="privacy-print-btn inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
              >
                <Printer className="size-3.5" aria-hidden />
                Print this page
              </button>
            </div>
          </div>
        </div>

        {/* ── Content ── */}
        <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="privacy-content space-y-14">
              {/* 1. Data we collect */}
              <section id={SECTIONS[0].id} className="scroll-mt-24">
                <SectionHeading section={SECTIONS[0]} />
                <p className="mb-5 text-[15px] leading-relaxed text-muted-foreground">
                  When you use HustlyTasker, we collect:
                </p>
                <div className="space-y-4">
                  {DATA_GROUPS.map(({ icon: Icon, label, items }) => (
                    <div key={label} className="rounded-xl border border-border bg-card p-4 sm:p-5">
                      <p className="mb-2.5 flex items-center gap-2 text-sm font-semibold text-foreground">
                        <Icon className="size-4 text-muted-foreground" aria-hidden />
                        {label}
                      </p>
                      <ul className="space-y-1.5" role="list">
                        {items.map((item) => (
                          <li key={item} className="pl-6 text-sm leading-relaxed text-muted-foreground before:float-left before:-ml-6 before:content-['–_']">
                            {item}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </section>

              {/* 2. How we use your data */}
              <section id={SECTIONS[1].id} className="scroll-mt-24">
                <SectionHeading section={SECTIONS[1]} />
                <ul className="space-y-2.5" role="list">
                  {DATA_USAGE.map((item) => (
                    <li key={item} className="flex items-start gap-2.5 text-[15px] text-foreground">
                      <CircleCheckBig className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                      {item}
                    </li>
                  ))}
                </ul>
              </section>

              {/* 3. Data security */}
              <section id={SECTIONS[2].id} className="scroll-mt-24">
                <SectionHeading section={SECTIONS[2]} />
                <dl className="divide-y divide-border overflow-hidden rounded-xl border border-border">
                  {SECURITY_MEASURES.map(({ icon: Icon, label, desc }) => (
                    <div key={label} className="flex flex-col gap-2 p-4 sm:flex-row sm:gap-4 sm:p-5">
                      <dt className="flex shrink-0 items-center gap-2 text-sm font-semibold text-foreground sm:w-52">
                        <Icon className="size-4 text-muted-foreground" aria-hidden />
                        {label}
                      </dt>
                      <dd className="text-sm leading-relaxed text-muted-foreground">{desc}</dd>
                    </div>
                  ))}
                </dl>
              </section>

              {/* 4. Cookies and storage */}
              <section id={SECTIONS[3].id} className="scroll-mt-24">
                <SectionHeading section={SECTIONS[3]} />
                <p className="mb-4 text-[15px] leading-relaxed text-muted-foreground">
                  We use the following cookies:
                </p>
                <div className="overflow-x-auto rounded-xl border border-border">
                  <table className="w-full min-w-[520px] text-left text-sm">
                    <thead>
                      <tr className="border-b border-border bg-muted/40">
                        <th scope="col" className="px-4 py-3 font-semibold text-foreground">Cookie</th>
                        <th scope="col" className="px-4 py-3 font-semibold text-foreground">Purpose</th>
                        <th scope="col" className="px-4 py-3 font-semibold text-foreground">Duration</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {COOKIES.map((c) => (
                        <tr key={c.name}>
                          <td className="whitespace-nowrap px-4 py-3 font-mono text-[13px] text-foreground">{c.name}</td>
                          <td className="px-4 py-3 text-muted-foreground">{c.desc}</td>
                          <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">{c.duration}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* 5. Third-party sharing */}
              <section id={SECTIONS[4].id} className="scroll-mt-24">
                <SectionHeading section={SECTIONS[4]} />
                <p className="mb-5 text-[15px] leading-relaxed text-muted-foreground">
                  We{" "}
                  <span className="font-semibold text-foreground">DO NOT sell</span>{" "}
                  your personal data. We only share it with essential service
                  providers that operate the Service:
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {VENDORS.map(({ icon: Icon, name, role }) => (
                    <div key={name} className="flex items-start gap-3 rounded-lg border border-border bg-card p-4">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted">
                        <Icon className="size-4 text-foreground" aria-hidden />
                      </span>
                      <div>
                        <p className="text-sm font-semibold text-foreground">{name}</p>
                        <p className="mt-0.5 text-[13px] leading-relaxed text-muted-foreground">{role}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* 6. Your rights (Vietnam's PDPL) */}
              <section id={SECTIONS[5].id} className="scroll-mt-24">
                <SectionHeading section={SECTIONS[5]} />
                <p className="mb-4 text-[15px] leading-relaxed text-muted-foreground">
                  Under Vietnam&apos;s Personal Data Protection Law No. 91/2025/QH15, you have the right to:
                </p>
                <ul className="mb-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2" role="list">
                  {PDPL_RIGHTS.map((item) => (
                    <li key={item} className="flex items-start gap-2.5 text-[15px] text-foreground">
                      <CircleCheckBig className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                      {item}
                    </li>
                  ))}
                </ul>
                <div className="rounded-xl border border-border bg-muted/40 p-4">
                  <p className="text-sm leading-relaxed text-foreground">
                    To exercise these rights, please email{" "}
                    <a href={`mailto:${PRIVACY_EMAIL}`} className="font-semibold underline-offset-4 hover:underline">
                      {PRIVACY_EMAIL}
                    </a>{" "}
                    with the subject line <span className="font-semibold">&quot;PDPL Request&quot;</span>.
                  </p>
                </div>
              </section>

              {/* 7. Data retention */}
              <section id={SECTIONS[6].id} className="scroll-mt-24">
                <SectionHeading section={SECTIONS[6]} />
                <dl className="divide-y divide-border overflow-hidden rounded-xl border border-border">
                  {RETENTION.map(({ icon: Icon, label, desc }) => (
                    <div key={label} className="flex flex-col gap-2 p-4 sm:flex-row sm:gap-4 sm:p-5">
                      <dt className="flex shrink-0 items-center gap-2 text-sm font-semibold text-foreground sm:w-52">
                        <Icon className="size-4 text-muted-foreground" aria-hidden />
                        {label}
                      </dt>
                      <dd className="text-sm leading-relaxed text-muted-foreground">{desc}</dd>
                    </div>
                  ))}
                </dl>
              </section>

              {/* 8. Children under 16 */}
              <section id={SECTIONS[7].id} className="scroll-mt-24">
                <SectionHeading section={SECTIONS[7]} />
                <div className="flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/10 p-4">
                  <Baby className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
                  <p className="text-sm leading-relaxed text-foreground">
                    HustlyTasker is not intended for anyone under{" "}
                    <span className="font-semibold">16 years old</span>. If we
                    discover an account belonging to a child, we will delete it immediately.
                  </p>
                </div>
              </section>

              {/* 9. Policy changes */}
              <section id={SECTIONS[8].id} className="scroll-mt-24">
                <SectionHeading section={SECTIONS[8]} />
                <p className="text-[15px] leading-relaxed text-muted-foreground">
                  We may update this Policy. Material changes will be
                  notified by email{" "}
                  <span className="font-semibold text-foreground">
                    at least 30 days
                  </span>{" "}
                  in advance. The current version is always available at:{" "}
                  <code className="rounded-md border border-border bg-muted px-1.5 py-0.5 font-mono text-[13px] text-foreground">
                    {PRIVACY_PATH}
                  </code>
                </p>
              </section>

              {/* 10. Contact */}
              <section id={SECTIONS[9].id} className="scroll-mt-24">
                <SectionHeading section={SECTIONS[9]} />
                <div className="space-y-3">
                  <ContactCard label="Privacy questions" email={PRIVACY_EMAIL} />
                  <ContactCard label="General support" email={SUPPORT_EMAIL} />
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
        className={`privacy-back-to-top fixed bottom-6 right-6 z-40 flex size-11 items-center justify-center rounded-full border border-border bg-background text-foreground shadow-lg transition-all hover:bg-muted ${
          showBackToTop ? "opacity-100 translate-y-0" : "pointer-events-none opacity-0 translate-y-2"
        }`}
      >
        <ArrowUp className="size-4.5" aria-hidden />
      </button>

      <Footer />
    </div>
  );
}
