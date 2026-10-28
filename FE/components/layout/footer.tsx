// Server Component (SSR) — no "use client" directive
import Link from "next/link";

import { ProductLogo } from "@/components/brand/product-logo";
import { OPERATOR_STATEMENT, SUPPORT_EMAIL, SUPPORT_MAILTO, SUPPORT_PHONE } from "@/lib/support";

// Only destinations that exist. Paddle's domain review looks for the pricing and the three legal pages here.
// (The social icons pointed at instagram.com, x.com… themselves — no HustlyTasker profiles exist — so they're gone.)
const LINK_COLUMNS = [
  {
    title: "Product",
    links: [
      { label: "Home", href: "/" },
      { label: "Pricing", href: "/pricing" },
      { label: "Contact", href: "/contact" },
    ],
  },
  {
    title: "Account",
    links: [
      { label: "Log in", href: "/login" },
      { label: "Sign up", href: "/signup" },
    ],
  },
  {
    title: "Legal",
    links: [
      { label: "Terms of Service", href: "/terms" },
      { label: "Refund Policy", href: "/refund" },
      { label: "Privacy Policy", href: "/legal/privacy" },
    ],
  },
];

const LINK_CLASS = "text-sm text-muted-foreground transition-colors hover:text-foreground";

/**
 * Footer — rendered entirely on the server.
 * Static content with no client-side interactivity required.
 */
export default function Footer() {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="border-t border-border bg-background">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        {/* Top section */}
        <div className="flex flex-col gap-12 lg:flex-row lg:justify-between">
          {/* Brand */}
          <div className="max-w-sm">
            <Link
              href="/"
              className="flex items-center gap-2.5 font-semibold text-foreground"
              aria-label="HustlyTasker home"
            >
              <ProductLogo height={22} decorative />
              <span className="text-base tracking-tight">
                HustlyTasker
              </span>
            </Link>
            <p className="mt-3 text-sm text-muted-foreground leading-relaxed">
              Tasks, client review, payroll and invoicing for video and
              creative teams.
            </p>
          </div>

          {/* Link columns */}
          <div className="grid grid-cols-2 gap-8 sm:grid-cols-4 sm:gap-12">
            {LINK_COLUMNS.map(({ title, links }) => (
              <div key={title}>
                <h3 className="text-sm font-semibold text-foreground">{title}</h3>
                <ul className="mt-4 space-y-2.5" role="list">
                  {links.map(({ label, href }) => (
                    <li key={href}>
                      <Link href={href} className={LINK_CLASS}>
                        {label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}

            <div>
              <h3 className="text-sm font-semibold text-foreground">Support</h3>
              <ul className="mt-4 space-y-2.5" role="list">
                <li>
                  {/* Wraps after the @ only, so a narrow column never splits the domain mid-word. */}
                  <a href={SUPPORT_MAILTO} className={LINK_CLASS}>
                    {SUPPORT_EMAIL.split("@")[0]}@<wbr />
                    {SUPPORT_EMAIL.split("@")[1]}
                  </a>
                </li>
                {SUPPORT_PHONE && (
                  <li>
                    <a href={`tel:${SUPPORT_PHONE.replace(/[^+\d]/g, "")}`} className={LINK_CLASS}>
                      {SUPPORT_PHONE}
                    </a>
                  </li>
                )}
              </ul>
            </div>
          </div>
        </div>

        {/* Bottom bar */}
        <div className="mt-12 flex flex-col gap-2 border-t border-border pt-8 text-sm text-muted-foreground">
          <p>&copy; {currentYear} HustlyTasker. All rights reserved. {OPERATOR_STATEMENT}.</p>
          <p>
            Payments are processed by Paddle.com, our online reseller and Merchant of Record.
          </p>
        </div>
      </div>
    </footer>
  );
}
