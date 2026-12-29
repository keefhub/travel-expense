import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import BottomNav from "@/components/BottomNav";
import TripSwitcher from "@/components/TripSwitcher";
import { StoredChangesProvider } from "@/hooks/useStoredOnce";
import { THEME_STORAGE_KEY } from "@/lib/theme";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Travel Expense Tracker",
  description:
    "A mobile-first, offline-capable travel expense tracker with multi-currency expenses and manual exchange rates.",
};

// Colours the browser's own bars to match --background in app/globals.css.
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f2f5f4" },
    { media: "(prefers-color-scheme: dark)", color: "#0c1312" },
  ],
};

// Applies the saved theme before the browser paints, so a chosen light/dark
// theme never flashes the other one first. "System" clears data-theme and lets
// the CSS `prefers-color-scheme` query decide, so this only handles the two
// explicit values. Inline and blocking on purpose: see
// node_modules/next/dist/docs/01-app/02-guides/preventing-flash-before-hydration.md.
// Kept in step with lib/theme.ts, which owns the same key and values.
const themeInitScript = `(function(){try{var t=localStorage.getItem(${JSON.stringify(
  THEME_STORAGE_KEY,
)});if(t==="light"||t==="dark"){document.documentElement.setAttribute("data-theme",t)}else{document.documentElement.removeAttribute("data-theme")}}catch(e){}})()`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full bg-background text-foreground antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      {/* The padding is the height of the fixed navigation: below on a phone, above from `md`. */}
      <body className="flex min-h-full flex-col pb-[calc(3.75rem+env(safe-area-inset-bottom))] md:pt-15 md:pb-0">
        <a
          href="#content"
          className="btn-secondary sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50"
        >
          Skip to content
        </a>
        <StoredChangesProvider>
          <TripSwitcher />
          <main id="content" tabIndex={-1} className="w-full flex-1 focus:outline-none">
            {children}
          </main>
          <BottomNav />
        </StoredChangesProvider>
      </body>
    </html>
  );
}
