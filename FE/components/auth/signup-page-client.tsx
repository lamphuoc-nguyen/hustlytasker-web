"use client";

import { useState } from "react";
import Link from "next/link";
import { signup, getGoogleOAuthUrl, ApiError } from "@/lib/api";
import { apiErrorCode, apiErrorMessage } from "@/lib/api-error-messages";
import { FormAlert } from "@/components/ui/form-alert";
import { HelpTip } from "@/components/ui/help-tip";

/** The backend's PASSWORD_POLICY_VIOLATION: its own strength rule, which wants a symbol from `@$!%*?&`. */
const PASSWORD_POLICY_VIOLATION = 1008;

/**
 * English text for a failed signup. The backend writes Vietnamese, so `err.message` is never shown: an email or
 * username already taken (1002, the email matched whatever its case — QA VQ-35) comes from the shared map, and anything
 * unlisted gets a plain fallback.
 */
export function signupErrorMessage(err: unknown): string {
  if (err instanceof ApiError && err.status === 429) {
    return "Too many sign-up attempts. Wait a few minutes and try again.";
  }
  if (apiErrorCode(err) === PASSWORD_POLICY_VIOLATION) {
    return "That password isn't strong enough. Use at least 8 characters with upper and lower case letters, a number and one of @ $ ! % * ? &.";
  }
  return apiErrorMessage(err, "Couldn't create your account. Please try again.");
}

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
// What the trial gets you \u2014 in place of a placeholder customer quote, which would read as a real endorsement.
const TESTIMONIAL = {
  quote:
    "Plan every video, review cuts with your clients, pay your editors and invoice the job \u2014 all in one place.",
  name: "14-day free trial",
  role: "No card required. Choose a plan only when you're ready.",
  initials: "HT",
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

// Whole class names so the Tailwind scanner sees every one. The bar is a fill; the label is text, so it takes the
// 700 step (the old yellow-400 and lime-500 labels were about 1.5:1 on white).
const STRENGTH_META = [
  { label: "", bar: "bg-muted", text: "text-muted-foreground" },
  { label: "Weak", bar: "bg-red-500", text: "text-red-700" },
  { label: "Fair", bar: "bg-orange-400", text: "text-orange-700" },
  { label: "Good", bar: "bg-amber-400", text: "text-amber-700" },
  { label: "Strong", bar: "bg-lime-500", text: "text-lime-700" },
  { label: "Very strong", bar: "bg-emerald-500", text: "text-emerald-700" },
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
      await signup({
        username,
        email: formData.email,
        password: formData.password,
        displayName: formData.name.trim(),
      });
      // The response's own message is the backend's Vietnamese one.
      setSuccessMessage("Account created. Check your email for a link to verify your address.");
    } catch (err) {
      setApiError(signupErrorMessage(err));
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

  // Same fields as the login page: Surface on paper with a Border hairline, `ring` focus, `destructive` when invalid.
  const inputBase =
    "w-full rounded-lg border bg-card px-4 py-3 text-sm text-foreground placeholder:text-muted-foreground outline-none transition-[border-color,box-shadow] focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50";
  const inputInvalid = "border-destructive ring-3 ring-destructive/20";

  const pwScore = getPasswordScore(formData.password);
  const strength = STRENGTH_META[pwScore];

  return (
    /* Root: fixed full-screen split layout */
    <div className="fixed inset-0 z-50 flex overflow-hidden bg-background font-sans">

      {/* ── Left panel: an InkMain section with the backdrop as greyscale texture, as on the login page ── */}
      <div className="relative hidden flex-col overflow-hidden bg-foreground md:flex md:w-[42%]">
        <div className="absolute inset-0" aria-hidden>
          {/* eslint-disable-next-line @next/next/no-img-element -- next/image passes animated
              images through unoptimized, so it would add a wrapper and no benefit. Decorative,
              so it decodes off the main thread and yields priority to the form. */}
          <img
            src="/auth/signup-backdrop.webp"
            alt=""
            decoding="async"
            fetchPriority="low"
            className="h-full w-full object-cover object-center opacity-45 mix-blend-luminosity grayscale"
          />
        </div>
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-b from-foreground/30 to-foreground/80" />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_75%_85%,color-mix(in_oklab,var(--primary)_24%,transparent),transparent_55%)]"
        />

        {/* Testimonial content layered on top */}
        <div className="relative z-10 flex h-full flex-col px-12 pt-[88px] pb-11">
          <div className="flex flex-1 flex-col justify-center gap-5 max-w-sm">
            <div
              aria-hidden
              className="flex flex-shrink-0 items-center justify-center rounded-full bg-primary text-[15px] font-semibold text-primary-foreground"
              style={{ width: 52, height: 52 }}
            >
              {TESTIMONIAL.initials}
            </div>
            <p className="font-heading text-[18px] leading-relaxed font-normal tracking-tight text-background/90">
              &ldquo;{TESTIMONIAL.quote}&rdquo;
            </p>
          </div>
          <div className="flex-shrink-0">
            <p className="text-sm font-semibold text-background">{TESTIMONIAL.name}</p>
            <p className="mt-0.5 text-[13px] text-background/60">{TESTIMONIAL.role}</p>
          </div>
        </div>
      </div>

      {/* ── Right panel: form ── */}
      <div className="flex flex-1 items-center justify-center overflow-y-auto bg-background px-6 py-12 pt-[88px] md:px-14">
        <div className="w-full max-w-[420px]">
          <div className="mb-7 flex items-center gap-1.5">
            <h1 className="font-heading text-[26px] font-bold text-foreground">Create an account</h1>
            <HelpTip
              topic="Create an account"
              content="Let's get started. Fill in the details below to create your account."
            />
          </div>

          <form id="signup-form" method="post" onSubmit={handleSubmit} noValidate aria-label="Sign up form">
            {/* Name */}
            <div className="mb-3.5 flex flex-col gap-1.5">
              <label htmlFor="signup-name" className="text-[13px] font-medium text-foreground">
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
                className={`${inputBase} ${errors.name ? inputInvalid : "border-border"}`}
              />
              {errors.name && <p className="text-xs text-destructive">{errors.name}</p>}
            </div>

            {/* Email */}
            <div className="mb-3.5 flex flex-col gap-1.5">
              <label htmlFor="signup-email" className="text-[13px] font-medium text-foreground">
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
                className={`${inputBase} ${errors.email ? inputInvalid : "border-border"}`}
              />
              {errors.email && <p className="text-xs text-destructive">{errors.email}</p>}
            </div>

            {/* Password */}
            <div className="mb-3.5 flex flex-col gap-1.5">
              <label htmlFor="signup-password" className="text-[13px] font-medium text-foreground">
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
                className={`${inputBase} ${errors.password ? inputInvalid : "border-border"}`}
              />

              {/* ── Strength bar — always visible, idle = all gray ── */}
              <div className="mt-1 space-y-1">
                <div className="flex gap-1.5">
                  {PASSWORD_CHECKS.map((_, i) => (
                    <div
                      key={i}
                      className={`h-2 flex-1 rounded-full transition-all duration-300 ${i < pwScore ? strength.bar : "bg-muted"}`}
                    />
                  ))}
                </div>
                {/* Strength label — only when typing */}
                <p className={`text-xs font-semibold transition-all duration-300 ${strength.text}`}>
                  {pwScore > 0 ? strength.label : "Password strength"}
                </p>
              </div>

              {errors.password && (
                <p className="text-xs text-destructive">{errors.password}</p>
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
                className="mt-0.5 h-[15px] w-[15px] flex-shrink-0 cursor-pointer accent-primary"
              />
              <label
                htmlFor="signup-agree-checkbox"
                className="cursor-pointer select-none text-[13px] leading-snug text-muted-foreground"
              >
                I agree to the{" "}
                <Link href="/terms" className="font-semibold text-foreground underline underline-offset-2">
                  Terms &amp; Conditions
                </Link>{" "}
                and{" "}
                <Link href="/legal/privacy" className="font-semibold text-foreground underline underline-offset-2">
                  Privacy Policy
                </Link>
              </label>
            </div>
            {errors.agree && (
              <p className="mb-2.5 text-xs text-destructive">{errors.agree}</p>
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
              // The one main action: lime with InkMain on it, never white.
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-primary py-[13px] text-[15px] font-semibold text-primary-foreground transition-[background,transform] outline-none hover:bg-primary/80 focus-visible:ring-3 focus-visible:ring-ring/50 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isLoading && (
                <span
                  aria-hidden
                  className="h-[15px] w-[15px] flex-shrink-0 animate-spin rounded-full border-2 border-primary-foreground/30 border-t-primary-foreground"
                />
              )}
              {isLoading ? "Creating account\u2026" : "Sign up"}
            </button>
          </form>

          {/* Divider */}
          <div className="my-5 flex w-full items-center gap-3 text-xs font-medium tracking-[0.12em] text-muted-foreground uppercase">
            <span className="h-px flex-1 bg-border" />
            or continue with
            <span className="h-px flex-1 bg-border" />
          </div>

          {/* Google button */}
          <button
            id="signup-google-btn"
            type="button"
            onClick={handleGoogleSignIn}
            aria-label="Sign up with Google"
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-border bg-card px-4 py-[11px] text-sm font-medium text-foreground transition-[background,transform] outline-none hover:bg-muted focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 active:translate-y-px"
          >
            <GoogleIcon />
            Sign up with Google
          </button>

          {/* Login link */}
          <p className="mt-5 text-center text-[13px] text-muted-foreground">
            Already have an account?{" "}
            <Link href="/login" className="font-semibold text-foreground hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
