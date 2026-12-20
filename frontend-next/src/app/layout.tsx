import type { Metadata, Viewport } from "next";
import { Toaster } from "sonner";
import { BRAND } from "@/lib/brand";
import Providers from "./providers";
import "./globals.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#111215",
};

export const metadata: Metadata = {
  title: `${BRAND.name} — ${BRAND.tagline}`,
  description: BRAND.description,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="font-sans antialiased bg-canvas text-ink selection:bg-emerald-500/25 selection:text-emerald-200">
        <Providers>
          {children}
          <Toaster
            position="bottom-right"
            theme="dark"
            closeButton
            richColors
            offset={16}
            mobileOffset={84}
            toastOptions={{
              style: {
                background: "#181A1F",
                border: "1px solid #272B34",
                color: "#F3F4F6",
              },
            }}
          />
        </Providers>
      </body>
    </html>
  );
}
