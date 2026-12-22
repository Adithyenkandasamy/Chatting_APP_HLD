"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch, getWsUrl } from "@/lib/api";
import type {
  ActiveChat,
  ConnectionState,
  DirectChat,
  Group,
  GroupDetail,
  Message,
  NotificationItem,
  Presence,
  User,
} from "@/lib/types";
import { AddMemberModal } from "./AddMemberModal";
import { Avatar } from "./Avatar";
import { Composer } from "./Composer";
import { CreateGroupModal } from "./CreateGroupModal";
import { ArrowLeftIcon, BellIcon, UsersIcon, XIcon } from "./Icons";
import { MessageList } from "./MessageList";
import { NotificationsDrawer } from "./NotificationsDrawer";
import { Sidebar } from "./Sidebar";

interface ChatAppProps {
  me: User;
  token: string;
  onLogout: () => void;
}

export function ChatApp({ me, token, onLogout }: ChatAppProps) {
  const [directChats, setDirectChats] = useState<DirectChat[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [loadingChats, setLoadingChats] = useState(true);

  const [activeChat, setActiveChat] = useState<ActiveChat | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [senderNames, setSenderNames] = useState<Record<string, string>>({});

  const [presenceMap, setPresenceMap] = useState<
    Record<string, "online" | "offline">
  >({});
  const [connectionState, setConnectionState] =
    useState<ConnectionState>("connecting");
  const [typingChatId, setTypingChatId] = useState<string | null>(null);

  const [notifCount, setNotifCount] = useState(0);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loadingNotifs, setLoadingNotifs] = useState(false);

  const [createGroupOpen, setCreateGroupOpen] = useState(false);
  const [addMemberOpen, setAddMemberOpen] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<User[]>([]);
  const [searching, setSearching] = useState(false);

  const [draft, setDraft] = useState("");
  const [errorBanner, setErrorBanner] = useState("");

  const wsRef = useRef<WebSocket | null>(null);
  const activeChatRef = useRef<ActiveChat | null>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const remoteTypingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const directChatsRef = useRef<DirectChat[]>([]);
  const groupsRef = useRef<Group[]>([]);
  const restoredChatRef = useRef(false);
  const hasOpenedWsRef = useRef(false);
  const storageKey = `relay_last_chat_${me.id}`;

  useEffect(() => {
    activeChatRef.current = activeChat;
  }, [activeChat]);

  useEffect(() => {
    directChatsRef.current = directChats;
  }, [directChats]);

  useEffect(() => {
    groupsRef.current = groups;
  }, [groups]);

  const loadChats = useCallback(async () => {
    try {
      const [directRes, groupRes] = await Promise.all([
        apiFetch<{ items: DirectChat[] }>("/api/v1/chats/direct", token),
        apiFetch<{ items: Group[] }>("/api/v1/chats/groups", token),
      ]);
      setDirectChats(directRes.items || []);
      setGroups(groupRes.items || []);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Failed to load conversations."
      );
    } finally {
      setLoadingChats(false);
    }
  }, [token]);

  const loadNotifCount = useCallback(async () => {
    try {
      const res = await apiFetch<{ unread_count: number }>(
        "/api/v1/notifications/unread-count",
        token
      );
      setNotifCount(res.unread_count);
    } catch {
      // Ignore notification fetch error during background refresh
    }
  }, [token]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadChats();
      void loadNotifCount();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadChats, loadNotifCount]);

  // Fetch initial online presence for all direct chat participants
  const refreshAllPresence = useCallback(
    (chats: DirectChat[]) => {
      if (chats.length === 0) return;
      const ids = chats.map((c) => c.participant.id);
      Promise.allSettled(
        ids.map((uid) =>
          apiFetch<Presence>(`/api/v1/users/${uid}/presence`, token)
        )
      ).then((results) => {
        const updates: Record<string, "online" | "offline"> = {};
        results.forEach((res, idx) => {
          if (res.status === "fulfilled") {
            updates[ids[idx]] = res.value.status;
          }
        });
        if (Object.keys(updates).length > 0) {
          setPresenceMap((prev) => ({ ...prev, ...updates }));
        }
      });
    },
    [token]
  );

  useEffect(() => {
    if (directChats.length === 0) return;
    const missing = directChats.filter(
      (c) => presenceMap[c.participant.id] === undefined
    );
    if (missing.length > 0) {
      refreshAllPresence(missing);
    }
  }, [directChats, presenceMap, refreshAllPresence]);

  // Debounced user search
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      return;
    }

    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const users = await apiFetch<User[]>(
          `/api/v1/users/search?q=${encodeURIComponent(q)}`,
          token
        );
        setSearchResults(users.filter((u) => u.id !== me.id));
      } catch {
        setSearchResults([]);
      } finally {
        setSearching(false);
      }
    }, 220);

    return () => clearTimeout(timer);
  }, [searchQuery, token, me.id]);

  const msgCacheKey = useCallback(
    (chatId: string) => `relay_msgs_${me.id}_${chatId}`,
    [me.id]
  );

  const cacheMessages = useCallback(
    (chatId: string, items: Message[]) => {
      try {
        localStorage.setItem(msgCacheKey(chatId), JSON.stringify(items.slice(-200)));
      } catch {
        // Ignore storage quota errors
      }
    },
    [msgCacheKey]
  );

  const syncGroupMembers = useCallback(
    (groupId: string) => {
      apiFetch<GroupDetail>(`/api/v1/chats/groups/${groupId}`, token)
        .then((detail) => {
          const names: Record<string, string> = {};
          detail.members.forEach((m) => {
            names[m.user_id] = m.display_name;
          });
          setSenderNames((prev) => ({ ...prev, ...names }));
        })
        .catch(() => {});
    },
    [token]
  );

  const syncActiveMessages = useCallback(
    async (chat: ActiveChat) => {
      const base =
        chat.type === "direct"
          ? `/api/v1/chats/direct/${chat.id}`
          : `/api/v1/chats/groups/${chat.id}`;
      if (chat.type === "group") {
        syncGroupMembers(chat.id);
      }
      try {
        const res = await apiFetch<{ items: Message[] }>(
          `${base}/messages`,
          token
        );
        const ordered = [...(res.items || [])].reverse();
        setMessages(ordered);
        cacheMessages(chat.id, ordered);
      } catch {
        // Silent background refresh
      }
    },
    [token, syncGroupMembers, cacheMessages]
  );

  // Sync chats and active thread whenever user returns to this tab
  useEffect(() => {
    const syncAll = () => {
      void loadChats();
      void loadNotifCount();
      refreshAllPresence(directChatsRef.current);
      if (activeChatRef.current) {
        void syncActiveMessages(activeChatRef.current);
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") syncAll();
    };
    window.addEventListener("focus", syncAll);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("focus", syncAll);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [loadChats, loadNotifCount, syncActiveMessages, refreshAllPresence]);

  // WebSocket lifecycle with automatic reconnect
  useEffect(() => {
    let unmounted = false;
    let attempt = 0;
    let pingInterval: ReturnType<typeof setInterval> | null = null;

    function connect() {
      if (unmounted) return;
      setConnectionState("connecting");

      const ws = new WebSocket(getWsUrl(token));
      wsRef.current = ws;

      ws.onopen = () => {
        if (unmounted) {
          ws.close();
          return;
        }
        attempt = 0;
        setConnectionState("connected");
        // Re-sync missed events on reconnect
        if (hasOpenedWsRef.current) {
          void loadChats();
          void loadNotifCount();
          if (activeChatRef.current) {
            void syncActiveMessages(activeChatRef.current);
          }
        }
        hasOpenedWsRef.current = true;
        pingInterval = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ event: "ping" }));
          }
        }, 25000);
      };

      ws.onclose = () => {
        if (pingInterval) {
          clearInterval(pingInterval);
          pingInterval = null;
        }
        if (unmounted) return;
        setConnectionState("disconnected");
        attempt += 1;
        const delay = Math.min(1000 * 2 ** (attempt - 1), 15000);
        reconnectTimerRef.current = setTimeout(connect, delay);
      };

      ws.onmessage = (evt) => {
        let frame: { event?: string; data?: Record<string, unknown> };
        try {
          frame = JSON.parse(evt.data);
        } catch {
          return;
        }
        const current = activeChatRef.current;

        if (frame.event === "message.new" && frame.data) {
          const msg = frame.data as unknown as Message;
          if (current && current.id === msg.chat_id) {
            if (msg.chat_type === "group") {
              syncGroupMembers(msg.chat_id);
            }
            setMessages((prev) =>
              prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]
            );
            setTypingChatId((prev) => (prev === msg.chat_id ? null : prev));
            if (ws.readyState === WebSocket.OPEN) {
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
          } else {
            loadNotifCount();
          }
          loadChats();
        } else if (frame.event === "message.ack" && frame.data) {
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
        } else if (frame.event === "message.updated" && frame.data) {
          const msg = frame.data as unknown as Message;
          if (current && current.id === msg.chat_id) {
            setMessages((prev) =>
              prev.map((m) => (m.id === msg.id ? msg : m))
            );
          }
          loadChats();
        } else if (frame.event === "message.deleted" && frame.data) {
          const d = frame.data as {
            chat_id: string;
            message_id?: string;
            id?: string;
          };
          const targetId = d.message_id || d.id;
          if (current && current.id === d.chat_id && targetId) {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === targetId
                  ? { ...m, deleted_at: new Date().toISOString() }
                  : m
              )
            );
          }
          loadChats();
        } else if (frame.event === "typing.update" && frame.data) {
          const d = frame.data as { chat_id: string; is_typing: boolean };
          if (current && current.id === d.chat_id) {
            setTypingChatId(d.is_typing ? d.chat_id : null);
            if (remoteTypingTimerRef.current) {
              clearTimeout(remoteTypingTimerRef.current);
            }
            if (d.is_typing) {
              remoteTypingTimerRef.current = setTimeout(
                () => setTypingChatId(null),
                4000
              );
            }
          }
        } else if (frame.event === "message.receipt" && frame.data) {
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
        } else if (frame.event === "presence.update" && frame.data) {
          const d = frame.data as {
            user_id: string;
            status: "online" | "offline";
          };
          setPresenceMap((prev) => ({ ...prev, [d.user_id]: d.status }));
        } else if (frame.event === "error" && frame.data) {
          const msg = String(frame.data.message || "WebSocket error");
          setErrorBanner(msg);
        }
      };
    }

    connect();

    return () => {
      unmounted = true;
      if (pingInterval) clearInterval(pingInterval);
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (remoteTypingTimerRef.current) {
        clearTimeout(remoteTypingTimerRef.current);
      }
      wsRef.current?.close();
    };
  }, [token, loadChats, loadNotifCount, syncActiveMessages, syncGroupMembers]);

  const openChat = useCallback(
    async (chat: ActiveChat) => {
      setActiveChat(chat);
      setTypingChatId(null);
      setLoadingMessages(true);
      setErrorBanner("");
      try {
        localStorage.setItem(storageKey, JSON.stringify(chat));
      } catch {
        // Ignore storage quota errors
      }

      if (chat.type === "direct" && chat.otherUserId) {
        apiFetch<Presence>(`/api/v1/users/${chat.otherUserId}/presence`, token)
          .then((p) => {
            setPresenceMap((prev) => ({
              ...prev,
              [chat.otherUserId!]: p.status,
            }));
          })
          .catch(() => {});
      } else if (chat.type === "group") {
        apiFetch<GroupDetail>(`/api/v1/chats/groups/${chat.id}`, token)
          .then((detail) => {
            const names: Record<string, string> = {};
            detail.members.forEach((m) => {
              names[m.user_id] = m.display_name;
            });
            setSenderNames((prev) => ({ ...prev, ...names }));
          })
          .catch(() => {});
      }

      const base =
        chat.type === "direct"
          ? `/api/v1/chats/direct/${chat.id}`
          : `/api/v1/chats/groups/${chat.id}`;
      try {
        const res = await apiFetch<{ items: Message[] }>(
          `${base}/messages`,
          token
        );
        const ordered = [...(res.items || [])].reverse();
        setMessages(ordered);
        cacheMessages(chat.id, ordered);

        if (ordered.length > 0) {
          const last = ordered[ordered.length - 1];
          apiFetch(`${base}/read`, token, {
            method: "POST",
            body: JSON.stringify({ last_read_message_id: last.id }),
          })
            .then(() => loadChats())
            .catch(() => {});
        }
      } catch (err) {
        // Fall back to locally cached messages when offline
        try {
          const cached = localStorage.getItem(msgCacheKey(chat.id));
          if (cached) {
            setMessages(JSON.parse(cached) as Message[]);
            setErrorBanner("Offline mode: showing cached messages.");
            return;
          }
        } catch {
          // Ignore parse errors
        }
        setErrorBanner(
          err instanceof Error ? err.message : "Failed to load messages."
        );
        setMessages([]);
      } finally {
        setLoadingMessages(false);
      }
    },
    [token, loadChats, storageKey, cacheMessages, msgCacheKey]
  );

  // Restore last opened chat from localStorage, or auto-open the first chat on desktop
  useEffect(() => {
    if (loadingChats || restoredChatRef.current || activeChat) return;
    restoredChatRef.current = true;

    let cached: ActiveChat | null = null;
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) cached = JSON.parse(raw) as ActiveChat;
    } catch {
      cached = null;
    }

    if (cached) {
      const exists =
        cached.type === "direct"
          ? directChats.some((c) => c.id === cached!.id)
          : groups.some((g) => g.id === cached!.id);
      if (exists) {
        queueMicrotask(() => void openChat(cached!));
        return;
      }
    }

    if (typeof window !== "undefined" && window.innerWidth >= 768) {
      if (directChats.length > 0) {
        const first = directChats[0];
        queueMicrotask(
          () =>
            void openChat({
              type: "direct",
              id: first.id,
              title: first.participant.display_name,
              subtitle: `@${first.participant.username}`,
              otherUserId: first.participant.id,
            })
        );
      } else if (groups.length > 0) {
        const first = groups[0];
        queueMicrotask(
          () =>
            void openChat({
              type: "group",
              id: first.id,
              title: first.name,
              subtitle: first.description || `${first.member_count} members`,
              memberCount: first.member_count,
            })
        );
      }
    }
  }, [loadingChats, activeChat, directChats, groups, storageKey, openChat]);

  async function handleSend() {
    if (!activeChat) return;
    const text = draft.trim();
    if (!text) return;
    setDraft("");

    if (typingTimerRef.current) {
      clearTimeout(typingTimerRef.current);
    }

    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      setErrorBanner("You are offline. Reconnect to send new messages.");
      return;
    }

    const cid = crypto.randomUUID();
    ws.send(
      JSON.stringify({
        event: "typing.stop",
        data: { chat_type: activeChat.type, chat_id: activeChat.id },
      })
    );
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
    setMessages((prev) => {
      const next = [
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
      ];
      cacheMessages(activeChat.id, next);
      return next;
    });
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

  async function handleEditMessage(messageId: string, content: string) {
    if (!activeChat) return;
    const base =
      activeChat.type === "direct"
        ? `/api/v1/chats/direct/${activeChat.id}/messages/${messageId}`
        : `/api/v1/chats/groups/${activeChat.id}/messages/${messageId}`;
    try {
      const updated = await apiFetch<Message>(base, token, {
        method: "PATCH",
        body: JSON.stringify({ content }),
      });
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? updated : m))
      );
      loadChats();
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Could not edit message."
      );
    }
  }

  async function handleDeleteMessage(messageId: string) {
    if (!activeChat) return;
    const base =
      activeChat.type === "direct"
        ? `/api/v1/chats/direct/${activeChat.id}/messages/${messageId}`
        : `/api/v1/chats/groups/${activeChat.id}/messages/${messageId}`;
    try {
      await apiFetch(`${base}?scope=everyone`, token, { method: "DELETE" });
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? { ...m, deleted_at: new Date().toISOString() }
            : m
        )
      );
      loadChats();
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Could not delete message."
      );
    }
  }

  async function handleStartDirectChat(user: User) {
    try {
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
        subtitle: `@${user.username}`,
        otherUserId: user.id,
      });
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Could not start direct chat."
      );
    }
  }

  async function handleGroupCreated(group: Group) {
    setCreateGroupOpen(false);
    await loadChats();
    openChat({
      type: "group",
      id: group.id,
      title: group.name,
      subtitle: group.description || `${group.member_count} members`,
      memberCount: group.member_count,
    });
  }

  async function handleOpenNotifications() {
    setNotifOpen(true);
    setLoadingNotifs(true);
    try {
      const res = await apiFetch<{ items: NotificationItem[] }>(
        "/api/v1/notifications?limit=30",
        token
      );
      setNotifications(res.items || []);
    } catch {
      setNotifications([]);
    } finally {
      setLoadingNotifs(false);
    }
  }

  async function handleMarkAllNotifsRead() {
    try {
      await apiFetch("/api/v1/notifications/read-all", token, {
        method: "POST",
      });
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setNotifCount(0);
    } catch {
      // Ignore error
    }
  }

  async function handleSelectNotification(item: NotificationItem) {
    if (!item.is_read) {
      apiFetch(`/api/v1/notifications/${item.id}/read`, token, {
        method: "POST",
      }).catch(() => {});
      setNotifications((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n))
      );
      setNotifCount((c) => Math.max(0, c - 1));
    }

    if (item.reference_type === "direct" && item.reference_id) {
      const match = directChatsRef.current.find(
        (c) => c.id === item.reference_id
      );
      if (match) {
        setNotifOpen(false);
        openChat({
          type: "direct",
          id: match.id,
          title: match.participant.display_name,
          subtitle: `@${match.participant.username}`,
          otherUserId: match.participant.id,
        });
      }
    } else if (item.reference_type === "group" && item.reference_id) {
      const match = groupsRef.current.find((g) => g.id === item.reference_id);
      if (match) {
        setNotifOpen(false);
        openChat({
          type: "group",
          id: match.id,
          title: match.name,
          subtitle: match.description || `${match.member_count} members`,
          memberCount: match.member_count,
        });
      }
    }
  }

  const activePresence =
    activeChat?.type === "direct" && activeChat.otherUserId
      ? presenceMap[activeChat.otherUserId]
      : undefined;

  const isTypingInActive = Boolean(
    activeChat && typingChatId === activeChat.id
  );

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[#09090B] text-[#FAFAFA]">
      {/* Sidebar: full width on mobile when no chat is selected, fixed width on md+ */}
      <div
        className={`h-full w-full shrink-0 md:block md:w-[300px] lg:w-[320px] ${
          activeChat ? "hidden" : "block"
        }`}
      >
        <Sidebar
          me={me}
          connectionState={connectionState}
          directChats={directChats}
          groups={groups}
          activeChat={activeChat}
          loadingChats={loadingChats}
          presenceMap={presenceMap}
          searchQuery={searchQuery}
          searchResults={searchResults}
          searching={searching}
          onSearchChange={(val) => {
            setSearchQuery(val);
            if (!val.trim()) {
              setSearchResults([]);
              setSearching(false);
            }
          }}
          onClearSearch={() => {
            setSearchQuery("");
            setSearchResults([]);
          }}
          onStartDirectChat={handleStartDirectChat}
          onSelectChat={openChat}
          onOpenCreateGroup={() => setCreateGroupOpen(true)}
          onLogout={onLogout}
        />
      </div>

      {/* Main chat pane */}
      <main
        className={`flex h-full min-w-0 flex-1 flex-col bg-[#09090B] ${
          activeChat ? "flex" : "hidden md:flex"
        }`}
      >
        {/* Header */}
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-white/[0.08] bg-[#111114] px-4 sm:px-5">
          <div className="flex min-w-0 items-center gap-3">
            {activeChat && (
              <button
                type="button"
                onClick={() => setActiveChat(null)}
                aria-label="Back to conversations"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-white/[0.06] hover:text-zinc-100 md:hidden"
              >
                <ArrowLeftIcon className="h-4 w-4" />
              </button>
            )}

            {activeChat ? (
              <>
                <Avatar
                  name={activeChat.title}
                  size="sm"
                  isGroup={activeChat.type === "group"}
                  status={activePresence}
                />
                <div className="min-w-0">
                  <h1 className="truncate text-sm font-semibold tracking-tight text-zinc-100">
                    {activeChat.type === "group"
                      ? `# ${activeChat.title}`
                      : activeChat.title}
                  </h1>
                  <p className="truncate text-[11px] text-zinc-400">
                    {isTypingInActive ? (
                      <span className="text-emerald-400">Typing...</span>
                    ) : activeChat.type === "direct" ? (
                      activePresence === "online" ? (
                        <span className="text-emerald-400">Online</span>
                      ) : activePresence === "offline" ? (
                        "Offline"
                      ) : (
                        activeChat.subtitle || "Direct message"
                      )
                    ) : (
                      activeChat.subtitle ||
                      `${activeChat.memberCount ?? 0} members`
                    )}
                  </p>
                </div>
              </>
            ) : (
              <div>
                <h1 className="text-sm font-semibold text-zinc-200">
                  Messages
                </h1>
                <p className="text-[11px] text-zinc-400">
                  Select a conversation to start messaging
                </p>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            {activeChat?.type === "group" && (
              <button
                type="button"
                onClick={() => setAddMemberOpen(true)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 text-xs font-medium text-zinc-200 transition hover:bg-white/[0.08]"
              >
                <UsersIcon className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Invite</span>
              </button>
            )}

            {connectionState !== "connected" && (
              <span
                className={`hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium sm:inline-flex ${
                  connectionState === "connecting"
                    ? "border-amber-500/25 bg-amber-500/10 text-amber-300"
                    : "border-red-500/25 bg-red-500/10 text-red-300"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    connectionState === "connecting"
                      ? "animate-pulse bg-amber-400"
                      : "bg-red-400"
                  }`}
                />
                {connectionState === "connecting"
                  ? "Reconnecting..."
                  : "Offline"}
              </span>
            )}

            <button
              type="button"
              onClick={handleOpenNotifications}
              aria-label={`Notifications (${notifCount} unread)`}
              className="relative inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03] text-zinc-300 transition hover:bg-white/[0.08] hover:text-zinc-100"
            >
              <BellIcon className="h-4 w-4" />
              {notifCount > 0 && (
                <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#FAFAFA] px-1 text-[10px] font-bold leading-none tabular-nums text-[#09090B]">
                  {notifCount > 9 ? "9+" : notifCount}
                </span>
              )}
            </button>
          </div>
        </header>

        {/* Inline error banner */}
        {errorBanner && (
          <div
            role="alert"
            className="flex items-center justify-between border-b border-red-500/20 bg-red-500/10 px-4 py-2 text-xs text-red-300"
          >
            <span className="truncate">{errorBanner}</span>
            <button
              type="button"
              onClick={() => setErrorBanner("")}
              aria-label="Dismiss error"
              className="ml-3 rounded p-0.5 text-red-300/80 hover:text-red-100"
            >
              <XIcon className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <MessageList
          key={activeChat?.id ?? "none"}
          me={me}
          activeChat={activeChat}
          messages={messages}
          loading={loadingMessages}
          isTyping={isTypingInActive}
          recipientOnline={activePresence === "online"}
          senderNames={senderNames}
          onEditMessage={handleEditMessage}
          onDeleteMessage={handleDeleteMessage}
          onOpenCreateGroup={() => setCreateGroupOpen(true)}
        />

        {activeChat && (
          <Composer
            value={draft}
            disabled={connectionState !== "connected"}
            placeholder={
              connectionState !== "connected"
                ? "Offline — reconnect to send messages"
                : activeChat.type === "group"
                  ? `Message #${activeChat.title}`
                  : `Message ${activeChat.title}`
            }
            onChange={handleDraftChange}
            onSubmit={handleSend}
          />
        )}
      </main>

      {createGroupOpen && (
        <CreateGroupModal
          token={token}
          onClose={() => setCreateGroupOpen(false)}
          onCreated={handleGroupCreated}
        />
      )}

      {addMemberOpen && activeChat?.type === "group" && (
        <AddMemberModal
          token={token}
          groupId={activeChat.id}
          groupName={activeChat.title}
          onClose={() => setAddMemberOpen(false)}
          onAdded={() => {
            setAddMemberOpen(false);
            loadChats();
            openChat(activeChat);
          }}
        />
      )}

      <NotificationsDrawer
        open={notifOpen}
        items={notifications}
        loading={loadingNotifs}
        unreadCount={notifCount}
        onClose={() => setNotifOpen(false)}
        onMarkAllRead={handleMarkAllNotifsRead}
        onSelectNotification={handleSelectNotification}
      />
    </div>
  );
}
