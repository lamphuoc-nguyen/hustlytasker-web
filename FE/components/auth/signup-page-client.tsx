"use client";

import { useState } from "react";
import Link from "next/link";
import { signup, getGoogleOAuthUrl, ApiError } from "@/lib/api";
import { FormAlert } from "@/components/ui/form-alert";

/* ─────────────────────────────────────────────
   Social SVG icon
───────────────────────────────────────────── */
function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden>
      <path
        d="M17.64 9.205c0-.639-.057-1.252-.164-1.841H9v3.481h4.844a4.14 4.14 0 0 1-1.796 2.716v2.259h2.908c1.702-1.567 2.684-3.875 2.684-6.615Z"
        fill="#4285F4"
      />
      <path
        d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18Z"
        fill="#34A853"
      />
      <path
        d="M3.964 10.71A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.042l3.007-2.332Z"
        fill="#FBBC05"
      />
      <path
        d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58Z"
        fill="#EA4335"
      />
    </svg>
  );
}


/* ─────────────────────────────────────────────
   Testimonial shown on the left panel
───────────────────────────────────────────── */
const TESTIMONIAL = {
  quote:
    "Velox has completely transformed our workflow. It\u2019s incredibly intuitive and saves us so much time every single day.",
  name: "Sarah Thompson",
  role: "Lead UX Designer at BrightWave Solutions",
  initials: "ST",
};

/* Password strength */
const PASSWORD_CHECKS = [
  { re: /[a-z]/, label: "Lowercase letter" },
  { re: /[A-Z]/, label: "Uppercase letter" },
  { re: /[0-9]/, label: "Number" },
  { re: /[!@#$%^&*]/, label: "Special character (!@#$%^&*)" },
  { re: /.{8,}/, label: "At least 8 characters" },
];

// Minimum score (out of PASSWORD_CHECKS.length) required to submit \u2014 "Good" or better.
const MIN_PASSWORD_SCORE = 3;

function getPasswordScore(password: string) {
  return password
    ? PASSWORD_CHECKS.filter((c) => c.re.test(password)).length
    : 0;
}

/**
 * Derive a username from a display name: lowercase, spaces → hyphens,
 * strip anything else, collapse/trim hyphens.
 * Backend requires 3–50 characters.
 */
function deriveUsername(name: string) {
  return name
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

// Use explicit hex values \u2014 avoids Tailwind scanner missing dynamic class names
const STRENGTH_META = [
  { label: "", color: "#e5e7eb" }, // 0 \u2014 gray-200
  { label: "Weak", color: "#ef4444" }, // 1 \u2014 red-500
  { label: "Fair", color: "#fb923c" }, // 2 \u2014 orange-400
  { label: "Good", color: "#facc15" }, // 3 \u2014 yellow-400
  { label: "Strong", color: "#84cc16" }, // 4 \u2014 lime-500
  { label: "Very strong", color: "#22c55e" }, // 5 \u2014 green-500
] as const;

/* ─────────────────────────────────────────────
   Main component
───────────────────────────────────────────── */
export default function SignupPageClient() {
  const [isLoading, setIsLoading] = useState(false);
  const [agree, setAgree] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    password: "",
  });
  const [errors, setErrors] = useState<
    Partial<typeof formData> & { agree?: string }
  >({});

  function validate() {
    const next: Partial<typeof formData> & { agree?: string } = {};
    if (!formData.name.trim()) next.name = "Name is required.";
    else if (deriveUsername(formData.name).length < 3)
      next.name = "Name must contain at least 3 letters or numbers.";
    else if (deriveUsername(formData.name).length > 50)
      next.name = "Name is too long to use as a username (max 50 characters).";
    if (!formData.email) next.email = "Email is required.";
    else if (!/\S+@\S+\.\S+/.test(formData.email))
      next.email = "Enter a valid email.";
    if (!formData.password) next.password = "Password is required.";
    else if (formData.password.length < 8)
      next.password = "Min. 8 characters.";
    else if (getPasswordScore(formData.password) < MIN_PASSWORD_SCORE)
      next.password =
        "Password is too weak. Add uppercase, lowercase, a number, and a symbol.";
    if (!agree) next.agree = "You must agree to the terms to continue.";
    return next;
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const validation = validate();
    if (Object.keys(validation).length) {
      setErrors(validation);
      return;
    }
    setErrors({});
    setApiError(null);
    setSuccessMessage(null);
    setIsLoading(true);
    try {
      const username = deriveUsername(formData.name);
      const res = await signup({
        username,
        email: formData.email,
        password: formData.password,
        displayName: formData.name.trim(),
      });
      setSuccessMessage(res.message);
    } catch (err) {
      if (err instanceof ApiError) {
        setApiError(err.message);
      } else {
        setApiError("An unexpected error occurred. Please try again.");
      }
    } finally {
      setIsLoading(false);
    }
  }

  function handleGoogleSignIn() {
    // Same endpoint as login — the backend auto-creates an account on first
    // Google sign-in (CustomOAuth2UserService), so "sign up" and "sign in"
    // with Google are the same flow.
    window.location.href = getGoogleOAuthUrl();
  }

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (errors[name as keyof typeof errors]) {
      setErrors((prev) => ({ ...prev, [name]: undefined }));
    }
  }

  const inputBase =
    "w-full rounded-[10px] border bg-gray-50 px-4 py-3 text-sm text-gray-900 placeholder-gray-400 outline-none transition-[border-color,box-shadow] focus:border-indigo-500 focus:ring-[3px] focus:ring-indigo-500/10 disabled:cursor-not-allowed disabled:opacity-60";

  const pwScore = getPasswordScore(formData.password);
  const strength = STRENGTH_META[pwScore];

  return (
    /* Root: fixed full-screen split layout */
    <div className="fixed inset-0 z-50 flex overflow-hidden font-sans">

      {/* ── Left panel: Giphy background ── */}
      <div className="relative hidden md:flex md:w-[42%] flex-col overflow-hidden">
        {/* Background GIF fills the entire left panel */}
        <div className="absolute inset-0" aria-hidden>
          {/* eslint-disable-next-line @next/next/no-img-element -- next/image passes animated
              images through unoptimized, so it would add a wrapper and no benefit. Decorative,
              so it decodes off the main thread and yields priority to the form. */}
          <img
            src="/auth/signup-backdrop.webp"
            alt=""
            decoding="async"
            fetchPriority="low"
            className="h-full w-full object-cover object-center"
          />
        </div>
        {/* Dark overlay for text legibility */}
        <div className="absolute inset-0 bg-black/45" />

        {/* Testimonial content layered on top */}
        <div className="relative z-10 flex h-full flex-col px-12 pt-[88px] pb-11">
          <div className="flex flex-1 flex-col justify-center gap-5 max-w-sm">
            <div
              aria-hidden
              className="flex items-center justify-center rounded-full bg-gradient-to-br from-violet-400 via-pink-400 to-orange-400 text-[15px] font-semibold text-white flex-shrink-0"
              style={{ width: 52, height: 52 }}
            >
              {TESTIMONIAL.initials}
            </div>
            <p className="text-[18px] font-normal leading-relaxed tracking-tight text-white/90 font-heading">
              &ldquo;{TESTIMONIAL.quote}&rdquo;
            </p>
          </div>
          <div className="flex-shrink-0">
            <p className="text-sm font-semibold text-white">{TESTIMONIAL.name}</p>
            <p className="mt-0.5 text-[13px] text-white/45">{TESTIMONIAL.role}</p>
          </div>
        </div>
      </div>

      {/* ── Right panel: form ── */}
      <div className="flex flex-1 items-center justify-center overflow-y-auto bg-white px-6 py-12 pt-[88px] md:px-14">
        <div className="w-full max-w-[420px]">
          <h1 className="mb-2 text-[26px] font-bold text-gray-900 font-heading">Create an account</h1>
          <p className="mb-7 text-sm leading-relaxed text-gray-500">
            Let&apos;s get started. Fill in the details below to create your account.
          </p>

          <form id="signup-form" onSubmit={handleSubmit} noValidate aria-label="Sign up form">
            {/* Name */}
            <div className="mb-3.5 flex flex-col gap-1.5">
              <label htmlFor="signup-name" className="text-[13px] font-medium text-gray-700">
                Username
              </label>
              <input
                id="signup-name"
                name="name"
                type="text"
                autoComplete="name"
                value={formData.name}
                onChange={handleChange}
                disabled={isLoading}
                placeholder="Name"
                aria-invalid={!!errors.name}
                className={`${inputBase} ${errors.name ? "border-red-500" : "border-gray-300"}`}
              />
              {errors.name && <p className="text-[11px] text-red-500">{errors.name}</p>}
            </div>

            {/* Email */}
            <div className="mb-3.5 flex flex-col gap-1.5">
              <label htmlFor="signup-email" className="text-[13px] font-medium text-gray-700">
                Email
              </label>
              <input
                id="signup-email"
                name="email"
                type="email"
                autoComplete="email"
                value={formData.email}
                onChange={handleChange}
                disabled={isLoading}
                placeholder="Email"
                aria-invalid={!!errors.email}
                className={`${inputBase} ${errors.email ? "border-red-500" : "border-gray-300"}`}
              />
              {errors.email && <p className="text-[11px] text-red-500">{errors.email}</p>}
            </div>

            {/* Password */}
            <div className="mb-3.5 flex flex-col gap-1.5">
              <label htmlFor="signup-password" className="text-[13px] font-medium text-gray-700">
                Password
              </label>
              <input
                id="signup-password"
                name="password"
                type="password"
                autoComplete="new-password"
                value={formData.password}
                onChange={handleChange}
                disabled={isLoading}
                placeholder="Password"
                aria-invalid={!!errors.password}
                className={`${inputBase} ${errors.password ? "border-red-500" : "border-gray-300"}`}
              />

              {/* ── Strength bar — always visible, idle = all gray ── */}
              <div className="mt-1 space-y-1">
                <div className="flex gap-1.5">
                  {PASSWORD_CHECKS.map((_, i) => (
                    <div
                      key={i}
                      className="h-2 flex-1 rounded-full transition-all duration-300"
                      style={{
                        backgroundColor: i < pwScore ? strength.color : "#e5e7eb",
                      }}
                    />
                  ))}
                </div>
                {/* Strength label — only when typing */}
                <p
                  className="text-[11px] font-semibold transition-all duration-300"
                  style={{ color: pwScore > 0 ? strength.color : "#9ca3af" }}
                >
                  {pwScore > 0 ? strength.label : "Password strength"}
                </p>
              </div>

              {errors.password && (
                <p className="text-[11px] text-red-500">{errors.password}</p>
              )}
            </div>

            {/* Terms */}
            <div className="mb-1.5 mt-1.5 flex items-start gap-2">
              <input
                id="signup-agree-checkbox"
                type="checkbox"
                checked={agree}
                onChange={(e) => {
                  setAgree(e.target.checked);
                  if (errors.agree) setErrors((prev) => ({ ...prev, agree: undefined }));
                }}
                className="mt-0.5 h-[15px] w-[15px] flex-shrink-0 cursor-pointer accent-gray-900"
              />
              <label
                htmlFor="signup-agree-checkbox"
                className="cursor-pointer select-none text-[13px] leading-snug text-gray-600"
              >
                I agree to the{" "}
                <Link href="/terms" className="font-semibold text-gray-900 underline underline-offset-2">
                  Terms &amp; Conditions
                </Link>{" "}
                and{" "}
                <Link href="/legal/privacy" className="font-semibold text-gray-900 underline underline-offset-2">
                  Privacy Policy
                </Link>
              </label>
            </div>
            {errors.agree && (
              <p className="mb-2.5 text-[11px] text-red-500">{errors.agree}</p>
            )}

            {/* Success / API error banner */}
            {successMessage && (
              <FormAlert variant="success" className="mb-3.5">
                {successMessage}
              </FormAlert>
            )}
            {apiError && (
              <FormAlert variant="error" className="mb-3.5">
                {apiError}
              </FormAlert>
            )}

            {/* Submit */}
            <button
              id="signup-submit-btn"
              type="submit"
              disabled={isLoading}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-[10px] bg-gray-900 py-[13px] text-[15px] font-semibold text-white transition-[background,transform,box-shadow] hover:bg-gray-800 hover:-translate-y-px hover:shadow-[0_4px_16px_rgba(17,24,39,0.25)] active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-65"
            >
              {isLoading && (
                <span
                  aria-hidden
                  className="h-[15px] w-[15px] flex-shrink-0 animate-spin rounded-full border-2 border-white/30 border-t-white"
                />
              )}
              {isLoading ? "Creating account\u2026" : "Sign up"}
            </button>
          </form>

          {/* Divider */}
          <div className="my-5 flex w-full items-center gap-3 text-[11px] font-medium uppercase tracking-widest text-gray-400">
            <span className="h-px flex-1 bg-gray-200" />
            or continue with
            <span className="h-px flex-1 bg-gray-200" />
          </div>

          {/* Google button */}
          <button
            id="signup-google-btn"
            type="button"
            onClick={handleGoogleSignIn}
            aria-label="Sign up with Google"
            className="flex w-full items-center justify-center gap-2 rounded-[10px] border border-gray-300 bg-white px-4 py-[11px] text-sm font-medium text-gray-700 transition-[background,border-color,transform,box-shadow] hover:border-gray-400 hover:bg-gray-50 hover:-translate-y-px hover:shadow-[0_2px_8px_rgba(0,0,0,0.06)] active:translate-y-0"
          >
            <GoogleIcon />
            Sign up with Google
          </button>

          {/* Login link */}
          <p className="mt-5 text-center text-[13px] text-gray-500">
            Already have an account?{" "}
            <Link href="/login" className="font-bold text-gray-900 hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
