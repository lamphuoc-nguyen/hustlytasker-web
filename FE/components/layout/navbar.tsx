"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { SUPPORT_MAILTO } from "@/lib/support";

/* The design system's marketing-ink / InkMain and Muted. The public pages keep their own white glass whatever the app
   theme is, so these are fixed values rather than the theme's --foreground / --muted-foreground. */
const INK = "#171816";
const INK_HOVER = "#30302e";

/* ─────────────────────────────────────────────
   Velox Logo Mark SVG
───────────────────────────────────────────── */
function LogoMark({ dark = false }: { dark?: boolean }) {
  return (
    <div
      style={{
        width: "34px",
        height: "34px",
        borderRadius: "50%",
        background: dark ? "#fff" : INK,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
      }}
    >
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden>
        <path
          d="M9 12l2 2 4-4M7.835 4.697a3.42 3.42 0 001.946-.806 3.42 3.42 0 014.438 0 3.42 3.42 0 001.946.806 3.42 3.42 0 013.138 3.138 3.42 3.42 0 00.806 1.946 3.42 3.42 0 010 4.438 3.42 3.42 0 00-.806 1.946 3.42 3.42 0 01-3.138 3.138 3.42 3.42 0 00-1.946.806 3.42 3.42 0 01-4.438 0 3.42 3.42 0 00-1.946-.806 3.42 3.42 0 01-3.138-3.138 3.42 3.42 0 00-.806-1.946 3.42 3.42 0 010-4.438 3.42 3.42 0 00.806-1.946 3.42 3.42 0 013.138-3.138z"
          stroke={dark ? INK : "#fff"}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

/* ─────────────────────────────────────────────
   Hamburger Icon
───────────────────────────────────────────── */
function HamburgerIcon({ open, dark }: { open: boolean; dark: boolean }) {
  const color = dark ? "#fff" : INK;
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden>
      {open ? (
        <>
          <line x1="4" y1="4" x2="18" y2="18" stroke={color} strokeWidth="2" strokeLinecap="round" />
          <line x1="18" y1="4" x2="4" y2="18" stroke={color} strokeWidth="2" strokeLinecap="round" />
        </>
      ) : (
        <>
          <line x1="3" y1="6" x2="19" y2="6" stroke={color} strokeWidth="2" strokeLinecap="round" />
          <line x1="3" y1="11" x2="19" y2="11" stroke={color} strokeWidth="2" strokeLinecap="round" />
          <line x1="3" y1="16" x2="19" y2="16" stroke={color} strokeWidth="2" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}

/* ─────────────────────────────────────────────
   Nav links config
───────────────────────────────────────────── */
// Only destinations that exist: there are no product/about pages yet, and contact is the support inbox.
const NAV_LINKS = [
  { label: "Home", href: "/" },
  { label: "Contact Us", href: SUPPORT_MAILTO },
];

/* ─────────────────────────────────────────────
   Props
───────────────────────────────────────────── */
interface NavbarProps {
  /** "light" = white glassmorphism (the default on every public page), "dark" = dark glassmorphism for a page that
   *  is dark edge to edge. */
  theme?: "light" | "dark";
}

/* ─────────────────────────────────────────────
   Component
───────────────────────────────────────────── */
export default function Navbar({ theme }: NavbarProps) {
  const pathname = usePathname();
  // Signup used "dark", but its form half is white like login's, so the dark glass read as a grey band across it.
  const resolvedTheme = theme ?? "light";
  const isDark = resolvedTheme === "dark";
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 10);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Close mobile menu on route change — adjusted during render, not in an effect, to avoid a second pass.
  const [menuPathname, setMenuPathname] = useState(pathname);
  if (menuPathname !== pathname) {
    setMenuPathname(pathname);
    setMenuOpen(false);
  }

  const textColor = isDark ? "rgba(255,255,255,0.7)" : "#4b5563";
  const textHoverColor = isDark ? "#fff" : "#111827";
  const logoText = isDark ? "#fff" : "#111827";

  const ctaHref = pathname === "/login" ? "/signup" : "/login";
  const ctaLabel = pathname === "/login" ? "Sign Up" : "Login";

  return (
    <>
      <style>{`
        .ht-navbar {
          position: fixed;
          top: 0;
          left: 0;
          right: 0;
          z-index: 100;
          transition: background 0.25s ease, box-shadow 0.25s ease;
        }

        .ht-navbar.light {
          /* The design system's paper (Background #f2f1eb) and Border (#d8d8cf), as glass. */
          background: rgba(242,241,235,0.88);
          backdrop-filter: blur(14px);
          -webkit-backdrop-filter: blur(14px);
          border-bottom: 1px solid #d8d8cf;
        }
        .ht-navbar.light.scrolled {
          box-shadow: 0 2px 20px rgba(0,0,0,0.07);
        }

        .ht-navbar.dark {
          background: rgba(10,11,18,0.55);
          backdrop-filter: blur(18px);
          -webkit-backdrop-filter: blur(18px);
          border-bottom: 1px solid rgba(255,255,255,0.07);
        }
        .ht-navbar.dark.scrolled {
          background: rgba(10,11,18,0.82);
          box-shadow: 0 2px 28px rgba(0,0,0,0.4);
        }

        .ht-navbar-inner {
          max-width: 1440px;
          margin: 0 auto;
          padding: 0 32px;
          height: 64px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 24px;
        }

        /* ── Logo ── */
        .ht-navbar-logo {
          display: flex;
          align-items: center;
          gap: 9px;
          text-decoration: none;
          flex-shrink: 0;
          transition: opacity 0.15s;
        }
        .ht-navbar-logo:hover { opacity: 0.82; }

        .ht-navbar-logo-text {
          font-size: 15px;
          font-weight: 600;
          letter-spacing: -0.015em;
          white-space: nowrap;
        }

        /* ── Desktop nav links ── */
        .ht-navbar-links {
          display: flex;
          align-items: center;
          gap: 2px;
          list-style: none;
          margin: 0;
          padding: 0;
        }

        .ht-navbar-links li a {
          display: block;
          padding: 6px 14px;
          border-radius: 7px;
          font-size: 14px;
          font-weight: 450;
          text-decoration: none;
          letter-spacing: -0.003em;
          transition: color 0.15s, background 0.15s;
          position: relative;
        }

        .ht-navbar-links li a::after {
          content: '';
          position: absolute;
          bottom: 3px;
          left: 50%;
          right: 50%;
          height: 1.5px;
          border-radius: 99px;
          background: currentColor;
          opacity: 0.65;
          transition: left 0.2s ease, right 0.2s ease;
        }
        .ht-navbar-links li a:hover::after,
        .ht-navbar-links li a.active::after {
          left: 14px;
          right: 14px;
        }

        /* ── CTA button ── */
        .ht-navbar-cta {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          padding: 8px 22px;
          border-radius: 8px;
          font-size: 14px;
          font-weight: 600;
          cursor: pointer;
          text-decoration: none;
          border: none;
          flex-shrink: 0;
          letter-spacing: -0.01em;
          transition: background 0.18s, transform 0.12s, box-shadow 0.18s;
        }
        .ht-navbar-cta.light { background: ${INK}; color: #fff; }
        .ht-navbar-cta.light:hover {
          background: ${INK_HOVER};
          transform: translateY(-1px);
          box-shadow: 0 4px 16px rgba(23,24,22,0.28);
        }
        .ht-navbar-cta.dark { background: rgba(255,255,255,0.92); color: #0a0b12; }
        .ht-navbar-cta.dark:hover {
          background: #fff;
          transform: translateY(-1px);
          box-shadow: 0 4px 20px rgba(255,255,255,0.22);
        }
        .ht-navbar-cta:active { transform: translateY(0); }

        /* ── Mobile hamburger ── */
        .ht-navbar-hamburger {
          display: none;
          background: none;
          border: none;
          cursor: pointer;
          padding: 6px;
          margin-left: auto;
          border-radius: 7px;
          transition: background 0.15s;
          align-items: center;
          justify-content: center;
        }
        .ht-navbar-hamburger:hover { background: rgba(128,128,128,0.12); }

        /* ── Mobile dropdown ── */
        .ht-navbar-mobile {
          display: none;
          position: fixed;
          top: 64px;
          left: 0;
          right: 0;
          flex-direction: column;
          padding: 10px 16px 18px;
          gap: 2px;
          z-index: 99;
          animation: ht-slide-in 0.18s ease;
        }
        @keyframes ht-slide-in {
          from { opacity: 0; transform: translateY(-6px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        .ht-navbar-mobile.light {
          background: rgba(242,241,235,0.97);
          border-bottom: 1px solid #d8d8cf;
          box-shadow: 0 8px 32px rgba(0,0,0,0.1);
          backdrop-filter: blur(12px);
        }
        .ht-navbar-mobile.dark {
          background: rgba(10,11,18,0.97);
          border-bottom: 1px solid rgba(255,255,255,0.07);
          box-shadow: 0 8px 32px rgba(0,0,0,0.5);
          backdrop-filter: blur(16px);
        }
        .ht-navbar-mobile a.ht-mb-link {
          display: block;
          padding: 11px 12px;
          border-radius: 8px;
          font-size: 14px;
          font-weight: 500;
          text-decoration: none;
          transition: background 0.13s;
        }
        .ht-navbar-mobile.light a.ht-mb-link:hover { background: rgba(0,0,0,0.04); }
        .ht-navbar-mobile.dark  a.ht-mb-link:hover { background: rgba(255,255,255,0.06); }

        .ht-navbar-mobile-cta {
          display: block;
          margin-top: 8px;
          padding: 11px 12px;
          border-radius: 8px;
          text-align: center;
          font-weight: 600;
          font-size: 14px;
          text-decoration: none;
          transition: opacity 0.15s;
        }
        .ht-navbar-mobile-cta:hover { opacity: 0.85; }
        .ht-navbar-mobile-cta.light { background: ${INK}; color: #fff; }
        .ht-navbar-mobile-cta.dark  { background: rgba(255,255,255,0.92); color: #0a0b12; }

        /* ── Responsive ── */
        @media (max-width: 768px) {
          .ht-navbar-links { display: none; }
          .ht-navbar-cta   { display: none; }
          .ht-navbar-hamburger { display: flex; }
          .ht-navbar-mobile.open { display: flex; }
          .ht-navbar-inner { padding: 0 20px; }
        }
      `}</style>

      {/* ────────── Navbar bar ────────── */}
      <nav
        className={`ht-navbar ${resolvedTheme}${scrolled ? " scrolled" : ""}`}
        aria-label="Main navigation"
      >
        <div className="ht-navbar-inner">
          {/* Logo */}
          <Link href="/" className="ht-navbar-logo" aria-label="Velox home">
            <LogoMark dark={isDark} />
            <span className="ht-navbar-logo-text" style={{ color: logoText }}>
              velox.
            </span>
          </Link>

          {/* Desktop nav links — centred between logo and CTA */}
          <ul className="ht-navbar-links" role="list">
            {NAV_LINKS.map(({ label, href }) => {
              const isActive = pathname === href;
              return (
                <li key={href}>
                  <a
                    href={href}
                    className={isActive ? "active" : ""}
                    style={{ color: isActive ? textHoverColor : textColor }}
                    onMouseEnter={(e) =>
                      (e.currentTarget.style.color = textHoverColor)
                    }
                    onMouseLeave={(e) =>
                      (e.currentTarget.style.color = isActive
                        ? textHoverColor
                        : textColor)
                    }
                    aria-current={isActive ? "page" : undefined}
                  >
                    {label}
                  </a>
                </li>
              );
            })}
          </ul>

          {/* Desktop CTA */}
          <Link
            href={ctaHref}
            className={`ht-navbar-cta ${resolvedTheme}`}
            id="navbar-cta-btn"
          >
            {ctaLabel}
          </Link>

          {/* Mobile hamburger */}
          <button
            id="navbar-mobile-toggle"
            className="ht-navbar-hamburger"
            onClick={() => setMenuOpen((v) => !v)}
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
            aria-controls="ht-mobile-menu"
          >
            <HamburgerIcon open={menuOpen} dark={isDark} />
          </button>
        </div>
      </nav>

      {/* ────────── Mobile dropdown ────────── */}
      <div
        id="ht-mobile-menu"
        className={`ht-navbar-mobile ${resolvedTheme}${menuOpen ? " open" : ""}`}
        role="dialog"
        aria-label="Mobile navigation menu"
      >
        {NAV_LINKS.map(({ label, href }) => {
          const isActive = pathname === href;
          return (
            <a
              key={href}
              href={href}
              className="ht-mb-link"
              style={{
                color: isActive ? textHoverColor : textColor,
                fontWeight: isActive ? 600 : 500,
              }}
              aria-current={isActive ? "page" : undefined}
            >
              {label}
            </a>
          );
        })}
        <Link href={ctaHref} className={`ht-navbar-mobile-cta ${resolvedTheme}`}>
          {ctaLabel}
        </Link>
      </div>
    </>
  );
}
