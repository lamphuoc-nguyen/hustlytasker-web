"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { login, getGoogleOAuthUrl, ApiError } from "@/lib/api";
import { HOME_PATH } from "@/lib/routes";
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
   Main component
───────────────────────────────────────────── */
export default function LoginPageClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isLoading, setIsLoading] = useState(false);
  const [rememberDevice, setRememberDevice] = useState(false);
  // Surface Google sign-in failures: the backend redirects here with
  // `?error=oauth2` when the OAuth2 flow doesn't complete (see
  // OAuth2AuthenticationFailureHandler / app/auth/oauth2/callback). Read once as
  // the initial value — the effect below strips the parameter, and the message
  // has to outlive the URL it came from.
  const [apiError, setApiError] = useState<string | null>(
    searchParams.get("error") === "oauth2"
      ? "Google sign-in failed. Please try again or use your email and password."
      : null,
  );
  const [formData, setFormData] = useState({ email: "", password: "" });
  const [errors, setErrors] = useState<Partial<typeof formData>>({});

  // Clean the failure out of the address bar so a refresh doesn't replay it.
  useEffect(() => {
    if (searchParams.get("error")) {
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, [searchParams]);

  function handleGoogleSignIn() {
    window.location.href = getGoogleOAuthUrl();
  }

  function validate() {
    const next: Partial<typeof formData> = {};
    if (!formData.email.trim()) next.email = "Username or email is required.";
    if (!formData.password) next.password = "Password is required.";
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
    setIsLoading(true);
    try {
      await login({
        emailOrUsername: formData.email,
        password: formData.password,
      });
      // Redirect after successful login
      router.push(HOME_PATH);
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

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (errors[name as keyof typeof errors]) {
      setErrors((prev) => ({ ...prev, [name]: undefined }));
    }
  }

  const inputBase =
    "w-full rounded-[10px] border bg-gray-50 px-4 py-3 text-sm text-gray-900 placeholder-gray-400 outline-none transition-[border-color,box-shadow] focus:border-indigo-500 focus:ring-[3px] focus:ring-indigo-500/10 disabled:cursor-not-allowed disabled:opacity-60";

  return (
    <div className="fixed inset-0 z-50 flex overflow-hidden pt-16 font-sans">

      {/* ── Left panel: background image ── */}
      <div className="relative hidden md:flex md:w-[42%] items-center justify-center overflow-hidden p-10 lg:w-[42%]">
        {/* Background image */}
        <div className="absolute inset-0" aria-hidden>
          {/* eslint-disable-next-line @next/next/no-img-element -- next/image passes animated
              images through unoptimized, so it would add a wrapper and no benefit. Decorative,
              so it decodes off the main thread and yields priority to the form. */}
          <img
            src="/auth/login-backdrop.webp"
            alt=""
            decoding="async"
            fetchPriority="low"
            className="h-full w-full object-cover object-center"
          />
        </div>
        {/* Gradient overlay */}
        <div
          aria-hidden
          className="absolute inset-0 bg-gradient-to-b from-black/35 to-black/55 pointer-events-none"
        />
        {/* Text */}
        <div className="relative z-10 flex flex-col items-center gap-4 text-center">
          <h2 className="max-w-xs text-[32px] font-bold leading-tight tracking-tight text-white font-heading">
            Welcome Back to Your Creative Space
          </h2>
          <p className="max-w-[280px] text-[15px] leading-relaxed text-white/65">
            Sign in to manage your tasks, track your hustle, and stay on top of everything that matters.
          </p>
        </div>
      </div>

      {/* ── Right panel: form ── */}
      <div className="flex flex-1 items-center justify-center overflow-y-auto bg-white px-6 py-12 md:px-14">
        <div className="flex w-full max-w-[460px] flex-col items-center">
          <h1 className="mb-1.5 text-[26px] font-bold text-gray-900 text-center font-heading">
            Welcome to Velox
          </h1>
          <p className="mb-6 text-sm text-gray-500 text-center">Login to your account now</p>

          {/* Google button */}
          <div className="mb-5 w-full">
            <button
              id="login-google-btn"
              type="button"
              onClick={handleGoogleSignIn}
              aria-label="Sign in with Google"
              className="flex w-full items-center justify-center gap-2 rounded-[10px] border border-gray-300 bg-white px-4 py-[11px] text-sm font-medium text-gray-700 transition-[background,border-color,transform,box-shadow] hover:border-gray-400 hover:bg-gray-50 hover:-translate-y-px hover:shadow-[0_2px_8px_rgba(0,0,0,0.06)] active:translate-y-0"
            >
              <GoogleIcon />
              Sign in with Google
            </button>
          </div>

          {/* Divider */}
          <div className="mb-4.5 flex w-full items-center gap-3 text-xs text-gray-400">
            <span className="h-px flex-1 bg-gray-200" />
            or continue with
            <span className="h-px flex-1 bg-gray-200" />
          </div>

          {/* Form */}
          <form id="login-form" onSubmit={handleSubmit} noValidate aria-label="Login form" className="w-full">
            {/* Email */}
            <div className="mb-3 flex flex-col gap-1.5">
              <label htmlFor="login-email" className="text-[13px] font-medium text-gray-700">
                Username or Email
              </label>
              <input
                id="login-email"
                name="email"
                type="email"
                autoComplete="email"
                value={formData.email}
                onChange={handleChange}
                disabled={isLoading}
                placeholder="example@hustlytasker.com"
                aria-invalid={!!errors.email}
                className={`${inputBase} ${errors.email ? "border-red-500" : "border-gray-300"}`}
              />
              {errors.email && <p className="text-[11px] text-red-500">{errors.email}</p>}
            </div>

            {/* Password */}
            <div className="mb-3 flex flex-col gap-1.5">
              <label htmlFor="login-password" className="text-[13px] font-medium text-gray-700">
                Password
              </label>
              <input
                id="login-password"
                name="password"
                type="password"
                autoComplete="current-password"
                value={formData.password}
                onChange={handleChange}
                disabled={isLoading}
                placeholder="Enter your password"
                aria-invalid={!!errors.password}
                className={`${inputBase} ${errors.password ? "border-red-500" : "border-gray-300"}`}
              />
              {errors.password && <p className="text-[11px] text-red-500">{errors.password}</p>}
            </div>

            {/* Remember / Forgot */}
            <div className="mb-4 flex w-full items-center justify-between">
              <label className="flex cursor-pointer select-none items-center gap-1.5 text-[13px] text-gray-500">
                <input
                  id="login-remember-checkbox"
                  type="checkbox"
                  checked={rememberDevice}
                  onChange={(e) => setRememberDevice(e.target.checked)}
                  className="h-3.5 w-3.5 cursor-pointer accent-indigo-500"
                />
                Remember this device
              </label>
              <Link
                href="/forgot-password"
                className="text-[13px] font-semibold text-gray-900 hover:underline"
              >
                Forgot Password?
              </Link>
            </div>

            {/* API error banner */}
            {apiError && (
              <FormAlert variant="error" className="mb-4">
                {apiError}
              </FormAlert>
            )}

            {/* Submit */}
            <button
              id="login-submit-btn"
              type="submit"
              disabled={isLoading}
              className="mb-5 flex w-full items-center justify-center gap-2 rounded-[10px] bg-gray-900 py-3.5 text-[15px] font-semibold text-white transition-[background,transform,box-shadow] hover:bg-gray-800 hover:-translate-y-px hover:shadow-[0_4px_16px_rgba(17,24,39,0.25)] active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-65"
            >
              {isLoading && (
                <span
                  aria-hidden
                  className="h-[15px] w-[15px] flex-shrink-0 animate-spin rounded-full border-2 border-white/30 border-t-white"
                />
              )}
              {isLoading ? "Signing in\u2026" : "Sign in"}
            </button>
          </form>

          {/* Sign-up link */}
          <p className="text-[13px] text-gray-500 text-center">
            Don&apos;t have an account?{" "}
            <Link href="/signup" className="font-bold text-gray-900 hover:underline">
              Create an account
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
