// Server Component (SSR) — no "use client" directive
import Link from "next/link";
import { CheckSquare } from "lucide-react";

import {
  InstagramIcon,
  FacebookIcon,
  TwitterXIcon,
  LinkedinIcon,
  GithubIcon,
} from "@/components/icons/brand-icons";
import { SUPPORT_EMAIL, SUPPORT_MAILTO } from "@/lib/support";

// Only destinations that exist. Product, company and help pages haven't been built, so they aren't linked.
const ACCOUNT_LINKS = [
  { label: "Log in", href: "/login" },
  { label: "Sign up", href: "/signup" },
];

const LEGAL_LINKS = [
  { label: "Terms and Conditions", href: "/terms" },
  { label: "Privacy Policy", href: "/legal/privacy" },
];

const SOCIAL_LINKS = [
  { label: "Instagram", href: "https://instagram.com", icon: InstagramIcon },
  { label: "Facebook", href: "https://facebook.com", icon: FacebookIcon },
  { label: "X (Twitter)", href: "https://x.com", icon: TwitterXIcon },
  { label: "LinkedIn", href: "https://linkedin.com", icon: LinkedinIcon },
  { label: "GitHub", href: "https://github.com", icon: GithubIcon },
];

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
              aria-label="Velox home"
            >
              <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                <CheckSquare className="size-4.5" />
              </span>
              <span className="text-base tracking-tight">
                Hustly<span className="text-primary font-bold">Tasker</span>
              </span>
            </Link>
            <p className="mt-3 text-sm text-muted-foreground leading-relaxed">
              Manage tasks smarter. Ship faster. Built for modern teams who
              hustle.
            </p>
            {/* Social links */}
            <div className="mt-5 flex items-center gap-4">
              {SOCIAL_LINKS.map(({ label, href, icon: Icon }) => (
                <a
                  key={label}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${label} profile`}
                  className="text-muted-foreground transition-colors hover:text-foreground"
                >
                  <Icon className="size-5" />
                </a>
              ))}
            </div>
          </div>

          {/* Link columns */}
          <div className="grid grid-cols-2 gap-8 sm:gap-16">
            <div>
              <h3 className="text-sm font-semibold text-foreground">Account</h3>
              <ul className="mt-4 space-y-2.5" role="list">
                {ACCOUNT_LINKS.map(({ label, href }) => (
                  <li key={label}>
                    <Link
                      href={href}
                      className="text-sm text-muted-foreground transition-colors hover:text-foreground"
                    >
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-foreground">Support</h3>
              <ul className="mt-4 space-y-2.5" role="list">
                <li>
                  <a
                    href={SUPPORT_MAILTO}
                    className="text-sm text-muted-foreground transition-colors hover:text-foreground"
                  >
                    {SUPPORT_EMAIL}
                  </a>
                </li>
              </ul>
            </div>
          </div>
        </div>

        {/* Bottom bar */}
        <div className="mt-12 flex flex-col items-center justify-between gap-4 border-t border-border pt-8 sm:flex-row">
          <p className="text-sm text-muted-foreground">
            &copy; {currentYear} Velox. All rights reserved.
          </p>
          <div className="flex items-center gap-6">
            {LEGAL_LINKS.map(({ label, href }) => (
              <Link
                key={href}
                href={href}
                className="text-sm text-muted-foreground transition-colors hover:text-foreground"
              >
                {label}
              </Link>
            ))}
          </div>
        </div>
      </div>
    </footer>
  );
}
