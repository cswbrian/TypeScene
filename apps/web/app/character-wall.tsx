"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { WallSort } from "@/lib/db";
import { aspectStyle } from "@/lib/aspect";
import { localeHref, t, type Locale } from "@/lib/i18n";

export type WallTile = {
  occurrenceId: number;
  label: string;
  href: string;
  src: string;
  specimenCount: number;
  large: boolean;
  width?: number | null;
  height?: number | null;
};

export default function CharacterWall({
  tiles: initialTiles,
  initialCursor = null,
  sort = "popular",
  canLoadMore = false,
  locale = "zh-Hant",
}: {
  tiles: WallTile[];
  initialCursor?: string | null;
  sort?: WallSort;
  canLoadMore?: boolean;
  locale?: Locale;
}) {
  const [tiles, setTiles] = useState(initialTiles);
  const [cursor, setCursor] = useState<string | null>(initialCursor);
  const [loading, setLoading] = useState(false);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const wallRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setTiles(initialTiles);
    setCursor(initialCursor);
    setLoading(false);
  }, [initialTiles, initialCursor, sort]);

  useEffect(() => {
    const root = wallRef.current;
    if (!root || matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const reveal = () => {
      const viewH = window.innerHeight;
      for (const tile of root.querySelectorAll<HTMLElement>(".specimen:not(.is-shown)")) {
        const box = tile.getBoundingClientRect();
        const visible = Math.min(box.bottom, viewH) - Math.max(box.top, 0);
        if (box.height > 0 && visible / box.height >= 0.2) tile.classList.add("is-shown");
      }
      root.classList.add("is-ready");
    };

    let frame = 0;
    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        reveal();
      });
    };

    reveal();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    for (const img of root.querySelectorAll("img")) {
      if (!img.complete) img.addEventListener("load", schedule, { once: true });
    }
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [tiles]);

  useEffect(() => {
    if (!canLoadMore || !cursor || loading) return;
    const node = sentinelRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting) return;
        observer.disconnect();
        setLoading(true);
        fetch(`/api/wall?sort=${encodeURIComponent(sort)}&cursor=${encodeURIComponent(cursor)}`)
          .then((res) => (res.ok ? (res.json() as Promise<{ tiles: WallTile[]; nextCursor: string | null }>) : null))
          .then((data) => {
            if (!data) return;
            setTiles((prev) => {
              const seen = new Set(prev.map((t) => t.occurrenceId));
              const next = data.tiles
                .filter((t) => !seen.has(t.occurrenceId))
                .map((tile) => ({ ...tile, href: localeHref(tile.href, locale) }));
              return next.length > 0 ? [...prev, ...next] : prev;
            });
            setCursor(data.nextCursor);
          })
          .catch(() => undefined)
          .finally(() => setLoading(false));
      },
      { rootMargin: "400px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [canLoadMore, cursor, loading, sort]);

  return (
    <>
      <div className="character-wall" ref={wallRef}>
        {tiles.map((tile, index) => (
          <Link
            key={tile.occurrenceId}
            href={tile.href}
            className={tile.large ? "specimen large" : "specimen"}
            style={aspectStyle(tile.width, tile.height)}
            prefetch={false}
          >
            <img
              src={tile.src}
              alt={tile.label}
              width={tile.width ?? undefined}
              height={tile.height ?? undefined}
              loading={index < 8 ? "eager" : "lazy"}
              decoding="async"
            />
            {tile.specimenCount > 1 && <span className="specimen-count">{`×${tile.specimenCount}`}</span>}
          </Link>
        ))}
      </div>
      {canLoadMore && cursor && (
        <div ref={sentinelRef} className="wall-pagination">
          <Link
            href={localeHref(sort === "recent" ? `/?sort=recent&after=${encodeURIComponent(cursor)}` : `/?after=${encodeURIComponent(cursor)}`, locale)}
            className="wall-more"
            prefetch={false}
          >
            {loading ? t(locale, "wall.loading") : t(locale, "wall.loadMore")}
          </Link>
        </div>
      )}
    </>
  );
}
