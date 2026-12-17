import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "收集文字｜字景 TypeScene",
  robots: { index: false, follow: false },
};

export default function CollectLayout({ children }: { children: React.ReactNode }) {
  return children;
}
