import type { Metadata, Viewport } from "next";
import { Be_Vietnam_Pro, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/providers"
import { SWRegister } from "@/components/shared/sw-register"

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
  metadataBase: new URL("https://3totmobile.vn"),
  title: {
    default: "3 Tốt Mobile — Chất lượng tốt nhất · Giá thành tốt nhất · Hậu mãi tốt nhất",
    template: "%s | 3 Tốt Mobile",
  },
  description:
    "Hệ thống bán và bảo hành điện thoại chính hãng 3 Tốt Mobile. Tra cứu IMEI, kiểm tra bảo hành trực tuyến.",
  keywords: ["3 Tốt Mobile", "tra cứu IMEI", "bảo hành điện thoại", "điện thoại chính hãng"],
  openGraph: {
    type: "website",
    locale: "vi_VN",
    url: "https://3totmobile.vn",
    siteName: "3 Tốt Mobile",
    title: "3 Tốt Mobile — Chất lượng tốt nhất · Giá thành tốt nhất · Hậu mãi tốt nhất",
    description: "Điện thoại chính hãng, giá tốt nhất, hậu mãi trọn đời.",
  },
  robots: { index: true, follow: true },
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "3 Tốt",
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