import type { Metadata } from "next";
import Link from "next/link";
import HeaderAccount from "./header-account";
import "./globals.css";

export const metadata: Metadata = {
  title: "字景 / TypeScene",
  description: "中文字體的社區檔案——每個字都有自己的故事。",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const gtm = process.env.NODE_ENV === "production";
  return (
    <html lang="zh-Hant">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Noto+Serif+TC:wght@400;700&display=swap"
          rel="stylesheet"
        />
        {gtm ? (
          <script
            dangerouslySetInnerHTML={{
              __html: `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
})(window,document,'script','dataLayer','GTM-5GX9DWCZ');`,
            }}
          />
        ) : null}
      </head>
      <body>
        {gtm ? (
          <noscript>
            <iframe
              src="https://www.googletagmanager.com/ns.html?id=GTM-5GX9DWCZ"
              height={0}
              width={0}
              style={{ display: "none", visibility: "hidden" }}
              title="gtm"
            />
          </noscript>
        ) : null}
        <header className="site-header">
          <Link href="/" className="brand" prefetch={false}>
            <span className="brand-zh">
              <span className="brand-zi">字</span>景
            </span>
            <span className="brand-en">
              <span className="brand-type">Type</span>Scene
            </span>
          </Link>
          <nav>
            <Link href="/" prefetch={false}>圖庫</Link>
            <Link href="/map" prefetch={false}>地圖</Link>
            <Link href="/collect" prefetch={false}>收集</Link>
            <HeaderAccount />
          </nav>
        </header>
        {children}
      </body>
    </html>
  );
}
