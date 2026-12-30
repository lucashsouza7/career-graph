import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import { I18nProvider } from "@/lib/i18n";
import { PreferencesProvider } from "@/lib/preferences";
import { ThemeProvider } from "@/lib/theme";
import { ToastProvider } from "@/lib/toast";
import "./globals.css";

export const metadata: Metadata = {
  title: "CareerGraph",
  description: "Local-first multi-agent resume engine",
};

// Static allowlisted anti-FOUC bootstrap script (zero dynamic input, zero XSS).
const THEME_INIT_SCRIPT = `(function(){try{var k="careergraph.theme";var s=window.localStorage.getItem(k);var d=s==="dark"||(s!=="light"&&window.matchMedia("(prefers-color-scheme: dark)").matches);var r=document.documentElement;if(d){r.classList.add("dark");r.dataset.theme="dark";r.style.colorScheme="dark";}else{r.classList.remove("dark");r.dataset.theme="light";r.style.colorScheme="light";}}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen antialiased">
        <ThemeProvider>
          <PreferencesProvider>
            <I18nProvider>
              <ToastProvider>
                <AppShell>{children}</AppShell>
              </ToastProvider>
            </I18nProvider>
          </PreferencesProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
