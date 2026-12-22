"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch, getWsUrl } from "@/lib/api";
import type {
  ActiveChat,
  DirectChat,
  Group,
  Message,
  Presence,
  User,
} from "@/lib/types";

interface ChatAppProps {
  me: User;
  token: string;
  onLogout: () => void;
}

export function ChatApp({ me, token, onLogout }: ChatAppProps) {
  const [directChats, setDirectChats] = useState<DirectChat[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [activeChat, setActiveChat] = useState<ActiveChat | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [presenceLabel, setPresenceLabel] = useState("");
  const [wsConnected, setWsConnected] = useState(false);
  const [typingText, setTypingText] = useState("");
  const [notifCount, setNotifCount] = useState(0);

  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<User[]>([]);
  const [draft, setDraft] = useState("");

  const wsRef = useRef<WebSocket | null>(null);
  const activeChatRef = useRef<ActiveChat | null>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    activeChatRef.current = activeChat;
  }, [activeChat]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const loadChats = useCallback(async () => {
    const [directRes, groupRes] = await Promise.all([
      apiFetch<{ items: DirectChat[] }>("/api/v1/chats/direct", token),
      apiFetch<{ items: Group[] }>("/api/v1/chats/groups", token),
    ]);
    setDirectChats(directRes.items || []);
    setGroups(groupRes.items || []);
  }, [token]);

  const loadNotifCount = useCallback(async () => {
    try {
      const res = await apiFetch<{ unread_count: number }>(
        "/api/v1/notifications/unread-count",
        token
      );
      setNotifCount(res.unread_count);
    } catch {
      // Ignore notification fetch error during initial load
    }
  }, [token]);

  useEffect(() => {
    loadChats();
    loadNotifCount();
  }, [loadChats, loadNotifCount]);

  // WebSocket lifecycle
  useEffect(() => {
    const ws = new WebSocket(getWsUrl(token));
    wsRef.current = ws;

    let pingInterval: ReturnType<typeof setInterval> | null = null;

    ws.onopen = () => {
      setWsConnected(true);
      pingInterval = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ event: "ping" }));
        }
      }, 25000);
    };

    ws.onclose = () => {
      setWsConnected(false);
      if (pingInterval) clearInterval(pingInterval);
    };

    ws.onmessage = (evt) => {
      const frame = JSON.parse(evt.data);
      const current = activeChatRef.current;

      if (frame.event === "message.new") {
        const msg = frame.data as Message;
        if (current && current.id === msg.chat_id) {
          setMessages((prev) =>
            prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]
          );
          ws.send(
            JSON.stringify({
              event: "message.read",
              data: {
                chat_type: msg.chat_type,
                chat_id: msg.chat_id,
                last_read_message_id: msg.id,
              },
            })
          );
        }
        loadChats();
      } else if (frame.event === "message.ack") {
        const d = frame.data as {
          client_message_id: string;
          message_id: string;
          status: string;
        };
        setMessages((prev) =>
          prev.map((m) =>
            m.client_message_id === d.client_message_id
              ? { ...m, id: d.message_id, status: d.status }
              : m
          )
        );
        loadChats();
      } else if (frame.event === "typing.update") {
        const d = frame.data as { chat_id: string; is_typing: boolean };
        if (current && current.id === d.chat_id) {
          setTypingText(d.is_typing ? "Typing..." : "");
        }
      } else if (frame.event === "message.receipt") {
        const d = frame.data as {
          chat_id: string;
          message_id: string;
          status: string;
        };
        if (current && current.id === d.chat_id) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === d.message_id ? { ...m, status: d.status } : m
            )
          );
        }
      }
    };

    return () => {
      if (pingInterval) clearInterval(pingInterval);
      ws.close();
    };
  }, [token, loadChats]);

  async function openChat(chat: ActiveChat) {
    setActiveChat(chat);
    setTypingText("");
    setPresenceLabel(chat.type === "group" ? "Group chat" : "Checking status...");

    if (chat.type === "direct" && chat.otherUserId) {
      apiFetch<Presence>(`/api/v1/users/${chat.otherUserId}/presence`, token)
        .then((p) =>
          setPresenceLabel(p.status === "online" ? "Online" : "Offline")
        )
        .catch(() => setPresenceLabel("Offline"));
    }

    const base =
      chat.type === "direct"
        ? `/api/v1/chats/direct/${chat.id}`
        : `/api/v1/chats/groups/${chat.id}`;
    const res = await apiFetch<{ items: Message[] }>(`${base}/messages`, token);
    const ordered = [...(res.items || [])].reverse();
    setMessages(ordered);

    if (ordered.length > 0) {
      const last = ordered[ordered.length - 1];
      await apiFetch(`${base}/read`, token, {
        method: "POST",
        body: JSON.stringify({ last_read_message_id: last.id }),
      }).catch(() => {});
      loadChats();
    }
  }

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!activeChat) return;
    const text = draft.trim();
    if (!text) return;
    setDraft("");

    const cid = crypto.randomUUID();
    const ws = wsRef.current;

    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(
        JSON.stringify({
          event: "message.send",
          data: {
            client_message_id: cid,
            chat_type: activeChat.type,
            chat_id: activeChat.id,
            content: text,
          },
        })
      );
      setMessages((prev) => [
        ...prev,
        {
          id: cid,
          chat_type: activeChat.type,
          chat_id: activeChat.id,
          sender_id: me.id,
          client_message_id: cid,
          type: "text",
          content: text,
          status: "sent",
          created_at: new Date().toISOString(),
        },
      ]);
    } else {
      const base =
        activeChat.type === "direct"
          ? `/api/v1/chats/direct/${activeChat.id}/messages`
          : `/api/v1/chats/groups/${activeChat.id}/messages`;
      const saved = await apiFetch<Message>(base, token, {
        method: "POST",
        body: JSON.stringify({ client_message_id: cid, content: text }),
      });
      setMessages((prev) => [...prev, saved]);
      loadChats();
    }
  }

  function handleDraftChange(value: string) {
    setDraft(value);
    const ws = wsRef.current;
    if (!activeChat || !ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(
      JSON.stringify({
        event: "typing.start",
        data: { chat_type: activeChat.type, chat_id: activeChat.id },
      })
    );
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            event: "typing.stop",
            data: { chat_type: activeChat.type, chat_id: activeChat.id },
          })
        );
      }
    }, 1500);
  }

  async function handleSearch() {
    const q = searchQuery.trim();
    if (!q) return;
    const users = await apiFetch<User[]>(
      `/api/v1/users/search?q=${encodeURIComponent(q)}`,
      token
    );
    setSearchResults(users);
  }

  async function startDirectChat(user: User) {
    const chat = await apiFetch<DirectChat>("/api/v1/chats/direct", token, {
      method: "POST",
      body: JSON.stringify({ recipient_id: user.id }),
    });
    setSearchResults([]);
    setSearchQuery("");
    await loadChats();
    openChat({
      type: "direct",
      id: chat.id,
      title: user.display_name,
      otherUserId: user.id,
    });
  }

  async function handleCreateGroup() {
    const name = window.prompt("Group name:");
    if (!name || !name.trim()) return;
    const group = await apiFetch<Group>("/api/v1/chats/groups", token, {
      method: "POST",
      body: JSON.stringify({ name: name.trim(), member_ids: [] }),
    });
    await loadChats();
    openChat({ type: "group", id: group.id, title: `# ${group.name}` });
  }

  return (
    <div className="grid h-screen grid-cols-[300px_1fr] bg-slate-950 text-slate-100">
      {/* Sidebar */}
      <aside className="flex flex-col overflow-hidden border-r border-slate-800 bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-800 p-3.5">
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold">
              {me.display_name} (@{me.username})
            </div>
            <div className="flex items-center gap-1.5 text-xs text-slate-400">
              <span
                className={`inline-block h-2 w-2 rounded-full ${
                  wsConnected ? "bg-emerald-500" : "bg-red-500"
                }`}
              />
              {wsConnected ? "Connected" : "Disconnected"}
            </div>
          </div>
          <button
            onClick={onLogout}
            className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs hover:bg-slate-700"
          >
            Logout
          </button>
        </div>

        <div className="flex flex-col gap-2 border-b border-slate-800 p-3">
          <div className="flex gap-1.5">
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSearch()}
              placeholder="Search users..."
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm focus:border-blue-500 focus:outline-none"
            />
            <button
              onClick={handleSearch}
              className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium hover:bg-slate-700"
            >
              Find
            </button>
          </div>

          {searchResults.length > 0 && (
            <div className="flex flex-col gap-1">
              {searchResults.map((u) => (
                <div
                  key={u.id}
                  className="flex items-center justify-between rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs"
                >
                  <span className="truncate">
                    {u.display_name} (@{u.username})
                  </span>
                  <button
                    onClick={() => startDirectChat(u)}
                    className="ml-2 rounded bg-blue-600 px-2 py-0.5 text-xs hover:bg-blue-500"
                  >
                    Chat
                  </button>
                </div>
              ))}
            </div>
          )}

          <button
            onClick={handleCreateGroup}
            className="w-full rounded-lg border border-slate-700 bg-slate-800 py-1.5 text-xs font-medium hover:bg-slate-700"
          >
            + New Group
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2">
          <div className="px-2 py-1 text-[11px] font-medium uppercase tracking-wider text-slate-400">
            Direct Chats
          </div>
          {directChats.map((c) => (
            <button
              key={c.id}
              onClick={() =>
                openChat({
                  type: "direct",
                  id: c.id,
                  title: c.participant.display_name,
                  otherUserId: c.participant.id,
                })
              }
              className={`mb-1 flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left transition ${
                activeChat?.id === c.id
                  ? "bg-blue-600 text-white"
                  : "hover:bg-slate-800"
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">
                  {c.participant.display_name}
                </div>
                <div
                  className={`truncate text-xs ${
                    activeChat?.id === c.id ? "text-blue-100" : "text-slate-400"
                  }`}
                >
                  {c.last_message?.content || "No messages yet"}
                </div>
              </div>
              {c.unread_count > 0 && (
                <span className="ml-2 rounded-full bg-blue-500 px-2 py-0.5 text-[11px] font-semibold text-white">
                  {c.unread_count}
                </span>
              )}
            </button>
          ))}

          <div className="mt-3 px-2 py-1 text-[11px] font-medium uppercase tracking-wider text-slate-400">
            Groups
          </div>
          {groups.map((g) => (
            <button
              key={g.id}
              onClick={() =>
                openChat({ type: "group", id: g.id, title: `# ${g.name}` })
              }
              className={`mb-1 flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left transition ${
                activeChat?.id === g.id
                  ? "bg-blue-600 text-white"
                  : "hover:bg-slate-800"
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium"># {g.name}</div>
                <div
                  className={`truncate text-xs ${
                    activeChat?.id === g.id ? "text-blue-100" : "text-slate-400"
                  }`}
                >
                  {g.last_message?.content || `${g.member_count} members`}
                </div>
              </div>
              {g.unread_count > 0 && (
                <span className="ml-2 rounded-full bg-blue-500 px-2 py-0.5 text-[11px] font-semibold text-white">
                  {g.unread_count}
                </span>
              )}
            </button>
          ))}
        </div>
      </aside>

      {/* Main chat pane */}
      <main className="flex h-screen flex-col">
        <header className="flex min-h-[60px] items-center justify-between border-b border-slate-800 bg-slate-900 px-5">
          <div>
            <div className="font-semibold">
              {activeChat ? activeChat.title : "Select a chat"}
            </div>
            <div className="text-xs text-slate-400">
              {activeChat
                ? presenceLabel
                : "Pick a direct chat or group from the left"}
            </div>
          </div>
          <div className="text-xs text-slate-400">
            Notifications: {notifCount} unread
          </div>
        </header>

        <div className="flex flex-1 flex-col gap-2.5 overflow-y-auto p-5">
          {!activeChat ? (
            <div className="m-auto text-sm text-slate-500">
              No conversation selected.
            </div>
          ) : messages.length === 0 ? (
            <div className="m-auto text-sm text-slate-500">Say hi!</div>
          ) : (
            messages.map((m) => {
              const mine = m.sender_id === me.id;
              return (
                <div
                  key={m.id}
                  className={`max-w-[68%] rounded-xl px-3.5 py-2 text-sm leading-relaxed ${
                    mine
                      ? "self-end bg-blue-600 text-white"
                      : "self-start bg-slate-800 text-slate-100"
                  }`}
                >
                  <div className="break-words">
                    {m.deleted_at ? "Message deleted" : m.content}
                  </div>
                  <div
                    className={`mt-1 text-right text-[11px] ${
                      mine ? "text-blue-100" : "text-slate-400"
                    }`}
                  >
                    {new Date(m.created_at).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}{" "}
                    {mine && (m.status === "read" ? "✓✓" : "✓")}
                  </div>
                </div>
              );
            })
          )}
          <div ref={bottomRef} />
        </div>

        <div className="min-h-[18px] px-5 pb-1 text-xs text-slate-400">
          {typingText}
        </div>

        <form
          onSubmit={handleSend}
          className="flex gap-2.5 border-t border-slate-800 bg-slate-900 p-3.5"
        >
          <input
            value={draft}
            onChange={(e) => handleDraftChange(e.target.value)}
            disabled={!activeChat}
            placeholder="Type a message..."
            className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm focus:border-blue-500 focus:outline-none disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={!activeChat}
            className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50"
          >
            Send
          </button>
        </form>
      </main>
    </div>
  );
}
