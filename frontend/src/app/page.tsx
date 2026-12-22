"use client";

import { useEffect, useState } from "react";
import { AuthForm } from "@/components/AuthForm";
import { ChatApp } from "@/components/ChatApp";
import { BrandLogo } from "@/components/Icons";
import { LandingPage } from "@/components/LandingPage";
import { apiFetch } from "@/lib/api";
import type { TokenResponse, User } from "@/lib/types";

export default function HomePage() {
  const [token, setToken] = useState<string | null>(null);
  const [me, setMe] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);
  const [authView, setAuthView] = useState<"landing" | "login" | "register">(
    "landing"
  );

  useEffect(() => {
    let cancelled = false;
    const saved = localStorage.getItem("access_token");
    if (!saved) {
      queueMicrotask(() => {
        if (!cancelled) setChecking(false);
      });
      return () => {
        cancelled = true;
      };
    }

    apiFetch<User>("/api/v1/auth/me", saved)
      .then((user) => {
        if (!cancelled) {
          setToken(saved);
          setMe(user);
        }
      })
      .catch(() => {
        localStorage.removeItem("access_token");
        localStorage.removeItem("refresh_token");
      })
      .finally(() => {
        if (!cancelled) setChecking(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  function handleAuthSuccess(auth: TokenResponse) {
    localStorage.setItem("access_token", auth.access_token);
    localStorage.setItem("refresh_token", auth.refresh_token);
    setToken(auth.access_token);
    setMe(auth.user);
  }

  async function handleLogout() {
    const refresh = localStorage.getItem("refresh_token");
    if (token && refresh) {
      await apiFetch("/api/v1/auth/logout", token, {
        method: "POST",
        body: JSON.stringify({ refresh_token: refresh }),
      }).catch(() => {});
    }
    localStorage.removeItem("access_token");
    localStorage.removeItem("refresh_token");
    setToken(null);
    setMe(null);
    setAuthView("landing");
  }

  if (checking) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#09090B]">
        <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#FAFAFA] text-[#09090B]">
          <BrandLogo className="h-5 w-5" />
        </div>
        <p className="text-xs text-zinc-400">Loading workspace...</p>
      </div>
    );
  }

  if (!token || !me) {
    if (authView === "landing") {
      return <LandingPage onGetStarted={(mode) => setAuthView(mode)} />;
    }
    return (
      <AuthForm
        initialMode={authView}
        onBack={() => setAuthView("landing")}
        onSuccess={handleAuthSuccess}
      />
    );
  }

  return <ChatApp me={me} token={token} onLogout={handleLogout} />;
}
