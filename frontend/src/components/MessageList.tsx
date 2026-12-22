"use client";

import { useEffect, useRef, useState } from "react";
import {
  formatDateDivider,
  formatMessageTime,
  isSameCalendarDay,
} from "@/lib/format";
import type { ActiveChat, Message, User } from "@/lib/types";
import {
  CheckIcon,
  DoubleCheckIcon,
  MessageSquareIcon,
  PencilIcon,
  TrashIcon,
  XIcon,
} from "./Icons";

interface MessageListProps {
  me: User;
  activeChat: ActiveChat | null;
  messages: Message[];
  loading: boolean;
  isTyping: boolean;
  recipientOnline?: boolean;
  senderNames: Record<string, string>;
  onEditMessage: (messageId: string, content: string) => Promise<void>;
  onDeleteMessage: (messageId: string) => Promise<void>;
  onOpenCreateGroup: () => void;
}

export function MessageList({
  me,
  activeChat,
  messages,
  loading,
  isTyping,
  recipientOnline = false,
  senderNames,
  onEditMessage,
  onDeleteMessage,
  onOpenCreateGroup,
}: MessageListProps) {
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, isTyping, activeChat?.id]);

  function startEdit(msg: Message) {
    setEditingId(msg.id);
    setEditingText(msg.content);
  }

  async function saveEdit(msgId: string) {
    const trimmed = editingText.trim();
    if (!trimmed) return;
    setSavingEdit(true);
    try {
      await onEditMessage(msgId, trimmed);
      setEditingId(null);
      setEditingText("");
    } finally {
      setSavingEdit(false);
    }
  }

  if (!activeChat) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-white/[0.08] bg-white/[0.03] text-zinc-300">
          <MessageSquareIcon className="h-5 w-5" />
        </div>
        <h2 className="text-base font-semibold tracking-tight text-zinc-100">
          No conversation selected
        </h2>
        <p className="mt-1.5 max-w-xs text-sm text-zinc-400">
          Pick a direct chat or group from the sidebar, search for a teammate,
          or create a new group.
        </p>
        <button
          type="button"
          onClick={onOpenCreateGroup}
          className="mt-5 rounded-xl border border-white/[0.12] bg-white/[0.05] px-4 py-2 text-xs font-medium text-zinc-100 transition hover:bg-white/[0.1]"
        >
          Create a group
        </button>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex flex-1 flex-col justify-end gap-3 p-6" aria-busy="true">
        <div className="h-10 w-52 animate-pulse rounded-2xl bg-white/[0.05]" />
        <div className="h-12 w-64 animate-pulse self-end rounded-2xl bg-white/[0.09]" />
        <div className="h-10 w-44 animate-pulse rounded-2xl bg-white/[0.05]" />
        <div className="h-16 w-72 animate-pulse self-end rounded-2xl bg-white/[0.09]" />
      </div>
    );
  }

  if (messages.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl border border-white/[0.08] bg-white/[0.03] text-zinc-400">
          <MessageSquareIcon className="h-5 w-5" />
        </div>
        <h3 className="text-sm font-semibold text-zinc-200">
          {activeChat.type === "group"
            ? `Welcome to #${activeChat.title}`
            : `Start chatting with ${activeChat.title}`}
        </h3>
        <p className="mt-1 text-xs text-zinc-400">
          Send a message below to get the conversation going.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col overflow-y-auto px-4 py-5 sm:px-6">
      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col">
        {messages.map((m, idx) => {
          const prev = idx > 0 ? messages[idx - 1] : null;
          const showDateDivider =
            !prev || !isSameCalendarDay(prev.created_at, m.created_at);
          const isMine = m.sender_id === me.id;
          const groupedWithPrev =
            !showDateDivider &&
            prev !== null &&
            prev.sender_id === m.sender_id &&
            new Date(m.created_at).getTime() -
              new Date(prev.created_at).getTime() <
              5 * 60 * 1000;

          const showGroupSender =
            activeChat.type === "group" && !isMine && !groupedWithPrev;
          const isEditing = editingId === m.id;
          const isDeleted = Boolean(m.deleted_at);

          return (
            <div key={m.id} className={groupedWithPrev ? "mt-1" : "mt-3.5"}>
              {showDateDivider && (
                <div className="my-4 flex items-center justify-center">
                  <span className="rounded-full border border-white/[0.08] bg-[#141417] px-3 py-1 text-[11px] font-medium text-zinc-400">
                    {formatDateDivider(m.created_at)}
                  </span>
                </div>
              )}

              <div
                className={`group animate-msg-in flex items-end gap-2 ${
                  isMine ? "justify-end" : "justify-start"
                }`}
              >
                {/* Hover actions for own messages */}
                {isMine && !isDeleted && !isEditing && (
                  <div className="flex items-center gap-0.5 opacity-0 transition group-focus-within:opacity-100 group-hover:opacity-100">
                    <button
                      type="button"
                      onClick={() => startEdit(m)}
                      title="Edit message"
                      aria-label="Edit message"
                      className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/[0.08] hover:text-zinc-100"
                    >
                      <PencilIcon className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteMessage(m.id)}
                      title="Delete message"
                      aria-label="Delete message"
                      className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-red-500/15 hover:text-red-400"
                    >
                      <TrashIcon className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                <div
                  className={`flex max-w-[78%] flex-col sm:max-w-[68%] ${
                    isMine ? "items-end" : "items-start"
                  }`}
                >
                  {showGroupSender && (
                    <span className="mb-1 ml-1 text-[11px] font-medium text-zinc-400">
                      {senderNames[m.sender_id] || "Member"}
                    </span>
                  )}

                  {isEditing ? (
                    <div className="w-full min-w-[240px] rounded-2xl border border-white/20 bg-[#18181B] p-2">
                      <input
                        autoFocus
                        value={editingText}
                        onChange={(e) => setEditingText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") saveEdit(m.id);
                          if (e.key === "Escape") setEditingId(null);
                        }}
                        className="w-full rounded-lg bg-[#0B0B0E] px-2.5 py-1.5 text-sm text-zinc-100 focus:outline-none"
                      />
                      <div className="mt-1.5 flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-200"
                        >
                          <XIcon className="h-3 w-3" />
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={savingEdit || !editingText.trim()}
                          onClick={() => saveEdit(m.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#FAFAFA] px-2.5 py-1 text-[11px] font-semibold text-zinc-950 hover:bg-zinc-200 disabled:opacity-50"
                        >
                          <CheckIcon className="h-3 w-3" />
                          Save
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div
                      className={`rounded-2xl px-3.5 py-2 text-[14px] leading-relaxed ${
                        isDeleted
                          ? "border border-white/[0.08] bg-transparent text-zinc-500 italic"
                          : isMine
                            ? "rounded-br-md bg-[#FAFAFA] text-[#09090B]"
                            : "rounded-bl-md border border-white/[0.08] bg-[#18181B] text-zinc-100"
                      }`}
                    >
                      <p className="whitespace-pre-wrap break-words">
                        {isDeleted ? "Message deleted" : m.content}
                      </p>
                      <div
                        className={`mt-1 flex items-center justify-end gap-1 text-[10px] tabular-nums ${
                          isDeleted
                            ? "text-zinc-500"
                            : isMine
                              ? "text-zinc-600"
                              : "text-zinc-400"
                        }`}
                      >
                        {m.edited_at && !isDeleted && <span>edited</span>}
                        <span>{formatMessageTime(m.created_at)}</span>
                        {isMine && !isDeleted && (
                          <span
                            aria-label={
                              m.status === "read"
                                ? "Read"
                                : m.status === "delivered" || recipientOnline
                                  ? "Delivered"
                                  : "Sent"
                            }
                            className="inline-flex items-center"
                          >
                            {m.status === "read" ? (
                              <DoubleCheckIcon className="h-3.5 w-3.5 text-sky-600" />
                            ) : m.status === "delivered" || recipientOnline ? (
                              <DoubleCheckIcon className="h-3.5 w-3.5 text-zinc-500" />
                            ) : (
                              <CheckIcon className="h-3 w-3 text-zinc-500" />
                            )}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}

        {isTyping && (
          <div className="mt-3 flex items-center gap-2">
            <div className="inline-flex items-center gap-1 rounded-2xl rounded-bl-md border border-white/[0.08] bg-[#18181B] px-3.5 py-2.5">
              <span className="typing-dot h-1.5 w-1.5 rounded-full bg-zinc-400" />
              <span className="typing-dot h-1.5 w-1.5 rounded-full bg-zinc-400" />
              <span className="typing-dot h-1.5 w-1.5 rounded-full bg-zinc-400" />
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>
    </div>
  );
}
