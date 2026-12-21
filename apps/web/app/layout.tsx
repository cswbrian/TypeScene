import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { htmlLang, localeHref, parseLocale, t } from "@/lib/i18n";
import HeaderNav from "./header-nav";
import NavTracker from "./nav-tracker";
import "./globals.css";

async function requestLocale() {
  const h = await headers();
  return {
    locale: parseLocale(h.get("x-typescene-lang")),
    pathname: h.get("x-typescene-path") || "/",
    search: h.get("x-typescene-search") || "",
  };
}

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await requestLocale();
  return {
    title: t(locale, "site.title"),
    description: t(locale, "site.description"),
  };
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const { locale, pathname, search } = await requestLocale();
  const gtm = process.env.NODE_ENV === "production";
  return (
    <html lang={htmlLang(locale)}>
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
          <Link href={localeHref("/", locale)} className="brand" prefetch={false}>
            <span className="brand-zh">
              <span className="brand-zi">字</span>景
            </span>
            <span className="brand-en">
              <span className="brand-type">Type</span>Scene
            </span>
          </Link>
          <HeaderNav locale={locale} pathname={pathname} search={search} />
        </header>
        {children}
        <NavTracker />
      </body>
    </html>
  );
}
