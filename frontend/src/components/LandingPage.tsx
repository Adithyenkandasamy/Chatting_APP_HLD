"use client";

import { useState } from "react";
import { Avatar } from "./Avatar";
import {
  BrandLogo,
  CheckIcon,
  DoubleCheckIcon,
  HashIcon,
  MessageSquareIcon,
  SendIcon,
  UsersIcon,
} from "./Icons";

interface LandingPageProps {
  onGetStarted: (mode: "login" | "register") => void;
}

type PreviewThread = {
  id: string;
  name: string;
  isGroup?: boolean;
  status: string;
  unread: number;
  messages: {
    id: string;
    sender: string;
    mine?: boolean;
    text: string;
    time: string;
    read?: boolean;
  }[];
};

const PREVIEW_THREADS: PreviewThread[] = [
  {
    id: "backend",
    name: "backend-core",
    isGroup: true,
    status: "12 members online",
    unread: 0,
    messages: [
      {
        id: "m1",
        sender: "Maya",
        text: "Redis pub/sub fan-out is holding steady under 8ms p95.",
        time: "18:04",
      },
      {
        id: "m2",
        sender: "You",
        mine: true,
        text: "Nice. Idempotent client_message_id retries are live on prod too.",
        time: "18:05",
        read: true,
      },
      {
        id: "m3",
        sender: "Rohan",
        text: "Cursor pagination cut the initial history payload by 60%.",
        time: "18:06",
      },
    ],
  },
  {
    id: "ananya",
    name: "Ananya Rao",
    status: "Online",
    unread: 2,
    messages: [
      {
        id: "a1",
        sender: "Ananya Rao",
        text: "Did the new WebSocket reconnect backoff pass load testing?",
        time: "17:58",
      },
      {
        id: "a2",
        sender: "You",
        mine: true,
        text: "Yep, exponential backoff up to 15s with automatic presence sync.",
        time: "17:59",
        read: true,
      },
    ],
  },
];

const CAPABILITIES = [
  {
    title: "Real-Time WebSocket Core",
    description:
      "Single shared socket per user for messages, typing indicators, delivery receipts, and live presence updates.",
    tag: "ws",
  },
  {
    title: "Idempotent Delivery",
    description:
      "Every message carries a UUID client_message_id so network retries never create duplicates in history.",
    tag: "uuid",
  },
  {
    title: "Direct & Group Channels",
    description:
      "Seamless 1-on-1 conversations and multi-member groups with admin roles, member management, and unread badges.",
    tag: "channels",
  },
  {
    title: "Cursor-Based Pagination",
    description:
      "Load large message timelines efficiently with opaque cursor tokens instead of slow offset scans.",
    tag: "sql",
  },
  {
    title: "Offline Notifications",
    description:
      "Unread counts and in-app notification feeds keep teammates updated whenever they reconnect.",
    tag: "inbox",
  },
  {
    title: "Automatic Reconnect",
    description:
      "Exponential backoff reconnects dropped sessions cleanly and falls back to REST when offline.",
    tag: "resilience",
  },
];

const FLOW_STEPS = [
  {
    step: "01",
    title: "Optimistic Client Send",
    detail:
      "The message renders immediately with a generated client_message_id and streams over the active WebSocket.",
  },
  {
    step: "02",
    title: "Persist & Acknowledge",
    detail:
      "FastAPI validates membership, stores the record in PostgreSQL, and returns a message.ack event to the sender.",
  },
  {
    step: "03",
    title: "Live Fan-Out & Receipts",
    detail:
      "Online recipients receive message.new via Redis presence tracking. Offline users get an inbox notification.",
  },
];

export function LandingPage({ onGetStarted }: LandingPageProps) {
  const [activeThreadId, setActiveThreadId] = useState<string>("backend");
  const activeThread =
    PREVIEW_THREADS.find((t) => t.id === activeThreadId) || PREVIEW_THREADS[0];

  return (
    <div className="min-h-screen bg-[#09090B] text-[#FAFAFA]">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 w-full border-b border-white/[0.08] bg-[#09090B]/90 backdrop-blur-md">
        <div className="flex h-16 w-full items-center justify-between px-5 sm:px-8 lg:px-10">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#FAFAFA] text-[#09090B]">
              <BrandLogo className="h-5 w-5" />
            </div>
            <span className="text-base font-semibold tracking-tight text-zinc-100">
              Relay
            </span>
          </div>

          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-8 text-sm font-medium text-zinc-400 md:flex"
          >
            <a href="#features" className="transition hover:text-zinc-100">
              Features
            </a>
            <a href="#architecture" className="transition hover:text-zinc-100">
              How it works
            </a>
          </nav>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onGetStarted("login")}
              className="rounded-lg px-4 py-2 text-sm font-medium text-zinc-300 transition hover:bg-white/[0.06] hover:text-zinc-50"
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => onGetStarted("register")}
              className="rounded-lg bg-[#FAFAFA] px-4.5 py-2 text-sm font-semibold text-[#09090B] transition hover:bg-zinc-200"
            >
              Get started
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-white/[0.07]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(255,255,255,0.06),transparent_60%)]"
        />

        <div className="relative mx-auto grid w-full max-w-[1440px] grid-cols-1 items-center gap-12 px-5 py-16 sm:px-8 md:py-24 lg:grid-cols-[1fr_1.08fr] lg:gap-16 lg:px-10">
          {/* Left Copy */}
          <div>
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/[0.1] bg-white/[0.03] px-3.5 py-1.5 text-xs font-medium text-zinc-300">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              <span>Real-time WebSocket + Redis + PostgreSQL</span>
            </div>

            <h1 className="text-5xl font-semibold tracking-tight text-zinc-50 sm:text-6xl lg:text-[64px] lg:leading-[1.06]">
              Messaging built for speed and scale.
            </h1>

            <p className="mt-5 max-w-xl text-lg leading-relaxed text-zinc-400">
              Relay is a real-time chat workspace with direct messages, group
              channels, live presence, typing indicators, and idempotent message
              delivery over a single WebSocket connection.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3.5">
              <button
                type="button"
                onClick={() => onGetStarted("register")}
                className="rounded-xl bg-[#FAFAFA] px-6 py-3 text-base font-semibold text-[#09090B] transition hover:bg-zinc-200 active:scale-[0.99]"
              >
                Start chatting
              </button>
              <a
                href="#architecture"
                className="rounded-xl border border-white/[0.12] bg-white/[0.03] px-6 py-3 text-base font-medium text-zinc-200 transition hover:bg-white/[0.08]"
              >
                See how it works
              </a>
            </div>

            <div className="mt-9 flex flex-wrap items-center gap-x-7 gap-y-2.5 border-t border-white/[0.07] pt-7 text-sm text-zinc-400">
              <span className="inline-flex items-center gap-2">
                <CheckIcon className="h-4 w-4 text-emerald-500" />
                Live read receipts
              </span>
              <span className="inline-flex items-center gap-2">
                <CheckIcon className="h-4 w-4 text-emerald-500" />
                Auto-reconnect backoff
              </span>
              <span className="inline-flex items-center gap-2">
                <CheckIcon className="h-4 w-4 text-emerald-500" />
                Cursor pagination
              </span>
            </div>
          </div>

          {/* Right Interactive Preview */}
          <div className="animate-panel-in overflow-hidden rounded-2xl border border-white/[0.1] bg-[#111114] shadow-2xl">
            {/* Window Top Bar */}
            <div className="flex items-center justify-between border-b border-white/[0.08] bg-[#0D0D10] px-4 py-2.5">
              <div className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-zinc-700" />
                <span className="h-2.5 w-2.5 rounded-full bg-zinc-700" />
                <span className="h-2.5 w-2.5 rounded-full bg-zinc-700" />
              </div>
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-400">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                <span>ws://live</span>
              </div>
            </div>

            {/* Mini App Body */}
            <div className="grid min-h-[420px] grid-cols-1 sm:grid-cols-[190px_1fr]">
              {/* Mini Sidebar */}
              <div className="border-b border-white/[0.07] bg-[#111114] p-2.5 sm:border-r sm:border-b-0">
                <div className="px-2 py-1 text-[11px] font-medium tracking-wider text-zinc-500 uppercase">
                  Channels
                </div>
                <div className="mt-1.5 flex gap-1.5 sm:flex-col">
                  {PREVIEW_THREADS.map((thread) => {
                    const active = thread.id === activeThread.id;
                    return (
                      <button
                        key={thread.id}
                        type="button"
                        onClick={() => setActiveThreadId(thread.id)}
                        className={`flex flex-1 items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition sm:flex-none ${
                          active
                            ? "bg-white/[0.09] text-zinc-100"
                            : "text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200"
                        }`}
                      >
                        <span className="inline-flex min-w-0 items-center gap-2 truncate">
                          {thread.isGroup ? (
                            <HashIcon className="h-3.5 w-3.5 shrink-0" />
                          ) : (
                            <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
                          )}
                          <span className="truncate">{thread.name}</span>
                        </span>
                        {thread.unread > 0 && !active && (
                          <span className="rounded-full bg-[#FAFAFA] px-1.5 py-0.5 text-[10px] font-bold leading-none tabular-nums text-zinc-950">
                            {thread.unread}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Mini Chat View */}
              <div className="flex flex-col bg-[#09090B]">
                <div className="flex items-center gap-3 border-b border-white/[0.07] bg-[#111114]/60 px-4 py-3">
                  <Avatar
                    name={activeThread.name}
                    size="md"
                    isGroup={activeThread.isGroup}
                    status={activeThread.isGroup ? undefined : "online"}
                  />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-zinc-100">
                      {activeThread.isGroup
                        ? `# ${activeThread.name}`
                        : activeThread.name}
                    </div>
                    <div className="text-xs text-emerald-400">
                      {activeThread.status}
                    </div>
                  </div>
                </div>

                <div className="flex flex-1 flex-col gap-3 p-4">
                  {activeThread.messages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${
                        msg.mine ? "items-end" : "items-start"
                      }`}
                    >
                      {activeThread.isGroup && !msg.mine && (
                        <span className="mb-1 ml-1 text-[11px] font-medium text-zinc-500">
                          {msg.sender}
                        </span>
                      )}
                      <div
                        className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                          msg.mine
                            ? "rounded-br-sm bg-[#FAFAFA] text-[#09090B]"
                            : "rounded-bl-sm border border-white/[0.08] bg-[#18181B] text-zinc-100"
                        }`}
                      >
                        <p>{msg.text}</p>
                        <div
                          className={`mt-1 flex items-center justify-end gap-1 text-[10px] tabular-nums ${
                            msg.mine ? "text-zinc-600" : "text-zinc-500"
                          }`}
                        >
                          <span>{msg.time}</span>
                          {msg.mine && msg.read && (
                            <DoubleCheckIcon className="h-3 w-3 text-emerald-700" />
                          )}
                        </div>
                      </div>
                    </div>
                  ))}

                  <div className="mt-auto flex items-center gap-2 pt-1">
                    <div className="inline-flex items-center gap-1 rounded-full border border-white/[0.08] bg-[#18181B] px-3 py-2">
                      <span className="typing-dot h-1.5 w-1.5 rounded-full bg-zinc-400" />
                      <span className="typing-dot h-1.5 w-1.5 rounded-full bg-zinc-400" />
                      <span className="typing-dot h-1.5 w-1.5 rounded-full bg-zinc-400" />
                    </div>
                    <span className="text-xs text-zinc-500">
                      Typing...
                    </span>
                  </div>
                </div>

                <div className="border-t border-white/[0.07] bg-[#111114]/60 px-4 py-3">
                  <div className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-[#0B0B0E] px-3.5 py-2 text-xs text-zinc-500">
                    <span>Message {activeThread.name}...</span>
                    <SendIcon className="h-4 w-4 text-zinc-400" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Capabilities Grid */}
      <section
        id="features"
        className="mx-auto w-full max-w-[1440px] px-5 py-20 sm:px-8 md:py-28 lg:px-10"
      >
        <div className="mb-12 max-w-2xl">
          <p className="text-sm font-medium tracking-wider text-zinc-400 uppercase">
            Built for reliability
          </p>
          <h2 className="mt-2.5 text-3xl font-semibold tracking-tight text-zinc-50 sm:text-4xl">
            Everything a real-time chat system needs.
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {CAPABILITIES.map((item) => (
            <div
              key={item.title}
              className="rounded-2xl border border-white/[0.08] bg-[#111114] p-6 transition hover:border-white/[0.16]"
            >
              <div className="mb-3.5 inline-flex rounded-md border border-white/[0.08] bg-white/[0.04] px-2.5 py-1 font-mono text-xs text-zinc-300">
                {item.tag}
              </div>
              <h3 className="text-base font-semibold text-zinc-100">
                {item.title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-400">
                {item.description}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Message Flow Section */}
      <section
        id="architecture"
        className="border-t border-white/[0.07] bg-[#0D0D10]"
      >
        <div className="mx-auto w-full max-w-[1440px] px-5 py-20 sm:px-8 md:py-28 lg:px-10">
          <div className="mb-12 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="text-sm font-medium tracking-wider text-zinc-400 uppercase">
                Architecture
              </p>
              <h2 className="mt-2.5 text-3xl font-semibold tracking-tight text-zinc-50 sm:text-4xl">
                How a message travels end to end.
              </h2>
            </div>
            <div className="flex items-center gap-4 text-sm text-zinc-400">
              <span className="inline-flex items-center gap-1.5">
                <MessageSquareIcon className="h-4 w-4" />
                Direct
              </span>
              <span className="inline-flex items-center gap-1.5">
                <UsersIcon className="h-4 w-4" />
                Groups
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
            {FLOW_STEPS.map((s) => (
              <div
                key={s.step}
                className="rounded-2xl border border-white/[0.08] bg-[#111114] p-7"
              >
                <span className="font-mono text-sm font-semibold tabular-nums text-zinc-500">
                  {s.step}
                </span>
                <h3 className="mt-3 text-base font-semibold text-zinc-100">
                  {s.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-zinc-400">
                  {s.detail}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Bottom CTA */}
      <section className="border-t border-white/[0.07]">
        <div className="mx-auto w-full max-w-[1440px] px-5 py-16 sm:px-8 md:py-20 lg:px-10">
          <div className="flex flex-col items-start justify-between gap-6 rounded-2xl border border-white/[0.1] bg-[#111114] p-10 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-2xl font-semibold tracking-tight text-zinc-50 sm:text-3xl">
                Ready to jump in?
              </h2>
              <p className="mt-1.5 text-base text-zinc-400">
                Create an account and start messaging in real time.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onGetStarted("login")}
                className="rounded-xl border border-white/[0.12] px-5 py-2.5 text-sm font-medium text-zinc-200 transition hover:bg-white/[0.06]"
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => onGetStarted("register")}
                className="rounded-xl bg-[#FAFAFA] px-5 py-2.5 text-sm font-semibold text-[#09090B] transition hover:bg-zinc-200"
              >
                Create account
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="w-full border-t border-white/[0.07] py-6">
        <div className="flex w-full flex-col items-start justify-between gap-2 px-5 text-sm text-zinc-500 sm:flex-row sm:items-center sm:px-8 lg:px-10">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-zinc-300">Relay</span>
            <span>Real-time messaging workspace</span>
          </div>
          <span>Next.js + FastAPI + WebSocket</span>
        </div>
      </footer>
    </div>
  );
}
