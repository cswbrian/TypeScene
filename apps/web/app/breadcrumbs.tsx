"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { MouseEvent } from "react";
import { PREV_KEY } from "./nav-tracker";

export type Crumb = { label: string; href: string };

function previousPathname(): string | null {
  try {
    return sessionStorage.getItem(PREV_KEY)?.split("?")[0] ?? null;
  } catch {
    return null;
  }
}

export default function Breadcrumbs({ items, label }: { items: Crumb[]; label: string }) {
  const router = useRouter();

  function onClick(event: MouseEvent<HTMLAnchorElement>, href: string) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const target = href.split("?")[0];
    // Only step back when the previous page is the one this crumb points to,
    // so history restores its query (search, sort) and scroll position.
    if (window.history.length > 1 && previousPathname() === target) {
      event.preventDefault();
      router.back();
    }
  }

  return (
    <nav className="crumbs" aria-label={label}>
      <ol>
        {items.map((item) => (
          <li key={item.href}>
            <Link href={item.href} prefetch={false} onClick={(e) => onClick(e, item.href)}>
              {item.label}
            </Link>
          </li>
        ))}
      </ol>
    </nav>
  );
}
