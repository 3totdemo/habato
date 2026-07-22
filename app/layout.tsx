import type { Metadata, Viewport } from "next";
import { Be_Vietnam_Pro, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/providers"
import { SWRegister } from "@/components/shared/sw-register"
import { SHOP } from "@/lib/shop-config"

// Font Be Vietnam Pro - tối ưu tiếng Việt có dấu, khác Inter chung chung
const beVietnam = Be_Vietnam_Pro({
  subsets: ["vietnamese", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-be-vietnam",
  display: "swap",
});

// JetBrains Mono cho IMEI, SKU, số liệu
const jetbrains = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "700"],
  variable: "--font-jetbrains",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(`https://${SHOP.domain}`),
  title: {
    default: `${SHOP.name} — ${SHOP.slogan}`,
    template: `%s | ${SHOP.name}`,
  },
  description:
    `Hệ thống bán và bảo hành điện thoại chính hãng ${SHOP.name}. Tra cứu IMEI, kiểm tra bảo hành trực tuyến.`,
  keywords: [SHOP.name, "tra cứu IMEI", "bảo hành điện thoại", "điện thoại chính hãng"],
  openGraph: {
    type: "website",
    locale: "vi_VN",
    url: `https://${SHOP.domain}`,
    siteName: SHOP.name,
    title: `${SHOP.name} — ${SHOP.slogan}`,
    description: "Điện thoại chính hãng, giá tốt nhất, hậu mãi trọn đời.",
  },
  robots: { index: true, follow: true },
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: SHOP.shortName,
  },
  icons: {
    icon: "/favicon.svg",
    apple: "/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#B45309",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" className={`${beVietnam.variable} ${jetbrains.variable}`}>
      <body className="min-h-screen bg-background font-sans antialiased">
        <Providers>{children}</Providers>
        <SWRegister />
      </body>
    </html>
  );
}