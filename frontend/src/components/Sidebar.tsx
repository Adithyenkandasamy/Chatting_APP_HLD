"use client";

import { useState } from "react";
import { formatRelativeTime } from "@/lib/format";
import type {
  ActiveChat,
  ConnectionState,
  DirectChat,
  Group,
  User,
} from "@/lib/types";
import { Avatar } from "./Avatar";
import {
  BrandLogo,
  LogoutIcon,
  MessageSquareIcon,
  PlusIcon,
  SearchIcon,
  UsersIcon,
  XIcon,
} from "./Icons";

interface SidebarProps {
  me: User;
  connectionState: ConnectionState;
  directChats: DirectChat[];
  groups: Group[];
  activeChat: ActiveChat | null;
  loadingChats: boolean;
  presenceMap: Record<string, "online" | "offline">;
  searchQuery: string;
  searchResults: User[];
  searching: boolean;
  onSearchChange: (q: string) => void;
  onClearSearch: () => void;
  onStartDirectChat: (user: User) => void;
  onSelectChat: (chat: ActiveChat) => void;
  onOpenCreateGroup: () => void;
  onLogout: () => void;
}

type FilterTab = "all" | "direct" | "groups";

export function Sidebar({
  me,
  connectionState,
  directChats,
  groups,
  activeChat,
  loadingChats,
  presenceMap,
  searchQuery,
  searchResults,
  searching,
  onSearchChange,
  onClearSearch,
  onStartDirectChat,
  onSelectChat,
  onOpenCreateGroup,
  onLogout,
}: SidebarProps) {
  const [tab, setTab] = useState<FilterTab>("all");

  const directUnread = directChats.reduce((acc, c) => acc + c.unread_count, 0);
  const groupUnread = groups.reduce((acc, g) => acc + g.unread_count, 0);

  const showDirect = tab === "all" || tab === "direct";
  const showGroups = tab === "all" || tab === "groups";

  const statusColor =
    connectionState === "connected"
      ? "bg-emerald-500"
      : connectionState === "connecting"
        ? "bg-amber-500"
        : "bg-red-500";

  const statusLabel =
    connectionState === "connected"
      ? "Live"
      : connectionState === "connecting"
        ? "Connecting"
        : "Offline";

  return (
    <aside className="flex h-full flex-col border-r border-white/[0.08] bg-[#111114]">
      {/* Brand + New Group */}
      <div className="flex h-14 items-center justify-between border-b border-white/[0.08] px-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#FAFAFA] text-[#09090B]">
            <BrandLogo className="h-4 w-4" />
          </div>
          <span className="text-sm font-semibold tracking-tight text-zinc-100">
            Relay
          </span>
        </div>
        <button
          type="button"
          onClick={onOpenCreateGroup}
          title="New group"
          aria-label="Create new group"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03] text-zinc-300 transition hover:bg-white/[0.08] hover:text-zinc-100"
        >
          <PlusIcon className="h-4 w-4" />
        </button>
      </div>

      {/* Search */}
      <div className="relative px-3 pt-3 pb-2">
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Find people by name or email..."
            aria-label="Search users"
            className="w-full rounded-xl border border-white/[0.08] bg-[#0B0B0E] py-2 pr-8 pl-9 text-xs text-zinc-100 placeholder:text-zinc-500 transition focus:border-white/25 focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={onClearSearch}
              aria-label="Clear search"
              className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-0.5 text-zinc-500 hover:text-zinc-200"
            >
              <XIcon className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Instant search popover */}
        {(searching || (searchQuery.trim().length > 0 && searchResults.length >= 0)) &&
          searchQuery.trim().length > 0 && (
            <div className="animate-panel-in absolute right-3 left-3 z-20 mt-1.5 max-h-60 overflow-y-auto rounded-xl border border-white/[0.1] bg-[#18181B] p-1.5 shadow-2xl">
              {searching ? (
                <div className="px-2.5 py-2 text-xs text-zinc-400">
                  Searching...
                </div>
              ) : searchResults.length === 0 ? (
                <div className="px-2.5 py-2 text-xs text-zinc-400">
                  No users found for &ldquo;{searchQuery.trim()}&rdquo;
                </div>
              ) : (
                searchResults.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => onStartDirectChat(u)}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left transition hover:bg-white/[0.06]"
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
                    <span className="ml-2 shrink-0 rounded-md bg-white/[0.08] px-2 py-0.5 text-[11px] font-medium text-zinc-200">
                      Message
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
      </div>

      {/* Filter Tabs */}
      <div className="px-3 pb-2">
        <div className="grid grid-cols-3 gap-1 rounded-xl border border-white/[0.06] bg-[#0B0B0E] p-1">
          {(
            [
              { id: "all", label: "All", count: directUnread + groupUnread },
              { id: "direct", label: "Direct", count: directUnread },
              { id: "groups", label: "Groups", count: groupUnread },
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-[11px] font-medium transition ${
                  active
                    ? "bg-[#1F1F24] text-zinc-100 shadow-xs"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <span>{item.label}</span>
                {item.count > 0 && (
                  <span
                    className={`rounded-full px-1.5 text-[10px] font-semibold tabular-nums ${
                      active
                        ? "bg-zinc-100 text-zinc-950"
                        : "bg-white/[0.08] text-zinc-300"
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Chat List */}
      <div className="flex-1 overflow-y-auto px-2 py-1">
        {loadingChats ? (
          <div className="space-y-1.5 px-1 pt-1" aria-busy="true">
            {Array.from({ length: 5 }).map((_, i) => (
              <div
                key={i}
                className="flex items-center gap-3 rounded-xl px-2.5 py-2.5"
              >
                <div className="h-9 w-9 shrink-0 animate-pulse rounded-xl bg-white/[0.06]" />
                <div className="flex-1 space-y-2">
                  <div className="h-3 w-24 animate-pulse rounded bg-white/[0.06]" />
                  <div className="h-2.5 w-36 animate-pulse rounded bg-white/[0.04]" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <>
            {showDirect && (
              <div className="mb-3">
                <div className="flex items-center justify-between px-2.5 py-1.5 text-[11px] font-medium tracking-wider text-zinc-400 uppercase">
                  <span className="inline-flex items-center gap-1.5">
                    <MessageSquareIcon className="h-3 w-3" />
                    Direct
                  </span>
                  <span className="tabular-nums text-zinc-500">
                    {directChats.length}
                  </span>
                </div>
                {directChats.length === 0 ? (
                  <p className="px-2.5 py-2 text-xs text-zinc-500">
                    No direct chats yet. Search above to start one.
                  </p>
                ) : (
                  <div className="space-y-0.5">
                    {directChats.map((c) => {
                      const isActive = activeChat?.id === c.id;
                      const preview = c.last_message
                        ? c.last_message.deleted_at
                          ? "Message deleted"
                          : c.last_message.content
                        : "Start a conversation";
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() =>
                            onSelectChat({
                              type: "direct",
                              id: c.id,
                              title: c.participant.display_name,
                              subtitle: `@${c.participant.username}`,
                              otherUserId: c.participant.id,
                            })
                          }
                          className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition ${
                            isActive
                              ? "bg-white/[0.09] text-zinc-50"
                              : "text-zinc-200 hover:bg-white/[0.04]"
                          }`}
                        >
                          <Avatar
                            name={c.participant.display_name}
                            status={presenceMap[c.participant.id]}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="truncate text-[13px] font-medium">
                                {c.participant.display_name}
                              </span>
                              <span className="shrink-0 text-[10px] tabular-nums text-zinc-400">
                                {formatRelativeTime(
                                  c.last_message_at || c.last_message?.created_at
                                )}
                              </span>
                            </div>
                            <div className="mt-0.5 flex items-center justify-between gap-2">
                              <span className="truncate text-xs text-zinc-400">
                                {preview}
                              </span>
                              {c.unread_count > 0 && (
                                <span className="shrink-0 rounded-full bg-[#FAFAFA] px-1.5 py-0.5 text-[10px] font-semibold leading-none tabular-nums text-zinc-950">
                                  {c.unread_count}
                                </span>
                              )}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {showGroups && (
              <div>
                <div className="flex items-center justify-between px-2.5 py-1.5 text-[11px] font-medium tracking-wider text-zinc-400 uppercase">
                  <span className="inline-flex items-center gap-1.5">
                    <UsersIcon className="h-3 w-3" />
                    Groups
                  </span>
                  <span className="tabular-nums text-zinc-500">
                    {groups.length}
                  </span>
                </div>
                {groups.length === 0 ? (
                  <button
                    type="button"
                    onClick={onOpenCreateGroup}
                    className="mx-1 mt-0.5 flex w-[calc(100%-0.5rem)] items-center gap-2 rounded-xl border border-dashed border-white/[0.1] px-3 py-2.5 text-xs text-zinc-400 transition hover:border-white/20 hover:bg-white/[0.03] hover:text-zinc-200"
                  >
                    <PlusIcon className="h-3.5 w-3.5" />
                    Create your first group
                  </button>
                ) : (
                  <div className="space-y-0.5">
                    {groups.map((g) => {
                      const isActive = activeChat?.id === g.id;
                      const preview = g.last_message
                        ? g.last_message.deleted_at
                          ? "Message deleted"
                          : g.last_message.content
                        : `${g.member_count} ${g.member_count === 1 ? "member" : "members"}`;
                      return (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() =>
                            onSelectChat({
                              type: "group",
                              id: g.id,
                              title: g.name,
                              subtitle: g.description || `${g.member_count} members`,
                              memberCount: g.member_count,
                            })
                          }
                          className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition ${
                            isActive
                              ? "bg-white/[0.09] text-zinc-50"
                              : "text-zinc-200 hover:bg-white/[0.04]"
                          }`}
                        >
                          <Avatar name={g.name} isGroup />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="truncate text-[13px] font-medium">
                                {g.name}
                              </span>
                              <span className="shrink-0 text-[10px] tabular-nums text-zinc-400">
                                {formatRelativeTime(
                                  g.last_message_at || g.last_message?.created_at
                                )}
                              </span>
                            </div>
                            <div className="mt-0.5 flex items-center justify-between gap-2">
                              <span className="truncate text-xs text-zinc-400">
                                {preview}
                              </span>
                              {g.unread_count > 0 && (
                                <span className="shrink-0 rounded-full bg-[#FAFAFA] px-1.5 py-0.5 text-[10px] font-semibold leading-none tabular-nums text-zinc-950">
                                  {g.unread_count}
                                </span>
                              )}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* Current User Footer */}
      <div className="flex items-center justify-between gap-2 border-t border-white/[0.08] bg-[#0D0D10] px-3 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <Avatar
            name={me.display_name}
            size="sm"
            status={connectionState === "connected" ? "online" : "offline"}
          />
          <div className="min-w-0">
            <div className="truncate text-xs font-semibold text-zinc-100">
              {me.display_name}
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
              <span className={`inline-block h-1.5 w-1.5 rounded-full ${statusColor}`} />
              <span>{statusLabel}</span>
              <span className="text-zinc-600">/</span>
              <span className="truncate">@{me.username}</span>
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onLogout}
          title="Sign out"
          aria-label="Sign out"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-white/[0.06] hover:text-zinc-100"
        >
          <LogoutIcon className="h-4 w-4" />
        </button>
      </div>
    </aside>
  );
}
