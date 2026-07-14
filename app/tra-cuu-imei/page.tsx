import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Shield, Search, CheckCircle2, XCircle, Phone } from "lucide-react";
import { Logo } from "@/components/shared/logo";
import type { Metadata } from "next";

/**
 * Trang PUBLIC tra cứu IMEI - Điểm khác biệt #4
 * Không cần login, SEO friendly, JSON-LD FAQPage schema
 * Rate limit ở middleware: 5 req/phút/IP
 * Không lộ SĐT khách, giá bán, tình trạng máy.
 * Chỉ trả: tên sản phẩm · ngày bắt đầu BH · ngày kết thúc BH · hotline
 */

const HOTLINE_DISPLAY = "0828.17.17.17";
const HOTLINE_TEL = "0828171717";

export const metadata: Metadata = {
  title: "Tra cứu IMEI · Kiểm tra bảo hành máy | Di Động 3 Tốt",
  description:
    "Nhập IMEI để kiểm tra điện thoại có phải mua tại Di Động 3 Tốt và còn bao nhiêu ngày bảo hành. Miễn phí, không cần đăng nhập.",
  alternates: { canonical: "/tra-cuu-imei" },
  openGraph: {
    title: "Tra cứu IMEI Di Động 3 Tốt",
    description: "Kiểm tra máy chính hãng và bảo hành trực tuyến.",
    type: "website",
  },
};

// JSON-LD FAQPage - Google Rich Results
const faqSchema = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: [
    {
      "@type": "Question",
      name: "IMEI là gì và tìm ở đâu?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "IMEI là dãy 15 chữ số định danh duy nhất cho điện thoại. Bạn có thể gọi *#06# trên máy để hiển thị IMEI, hoặc xem trên hộp máy.",
      },
    },
    {
      "@type": "Question",
      name: "Vì sao cần tra cứu IMEI?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Tra cứu IMEI giúp bạn xác thực máy có phải mua tại Di Động 3 Tốt, đồng thời kiểm tra thời hạn bảo hành còn lại.",
      },
    },
    {
      "@type": "Question",
      name: "Máy tôi không hiện kết quả nghĩa là gì?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Nếu tra không có kết quả, có thể máy không phải mua tại Di Động 3 Tốt, hoặc IMEI nhập sai. Vui lòng kiểm tra lại hoặc gọi hotline 0828.17.17.17.",
      },
    },
    {
      "@type": "Question",
      name: "Bảo hành được tính từ ngày nào?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Thời hạn bảo hành được tính từ ngày xuất hoá đơn mua máy tại Di Động 3 Tốt.",
      },
    },
  ],
};

export default function IMEILookupPage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
      />

      <div className="min-h-screen bg-gradient-to-b from-primary/5 to-background">
        {/* Header đơn giản, không cần sidebar (public) */}
        <header className="border-b bg-card">
          <div className="container flex h-16 items-center justify-between">
            <a href="/tra-cuu-imei" className="flex items-center gap-2">
              <Logo withText size={36} />
            </a>

            {/* Hotline — luôn hiện, bấm là quay số */}
            <a
              href={`tel:${HOTLINE_TEL}`}
              className="flex items-center gap-2 rounded-full border border-primary/20 bg-primary/5 px-3 py-1.5 text-sm font-semibold text-primary transition hover:bg-primary/10"
              aria-label={`Gọi hotline ${HOTLINE_DISPLAY}`}
            >
              <Phone className="h-4 w-4" />
              <span className="hidden sm:inline">{HOTLINE_DISPLAY}</span>
              <span className="sm:hidden">Hotline</span>
            </a>
          </div>
        </header>

        <main className="container py-12 md:py-20">
          <div className="mx-auto max-w-2xl text-center">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-primary/10 px-4 py-1.5 text-sm font-medium text-primary">
              <Shield className="h-4 w-4" />
              Cam kết “Hậu mãi tốt nhất” của Di Động 3 Tốt
            </div>
            <h1 className="mb-4 text-4xl font-bold tracking-tight md:text-5xl">
              Tra cứu IMEI &<br />
              <span className="text-primary">Kiểm tra bảo hành</span>
            </h1>
            <p className="mb-8 text-lg text-muted-foreground">
              Nhập IMEI để xác thực máy chính hãng và xem thời hạn bảo hành còn lại.
              Miễn phí, không cần đăng nhập.
            </p>

            {/* Form tra cứu */}
            <form
              action="/tra-cuu-imei/ket-qua"
              method="GET"
              className="mx-auto flex max-w-lg gap-2"
            >
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  name="imei"
                  placeholder="Nhập 15 chữ số IMEI"
                  className="h-12 pl-10 text-center font-mono text-base tracking-wider"
                  inputMode="numeric"
                  pattern="[0-9]{15}"
                  aria-label="Nhập IMEI 15 chữ số"
                  required
                />
              </div>
              <Button type="submit" size="lg">
                Tra cứu
              </Button>
            </form>

            <p className="mt-3 text-xs text-muted-foreground">
              Bấm{" "}
              <kbd className="rounded border bg-secondary px-1.5 py-0.5 font-mono">
                *#06#
              </kbd>{" "}
              trên điện thoại để hiện IMEI
            </p>

            {/* Hotline — dòng phụ, gọn */}
            <p className="mt-2 text-xs text-muted-foreground">
              Cần hỗ trợ?{" "}
              <a
                href={`tel:${HOTLINE_TEL}`}
                className="font-semibold text-primary hover:underline"
              >
                Gọi {HOTLINE_DISPLAY}
              </a>
            </p>
          </div>

          {/* 3 lợi ích */}
          <div className="mx-auto mt-16 grid max-w-4xl gap-6 md:grid-cols-3">
            {[
              {
                icon: CheckCircle2,
                title: "Xác thực chính hãng",
                desc: "Kiểm tra máy có thực sự mua tại Di Động 3 Tốt trong vài giây.",
              },
              {
                icon: Shield,
                title: "Kiểm tra bảo hành",
                desc: "Xem còn bao nhiêu ngày bảo hành, tránh mất quyền lợi.",
              },
              {
                icon: XCircle,
                title: "Chống hàng giả",
                desc: "Bảo vệ bạn khỏi máy trôi nổi không nguồn gốc.",
              },
            ].map((b) => (
              <Card key={b.title}>
                <CardContent className="p-6 text-center">
                  <b.icon className="mx-auto mb-3 h-8 w-8 text-primary" />
                  <h3 className="mb-1 font-semibold">{b.title}</h3>
                  <p className="text-sm text-muted-foreground">{b.desc}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </main>

        <footer className="border-t bg-card">
          <div className="container flex flex-col items-center gap-2 py-6 text-center text-xs text-muted-foreground">
            <a
              href={`tel:${HOTLINE_TEL}`}
              className="inline-flex items-center gap-1.5 font-semibold text-foreground hover:text-primary"
            >
              <Phone className="h-3.5 w-3.5" />
              Hotline {HOTLINE_DISPLAY}
            </a>
            <p>
              © {new Date().getFullYear()} Di Động 3 Tốt. Chất lượng tốt nhất · Giá
              thành tốt nhất · Hậu mãi tốt nhất.
            </p>
          </div>
        </footer>
      </div>
    </>
  );
}