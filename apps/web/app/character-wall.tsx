"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { WallSort } from "@/lib/db";

export type WallTile = {
  occurrenceId: number;
  label: string;
  href: string;
  src: string;
  specimenCount: number;
  large: boolean;
};

export default function CharacterWall({
  tiles: initialTiles,
  initialCursor = null,
  sort = "recent",
  canLoadMore = false,
}: {
  tiles: WallTile[];
  initialCursor?: string | null;
  sort?: WallSort;
  canLoadMore?: boolean;
}) {
  const [tiles, setTiles] = useState(initialTiles);
  const [cursor, setCursor] = useState<string | null>(initialCursor);
  const [loading, setLoading] = useState(false);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setTiles(initialTiles);
    setCursor(initialCursor);
    setLoading(false);
  }, [initialTiles, initialCursor, sort]);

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
              const next = data.tiles.filter((t) => !seen.has(t.occurrenceId));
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
      <div className="character-wall">
        {tiles.map((tile, index) => (
          <Link
            key={tile.occurrenceId}
            href={tile.href}
            className={tile.large ? "specimen large" : "specimen"}
          >
            <img src={tile.src} alt={tile.label} loading={index < 8 ? "eager" : "lazy"} decoding="async" />
            {tile.specimenCount > 1 && <span className="specimen-count">{`×${tile.specimenCount}`}</span>}
          </Link>
        ))}
      </div>
      {canLoadMore && cursor && (
        <div ref={sentinelRef} className="wall-pagination">
          <Link
            href={`/?sort=${encodeURIComponent(sort)}&after=${encodeURIComponent(cursor)}`}
            className="wall-more"
          >
            {loading ? "載入中⋯" : "載入更多"}
          </Link>
        </div>
      )}
    </>
  );
}
