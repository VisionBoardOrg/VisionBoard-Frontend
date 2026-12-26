"use client";

import { useState, Suspense } from "react";
import { signIn } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Eye, EyeOff, Check, Circle, Loader2 } from "lucide-react";
import Logo from "@/components/reusables/Logo";
import { getSafeCallbackUrl } from "@/lib/safe-redirect";

function RegisterForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  // Preserve callbackUrl so invite tokens survive the post-registration redirect
  const rawCallbackUrl = searchParams.get("callbackUrl");
  const callbackUrl = getSafeCallbackUrl(rawCallbackUrl, "/onboarding");
  const prefillEmail = searchParams.get("email") || "";
  // Waitlist invite token passed via query string from the invite email link
  const inviteToken = searchParams.get("inviteToken") || "";

  const [form, setForm] = useState({ name: "", email: prefillEmail, password: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [passwordTouched, setPasswordTouched] = useState(false);

  const hasMinLength = form.password.length >= 12;
  const hasNumberOrSymbol = /[0-9!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?`~]/.test(form.password);
  const isPasswordValid = hasMinLength && hasNumberOrSymbol;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (loading || googleLoading) return;

    if (!isPasswordValid) {
      setPasswordTouched(true);
      setError("Password must be at least 12 characters and include a number or symbol.");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name,
          email: form.email,
          password: form.password,
          inviteToken: inviteToken || undefined,
          callbackUrl: rawCallbackUrl ? callbackUrl : undefined,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Registration failed. Please try again.");
        return;
      }

      // Auto sign in after registration — redirect to callbackUrl (preserves invite token)
      const signInRes = await signIn("credentials", {
        email: form.email,
        password: form.password,
        redirect: false,
      });

      if (signInRes?.error) {
        setError("Account created, but automatic sign-in failed. Please sign in manually.");
        return;
      }

      router.push(callbackUrl);
    } catch {
      setError("Network error while creating your account. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogle() {
    if (loading || googleLoading) return;
    setGoogleLoading(true);
    setError("");
    try {
      await signIn("google", { callbackUrl });
    } catch {
      setError("Could not start Google sign-in. Please try again.");
      setGoogleLoading(false);
    }
  }

  const loginHref = rawCallbackUrl
    ? `/auth/login?callbackUrl=${encodeURIComponent(callbackUrl)}`
    : "/auth/login";

  return (
    <div className="min-h-screen bg-offwhite flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        {/* Logo */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center mb-6">
            <Logo markSize={36} textSize={22} />
          </div>
          <h1 className="text-2xl font-bold text-ink">Create your account</h1>
          <p className="text-slate text-sm mt-1">Start free — 10 AI credits/month, no credit card needed</p>
        </div>

        <div className="bg-white rounded-2xl border border-border p-8 shadow-sm">
          <button
            onClick={handleGoogle}
            type="button"
            disabled={loading || googleLoading}
            className="w-full flex items-center justify-center gap-3 border border-border rounded-xl px-4 py-3 text-sm font-medium text-ink hover:bg-offwhite transition-colors disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
          >
            {googleLoading ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <GoogleIcon />}
            {googleLoading ? "Redirecting to Google…" : "Continue with Google"}
          </button>

          <div className="relative my-6">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-border" />
            </div>
            <div className="relative flex justify-center text-xs">
              <span className="bg-white px-3 text-muted">or register with email</span>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div role="alert" className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 text-sm text-danger">
                {error}
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-ink mb-1.5" htmlFor="name">Full name</label>
              <input
                id="name"
                name="name"
                type="text"
                required
                autoComplete="name"
                enterKeyHint="next"
                aria-invalid="false"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full border border-border rounded-xl px-4 py-2.5 text-sm text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-blue/30 focus:border-blue transition-colors user-invalid:border-danger"
                placeholder="Ade Johnson"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-ink mb-1.5" htmlFor="reg-email">Email</label>
              <input
                id="reg-email"
                name="email"
                type="email"
                required
                autoComplete="username"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="next"
                aria-invalid="false"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full border border-border rounded-xl px-4 py-2.5 text-sm text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-blue/30 focus:border-blue transition-colors user-invalid:border-danger"
                placeholder="you@company.com"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-ink mb-1.5" htmlFor="reg-password">Password</label>
              {/* Password complexity rules placed ABOVE the input so mobile keyboards and autofill popovers do not obscure them */}
              <ul id="reg-password-rules" className="mb-2 space-y-1 text-xs">
                <li className={`flex items-center gap-1.5 ${hasMinLength ? "text-emerald-600 font-medium" : "text-slate"}`}>
                  {hasMinLength ? <Check size={13} aria-hidden="true" /> : <Circle size={12} className="text-muted" aria-hidden="true" />}
                  <span>At least 12 characters</span>
                </li>
                <li className={`flex items-center gap-1.5 ${hasNumberOrSymbol ? "text-emerald-600 font-medium" : "text-slate"}`}>
                  {hasNumberOrSymbol ? <Check size={13} aria-hidden="true" /> : <Circle size={12} className="text-muted" aria-hidden="true" />}
                  <span>Includes a number or symbol</span>
                </li>
              </ul>
              <div className="relative">
                <input
                  id="reg-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="new-password"
                  enterKeyHint="done"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  onBlur={() => {
                    if (form.password.length > 0) setPasswordTouched(true);
                  }}
                  className="w-full border border-border rounded-xl px-4 py-2.5 pr-10 text-sm text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-blue/30 focus:border-blue transition-colors user-invalid:border-danger user-valid:border-emerald-600"
                  placeholder="Create a strong password"
                  minLength={12}
                  pattern="(?=.*[0-9!@#$%^&*()_+\-=\[\]{};':&quot;\\|,.<>/?`~]).{12,}"
                  aria-invalid={passwordTouched && !isPasswordValid ? "true" : "false"}
                  aria-describedby={
                    passwordTouched && !isPasswordValid
                      ? "reg-password-rules reg-password-error"
                      : "reg-password-rules"
                  }
                />
                <button
                  type="button"
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 min-w-6 min-h-6 flex items-center justify-center text-muted hover:text-ink transition-colors cursor-pointer"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                </button>
              </div>
              {passwordTouched && !isPasswordValid && (
                <p id="reg-password-error" className="mt-1.5 text-xs text-danger">
                  <span role="img" aria-label="Error">❌</span> Password must meet all requirements listed above.
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={loading || googleLoading}
              className="w-full bg-blue text-white rounded-xl px-4 py-3 text-sm font-semibold hover:bg-blue-mid transition-colors disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer inline-flex items-center justify-center gap-2"
            >
              {loading && <Loader2 size={15} className="animate-spin" aria-hidden="true" />}
              {loading ? "Creating account…" : "Create account"}
            </button>

            <p className="text-xs text-muted text-center">
              By creating an account you agree to our{" "}
              <Link href="/terms" className="underline">Terms</Link> and{" "}
              <Link href="/privacy" className="underline">Privacy Policy</Link>.
            </p>
          </form>
        </div>

        <p className="text-center text-sm text-slate mt-6">
          Already have an account?{" "}
          <Link href={loginHref} className="text-blue font-medium hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-offwhite flex items-center justify-center gap-2 text-sm text-slate">
          <Loader2 size={16} className="animate-spin text-blue" aria-hidden="true" />
          <span>Loading…</span>
        </div>
      }
    >
      <RegisterForm />
    </Suspense>
  );
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
      <path d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.875 2.684-6.615z" fill="#4285F4"/>
      <path d="M9 18c2.43 0 4.467-.806 5.956-2.18L12.048 13.56C11.24 14.1 10.211 14.42 9 14.42c-2.392 0-4.416-1.616-5.14-3.787H.774v2.332A8.997 8.997 0 009 18z" fill="#34A853"/>
      <path d="M3.86 10.633A5.41 5.41 0 013.56 9c0-.562.096-1.108.3-1.633V5.035H.774A8.996 8.996 0 000 9c0 1.452.348 2.827.774 4.035l3.086-2.402z" fill="#FBBC05"/>
      <path d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 00.774 5.035L3.86 7.367C4.584 5.196 6.608 3.58 9 3.58z" fill="#EA4335"/>
    </svg>
  );
}