"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Navbar from "@/components/layout/navbar";

const TAGLINES = [
  "Whoops, wrong turn.",
  "Lost in the hustle.",
  "Nothing to see here.",
  "This page took a break.",
];

const TAGLINE_INTERVAL_MS = 2800;
const TAGLINE_FADE_MS = 300;

export default function NotFoundView() {
  const panelRef = useRef<HTMLDivElement>(null);
  const spotlightRef = useRef<HTMLDivElement>(null);
  const digitsRef = useRef<HTMLDivElement>(null);
  const [taglineIndex, setTaglineIndex] = useState(0);
  const [taglineVisible, setTaglineVisible] = useState(true);

  // Cycle the tagline under the "404" with a quick fade transition.
  useEffect(() => {
    let fadeTimeout: ReturnType<typeof setTimeout>;
    const interval = setInterval(() => {
      setTaglineVisible(false);
      fadeTimeout = setTimeout(() => {
        setTaglineIndex((i) => (i + 1) % TAGLINES.length);
        setTaglineVisible(true);
      }, TAGLINE_FADE_MS);
    }, TAGLINE_INTERVAL_MS);
    return () => {
      clearInterval(interval);
      clearTimeout(fadeTimeout);
    };
  }, []);

  // Mutate refs directly (no re-render) so the spotlight + tilt track the
  // cursor at full frame rate.
  function handleMouseMove(e: React.MouseEvent<HTMLDivElement>) {
    const panel = panelRef.current;
    if (!panel) return;
    const rect = panel.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    spotlightRef.current?.style.setProperty("--mx", `${x}px`);
    spotlightRef.current?.style.setProperty("--my", `${y}px`);

    if (digitsRef.current) {
      const nx = x / rect.width - 0.5;
      const ny = y / rect.height - 0.5;
      digitsRef.current.style.transform = `perspective(700px) rotateY(${nx * 16}deg) rotateX(${-ny * 16}deg)`;
    }
  }

  function handleMouseLeave() {
    if (digitsRef.current) {
      digitsRef.current.style.transform = "perspective(700px) rotateY(0deg) rotateX(0deg)";
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex overflow-hidden pt-16 font-sans">
      <Navbar theme="light" />

      {/* ── Left panel: copy + actions ── */}
      <div className="flex flex-1 items-center justify-center overflow-y-auto bg-white px-6 py-12 md:px-14">
        <div className="w-full max-w-md">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 bg-gray-50 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-gray-500">
            Error 404
          </span>
          <h1 className="mt-5 text-[34px] font-bold leading-tight tracking-tight text-gray-900 font-heading sm:text-[40px]">
            Whoops, page not found.
          </h1>
          <p className="mt-3 max-w-sm text-[15px] leading-relaxed text-gray-500">
            The page you&apos;re looking for doesn&apos;t exist, was moved, or the
            link is broken. Let&apos;s get you back on track.
          </p>

          <div className="mt-8">
            <Link
              href="/"
              id="not-found-home-btn"
              className="inline-flex items-center justify-center gap-2 rounded-[10px] bg-gray-900 px-6 py-3.5 text-[15px] font-semibold text-white transition-[background,transform,box-shadow] hover:bg-gray-800 hover:-translate-y-px hover:shadow-[0_4px_16px_rgba(17,24,39,0.25)] active:translate-y-0"
            >
              Back to home page
            </Link>
          </div>

          <p className="mt-5 text-[13px] text-gray-500">
            Need help?{" "}
            <Link href="/contact" className="font-bold text-gray-900 hover:underline">
              Contact support
            </Link>
          </p>
        </div>
      </div>

      {/* ── Right panel: interactive dark art ── */}
      <div
        ref={panelRef}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        className="relative hidden overflow-hidden bg-[#0a0b12] md:flex md:w-[42%] md:items-center md:justify-center lg:w-[42%]"
      >
        {/* Dim base dot grid */}
        <div
          aria-hidden
          className="absolute inset-0"
          style={{
            backgroundImage: "radial-gradient(rgba(255,255,255,0.14) 1px, transparent 1px)",
            backgroundSize: "26px 26px",
          }}
        />
        {/* Bright dot grid, revealed only inside a mask that follows the cursor */}
        <div
          ref={spotlightRef}
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage: "radial-gradient(rgba(255,255,255,0.95) 1.5px, transparent 1.5px)",
            backgroundSize: "26px 26px",
            WebkitMaskImage:
              "radial-gradient(240px circle at var(--mx, 50%) var(--my, 50%), black, transparent 72%)",
            maskImage:
              "radial-gradient(240px circle at var(--mx, 50%) var(--my, 50%), black, transparent 72%)",
          }}
        />

        {/* Content */}
        <div className="relative z-10 flex flex-col items-center gap-4" style={{ perspective: 700 }}>
          <div
            ref={digitsRef}
            className="select-none text-[140px] font-bold leading-none tracking-tight text-white font-heading transition-transform duration-150 ease-out will-change-transform lg:text-[170px]"
          >
            404
          </div>
          <p
            className={`text-[13px] font-medium uppercase tracking-[0.2em] text-white/45 transition-all duration-300 ${
              taglineVisible ? "translate-y-0 opacity-100" : "translate-y-1 opacity-0"
            }`}
          >
            {TAGLINES[taglineIndex]}
          </p>
        </div>
      </div>
    </div>
  );
}
