"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

const DEBOUNCE_MS = 300;

function searchHref(raw: string): string {
  const q = raw.trim();
  return q ? `/?q=${encodeURIComponent(q)}` : "/";
}

export default function HomeSearch({ query }: { query: string }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const composingRef = useRef(false);
  const [value, setValue] = useState(query);

  useEffect(() => {
    if (document.activeElement !== inputRef.current) setValue(query);
  }, [query]);

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  function commit(next: string) {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const href = searchHref(next);
    const current = `${window.location.pathname}${window.location.search}`;
    if (current === href || (href === "/" && current === "/?")) return;
    router.replace(href, { scroll: false });
  }

  function schedule(next: string) {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => commit(next), DEBOUNCE_MS);
  }

  return (
    <form
      className="filters"
      method="get"
      action="/"
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        commit(value);
      }}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="11" cy="11" r="6.5" />
        <path d="M16 16.5 20.5 21" />
      </svg>
      <input
        ref={inputRef}
        type="search"
        name="q"
        aria-label="搜尋文字"
        placeholder="搜尋文字，如：龍、龍城"
        value={value}
        autoComplete="off"
        onChange={(event) => {
          const next = event.target.value;
          setValue(next);
          if (!composingRef.current) schedule(next);
        }}
        onCompositionStart={() => {
          composingRef.current = true;
        }}
        onCompositionEnd={(event) => {
          composingRef.current = false;
          schedule(event.currentTarget.value);
        }}
      />
      <button type="submit" className="sr-only">搜尋</button>
    </form>
  );
}
