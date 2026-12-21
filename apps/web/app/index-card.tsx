import Link from "next/link";
import { aspectStyle } from "@/lib/aspect";
import type { PreviewImage } from "@/lib/db";

export default function IndexCard({
  href,
  title,
  meta,
  previews = [],
}: {
  href: string;
  title: string;
  meta: string;
  previews?: PreviewImage[];
}) {
  return (
    <li>
      <Link className="index-card" href={href} prefetch={false}>
        <span className="index-card-preview" aria-hidden="true">
          {previews.map((img, i) => (
            <img
              key={`${img.src}-${i}`}
              src={img.src}
              alt=""
              width={img.width ?? undefined}
              height={img.height ?? undefined}
              style={aspectStyle(img.width, img.height)}
              loading="lazy"
              decoding="async"
            />
          ))}
        </span>
        <span className="index-card-text">
          <span className="index-card-title">{title}</span>
          <span className="meta">{meta}</span>
        </span>
      </Link>
    </li>
  );
}
