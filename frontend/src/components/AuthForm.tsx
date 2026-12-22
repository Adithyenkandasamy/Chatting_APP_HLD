"use client";

import { useState } from "react";
import { apiFetch } from "@/lib/api";
import type { TokenResponse } from "@/lib/types";
import { ArrowLeftIcon, BrandLogo, EyeIcon, EyeOffIcon } from "./Icons";

interface AuthFormProps {
  onSuccess: (auth: TokenResponse) => void;
  initialMode?: "login" | "register";
  onBack?: () => void;
}

export function AuthForm({
  onSuccess,
  initialMode = "login",
  onBack,
}: AuthFormProps) {
  const [mode, setMode] = useState<"login" | "register">(initialMode);
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (mode === "register" && password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    setLoading(true);
    try {
      const path =
        mode === "register" ? "/api/v1/auth/register" : "/api/v1/auth/login";
      const payload =
        mode === "register"
          ? {
              username: username.trim(),
              display_name: displayName.trim(),
              email: email.trim(),
              password,
            }
          : { email: email.trim(), password };

      const data = await apiFetch<TokenResponse>(path, null, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      onSuccess(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-[#09090B] px-4 py-10 text-[#FAFAFA]">
      {/* Subtle monochrome radial highlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_top,rgba(255,255,255,0.06),transparent_55%)]"
      />

      <div className="animate-panel-in relative w-full max-w-[400px]">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="mb-4 inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-zinc-400 transition hover:bg-white/[0.05] hover:text-zinc-100"
          >
            <ArrowLeftIcon className="h-3.5 w-3.5" />
            Back to home
          </button>
        )}
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3.5 flex h-11 w-11 items-center justify-center rounded-2xl bg-[#FAFAFA] text-[#09090B] shadow-sm">
            <BrandLogo className="h-5 w-5" />
          </div>
          <h1 className="text-xl font-semibold tracking-tight text-zinc-50">
            {mode === "login" ? "Sign in to Relay" : "Create your account"}
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            {mode === "login"
              ? "Fast real-time direct and group messaging."
              : "Get started in a few seconds."}
          </p>
        </div>

        <div className="rounded-2xl border border-white/[0.09] bg-[#111114] p-6 shadow-2xl">
          <div
            role="tablist"
            aria-label="Authentication mode"
            className="mb-5 grid grid-cols-2 gap-1 rounded-xl border border-white/[0.07] bg-[#0B0B0E] p-1"
          >
            {(["login", "register"] as const).map((tab) => {
              const active = mode === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setMode(tab);
                    setError("");
                  }}
                  className={`rounded-lg py-1.5 text-xs font-medium transition ${
                    active
                      ? "bg-[#1F1F24] text-zinc-50 shadow-xs"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {tab === "login" ? "Sign in" : "Create account"}
                </button>
              );
            })}
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === "register" && (
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="auth-username"
                    className="mb-1.5 block text-xs font-medium text-zinc-300"
                  >
                    Username
                  </label>
                  <input
                    id="auth-username"
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="alice"
                    className="w-full rounded-xl border border-white/[0.1] bg-[#0B0B0E] px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 transition focus:border-white/30 focus:outline-none"
                    required
                  />
                </div>
                <div>
                  <label
                    htmlFor="auth-display-name"
                    className="mb-1.5 block text-xs font-medium text-zinc-300"
                  >
                    Display name
                  </label>
                  <input
                    id="auth-display-name"
                    autoComplete="name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Alice"
                    className="w-full rounded-xl border border-white/[0.1] bg-[#0B0B0E] px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 transition focus:border-white/30 focus:outline-none"
                    required
                  />
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="mb-1.5 block text-xs font-medium text-zinc-300"
              >
                Email
              </label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className="w-full rounded-xl border border-white/[0.1] bg-[#0B0B0E] px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 transition focus:border-white/30 focus:outline-none"
                required
              />
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="mb-1.5 block text-xs font-medium text-zinc-300"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="auth-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete={
                    mode === "register" ? "new-password" : "current-password"
                  }
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="w-full rounded-xl border border-white/[0.1] bg-[#0B0B0E] py-2 pr-10 pl-3 text-sm text-zinc-100 placeholder:text-zinc-500 transition focus:border-white/30 focus:outline-none"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-zinc-500 transition hover:text-zinc-200"
                >
                  {showPassword ? (
                    <EyeOffIcon className="h-4 w-4" />
                  ) : (
                    <EyeIcon className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-red-500/25 bg-red-500/10 px-3 py-2 text-xs text-red-300"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="mt-1 w-full rounded-xl bg-[#FAFAFA] py-2.5 text-sm font-semibold text-[#09090B] transition hover:bg-zinc-200 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading
                ? "Please wait..."
                : mode === "register"
                  ? "Create account"
                  : "Sign in"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
