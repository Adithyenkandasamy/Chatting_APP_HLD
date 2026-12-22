"use client";

import { useEffect, useRef } from "react";
import { SendIcon } from "./Icons";

interface ComposerProps {
  value: string;
  disabled: boolean;
  placeholder: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
}

const MAX_LENGTH = 100_000;

export function Composer({
  value,
  disabled,
  placeholder,
  onChange,
  onSubmit,
}: ComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [value]);

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!disabled && value.trim()) {
        onSubmit();
      }
    }
  }

  const remaining = MAX_LENGTH - value.length;

  return (
    <div className="border-t border-white/[0.08] bg-[#111114] px-4 py-3 sm:px-6">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!disabled && value.trim()) {
            onSubmit();
          }
        }}
        className="mx-auto max-w-3xl"
      >
        <div
          className={`flex items-end gap-2 rounded-2xl border border-white/[0.1] bg-[#0B0B0E] p-1.5 pl-3.5 transition ${
            disabled
              ? "opacity-60"
              : "focus-within:border-white/25"
          }`}
        >
          <textarea
            ref={textareaRef}
            rows={1}
            value={value}
            disabled={disabled}
            maxLength={MAX_LENGTH}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            aria-label="Message input"
            className="max-h-[140px] flex-1 resize-none bg-transparent py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none disabled:cursor-not-allowed"
          />
          <button
            type="submit"
            disabled={disabled || !value.trim()}
            aria-label="Send message"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FAFAFA] text-[#09090B] transition hover:bg-zinc-200 disabled:cursor-not-allowed disabled:bg-white/[0.08] disabled:text-zinc-500"
          >
            <SendIcon className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-1.5 flex items-center justify-between px-1 text-[11px] text-zinc-500">
          <span>Enter to send, Shift+Enter for a new line</span>
          {remaining <= 400 && (
            <span
              className={`tabular-nums ${
                remaining < 50 ? "text-amber-400" : "text-zinc-400"
              }`}
            >
              {remaining} left
            </span>
          )}
        </div>
      </form>
    </div>
  );
}
