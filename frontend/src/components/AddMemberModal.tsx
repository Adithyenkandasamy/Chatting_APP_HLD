"use client";

import { useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import type { User } from "@/lib/types";
import { Avatar } from "./Avatar";
import { CheckIcon, SearchIcon, XIcon } from "./Icons";

interface AddMemberModalProps {
  token: string;
  groupId: string;
  groupName: string;
  onClose: () => void;
  onAdded: () => void;
}

export function AddMemberModal({
  token,
  groupId,
  groupName,
  onClose,
  onAdded,
}: AddMemberModalProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<User[]>([]);
  const [selected, setSelected] = useState<User[]>([]);
  const [searching, setSearching] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) return;
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const users = await apiFetch<User[]>(
          `/api/v1/users/search?q=${encodeURIComponent(trimmed)}`,
          token
        );
        setResults(users);
      } catch {
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [query, token]);

  function toggleUser(user: User) {
    setSelected((prev) =>
      prev.some((u) => u.id === user.id)
        ? prev.filter((u) => u.id !== user.id)
        : [...prev, user]
    );
  }

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (selected.length === 0) return;
    setError("");
    setSubmitting(true);
    try {
      await apiFetch(`/api/v1/chats/groups/${groupId}/members`, token, {
        method: "POST",
        body: JSON.stringify({ member_ids: selected.map((u) => u.id) }),
      });
      onAdded();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add members.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-member-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-panel-in w-full max-w-md rounded-2xl border border-white/[0.1] bg-[#141417] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
          <div>
            <h2
              id="add-member-title"
              className="text-sm font-semibold text-zinc-100"
            >
              Invite to #{groupName}
            </h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              Search users by username or email to add them to this group.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/[0.06] hover:text-zinc-100"
          >
            <XIcon className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleAdd} className="space-y-4 p-5">
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => {
                const val = e.target.value;
                setQuery(val);
                if (!val.trim()) setResults([]);
              }}
              placeholder="Search by username or email..."
              className="w-full rounded-xl border border-white/[0.1] bg-[#0B0B0E] py-2 pr-3 pl-9 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-white/30 focus:outline-none"
            />
          </div>

          {selected.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {selected.map((u) => (
                <span
                  key={u.id}
                  className="inline-flex items-center gap-1 rounded-full border border-white/[0.1] bg-white/[0.06] px-2.5 py-1 text-xs text-zinc-200"
                >
                  @{u.username}
                  <button
                    type="button"
                    onClick={() => toggleUser(u)}
                    aria-label={`Remove ${u.display_name}`}
                    className="text-zinc-400 hover:text-zinc-100"
                  >
                    <XIcon className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}

          {(searching || results.length > 0) && (
            <div className="max-h-48 overflow-y-auto rounded-xl border border-white/[0.08] bg-[#0B0B0E] p-1">
              {searching ? (
                <div className="px-3 py-2 text-xs text-zinc-500">
                  Searching users...
                </div>
              ) : (
                results.map((u) => {
                  const isSelected = selected.some((s) => s.id === u.id);
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => toggleUser(u)}
                      className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left transition hover:bg-white/[0.06]"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Avatar name={u.display_name} size="sm" />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-medium text-zinc-100">
                            {u.display_name}
                          </div>
                          <div className="truncate text-[11px] text-zinc-400">
                            @{u.username}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`flex h-5 w-5 items-center justify-center rounded-md border transition ${
                          isSelected
                            ? "border-zinc-100 bg-zinc-100 text-zinc-950"
                            : "border-white/15"
                        }`}
                      >
                        {isSelected && <CheckIcon className="h-3 w-3" />}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          )}

          {error && (
            <p className="rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-2 text-xs text-red-300">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-white/[0.1] px-4 py-2 text-xs font-medium text-zinc-300 transition hover:bg-white/[0.06] hover:text-zinc-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || selected.length === 0}
              className="rounded-xl bg-[#FAFAFA] px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-zinc-200 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting
                ? "Inviting..."
                : `Add ${selected.length > 0 ? `(${selected.length})` : "members"}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
