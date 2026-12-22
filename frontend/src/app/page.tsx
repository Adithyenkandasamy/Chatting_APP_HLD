"use client";

import { useEffect, useState } from "react";
import { AuthForm } from "@/components/AuthForm";
import { ChatApp } from "@/components/ChatApp";
import { apiFetch } from "@/lib/api";
import type { TokenResponse, User } from "@/lib/types";

export default function HomePage() {
  const [token, setToken] = useState<string | null>(null);
  const [me, setMe] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    const saved = localStorage.getItem("access_token");
    if (!saved) {
      setChecking(false);
      return;
    }

    apiFetch<User>("/api/v1/auth/me", saved)
      .then((user) => {
        setToken(saved);
        setMe(user);
      })
      .catch(() => {
        localStorage.removeItem("access_token");
        localStorage.removeItem("refresh_token");
      })
      .finally(() => setChecking(false));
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
  }

  if (checking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-sm text-slate-400">
        Loading...
      </div>
    );
  }

  if (!token || !me) {
    return <AuthForm onSuccess={handleAuthSuccess} />;
  }

  return <ChatApp me={me} token={token} onLogout={handleLogout} />;
}
