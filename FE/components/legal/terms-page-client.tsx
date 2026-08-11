"use client";

import { useEffect, useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  FileText,
  UserCog,
  CreditCard,
  Ban,
  Copyright,
  LogOut,
  ShieldAlert,
  RefreshCcw,
  Scale,
  Mail,
  CircleCheckBig,
  Clock,
  ChevronRight,
  ArrowUp,
  Printer,
  X,
  Wallet,
  Database,
  Activity,
  TrendingUp,
  Copy,
  Check,
} from "lucide-react";
import Navbar from "@/components/layout/navbar";
import Footer from "@/components/layout/footer";
import { Button } from "@/components/ui/button";

/* ─────────────────────────────────────────────
   Content config
───────────────────────────────────────────── */
const LAST_UPDATED = "03/08/2026";
const SUPPORT_EMAIL = "support@hustlytasker.xyz";

interface SectionDef {
  id: string;
  num: number;
  title: string;
  icon: LucideIcon;
}

const SECTIONS: SectionDef[] = [
  { id: "chap-nhan-dieu-khoan", num: 1, title: "Chấp nhận điều khoản", icon: FileText },
  { id: "tai-khoan-nguoi-dung", num: 2, title: "Tài khoản người dùng", icon: UserCog },
  { id: "goi-dich-vu-va-thanh-toan", num: 3, title: "Gói dịch vụ và thanh toán", icon: CreditCard },
  { id: "su-dung-duoc-phep", num: 4, title: "Sử dụng được phép", icon: Ban },
  { id: "quyen-so-huu-tri-tue", num: 5, title: "Quyền sở hữu trí tuệ", icon: Copyright },
  { id: "cham-dut-dich-vu", num: 6, title: "Chấm dứt dịch vụ", icon: LogOut },
  { id: "gioi-han-trach-nhiem", num: 7, title: "Giới hạn trách nhiệm", icon: ShieldAlert },
  { id: "thay-doi-dieu-khoan", num: 8, title: "Thay đổi điều khoản", icon: RefreshCcw },
  { id: "luat-ap-dung", num: 9, title: "Luật áp dụng", icon: Scale },
  { id: "lien-he", num: 10, title: "Liên hệ", icon: Mail },
];

const ACCOUNT_MUST_DOS = [
  "Cung cấp thông tin chính xác và cập nhật",
  "Không chia sẻ tài khoản với người khác",
  "Báo ngay cho chúng tôi nếu phát hiện truy cập trái phép",
  "Tuân thủ pháp luật Việt Nam khi sử dụng Dịch vụ",
];

const PLAN_SPECS = [
  {
    icon: Wallet,
    label: "Bảng giá",
    desc: 'Niêm yết tại trang "Gói cước" trong ứng dụng, tính bằng Đồng Việt Nam (VND). Giá tham chiếu USD (nếu hiển thị) chỉ để so sánh, quy đổi theo tỷ giá do HustlyTasker công bố và có thể điều chỉnh theo quý.',
  },
  {
    icon: CreditCard,
    label: "Thanh toán",
    desc: "Chuyển khoản ngân hàng qua mã QR. Không tự động trừ tiền — tới kỳ gia hạn, bạn nhận email nhắc và chủ động thanh toán. Số tiền phải trả là số hiển thị tại thời điểm tạo mã thanh toán.",
  },
  {
    icon: Database,
    label: "Hạn mức lưu trữ",
    desc: "Tính theo dung lượng các tệp đang hiển thị trong tài khoản (không tính tệp trong thùng rác).",
  },
  {
    icon: Activity,
    label: "Sử dụng hợp lý",
    desc: "Mỗi gói có định mức phút video xử lý mỗi tháng (ghi trên bảng giá). Vượt định mức kéo dài, chúng tôi sẽ liên hệ trao đổi trước khi áp dụng bất kỳ giới hạn nào.",
  },
  {
    icon: TrendingUp,
    label: "Nâng gói giữa kỳ",
    desc: "Số ngày còn lại của gói cũ được quy đổi theo tỷ lệ giá và cộng vào gói mới (làm tròn có lợi cho bạn).",
  },
];

const EXPIRY_STEPS = [
  { label: "Gói còn hiệu lực", desc: "Hoạt động đầy đủ, không giới hạn." },
  { label: "Hết hạn — 30 ngày đầu", desc: "Chế độ chỉ-đọc: vẫn xem và tải được toàn bộ dữ liệu." },
  { label: "Sau 30 ngày", desc: "Tài khoản bị khoá; dữ liệu vẫn được giữ và khôi phục ngay khi kích hoạt lại gói." },
];

const NOT_ALLOWED = [
  "Sử dụng Dịch vụ cho mục đích bất hợp pháp",
  "Cố gắng phá hoại, hack, hoặc làm gián đoạn hệ thống",
  "Sao chép, bán lại hoặc tái phân phối Dịch vụ",
  "Tải lên nội dung vi phạm bản quyền hoặc gây hại",
  "Tạo nhiều tài khoản để lạm dụng Dịch vụ",
];

/* ─────────────────────────────────────────────
   Small building blocks
───────────────────────────────────────────── */
function SectionHeading({ section }: { section: SectionDef }) {
  const Icon = section.icon;
  return (
    <div className="mb-4 flex items-center gap-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground text-sm font-bold font-heading">
        {section.num}
      </span>
      <h2 className="flex items-center gap-2 text-xl font-bold text-foreground font-heading">
        <Icon className="size-5 text-muted-foreground" aria-hidden />
        {section.title}
      </h2>
    </div>
  );
}

/* ─────────────────────────────────────────────
   Main component
───────────────────────────────────────────── */
export default function TermsPageClient() {
  const [showBackToTop, setShowBackToTop] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const onScroll = () => setShowBackToTop(window.scrollY > 480);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  function handleCopyEmail() {
    navigator.clipboard.writeText(SUPPORT_EMAIL).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  }

  return (
    <div className="flex min-h-full flex-col">
      <style>{`
        @media print {
          .ht-navbar, .ht-navbar-mobile, .terms-back-to-top, .terms-print-btn, footer {
            display: none !important;
          }
          .terms-content { max-width: 100% !important; }
        }
      `}</style>

      <Navbar />

      <main className="flex-1 pt-16">
        {/* ── Hero / header ── */}
        <div className="border-b border-border bg-muted/30">
          <div className="mx-auto max-w-5xl px-4 py-14 sm:px-6 lg:px-8">
            <p className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
              HustlyTasker · Pháp lý
            </p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-foreground font-heading sm:text-4xl">
              Điều khoản dịch vụ
            </h1>
            <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-muted-foreground">
              Điều khoản này áp dụng cho mọi tài khoản đăng ký và sử dụng
              HustlyTasker. Vui lòng đọc kỹ trước khi sử dụng Dịch vụ.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1.5 text-xs font-medium text-muted-foreground">
                <Clock className="size-3.5" aria-hidden />
                Cập nhật lần cuối: {LAST_UPDATED}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1.5 text-xs font-medium text-muted-foreground">
                <FileText className="size-3.5" aria-hidden />
                10 điều khoản
              </span>
              <button
                type="button"
                onClick={() => window.print()}
                className="terms-print-btn inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
              >
                <Printer className="size-3.5" aria-hidden />
                In trang này
              </button>
            </div>
          </div>
        </div>

        {/* ── Content ── */}
        <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="terms-content space-y-14">
            {/* 1. Chấp nhận điều khoản */}
              <section id={SECTIONS[0].id} className="scroll-mt-24">
                <SectionHeading section={SECTIONS[0]} />
                <p className="text-[15px] leading-relaxed text-muted-foreground">
                  Khi đăng ký và sử dụng HustlyTasker (&quot;Dịch vụ&quot;), bạn
                  đồng ý tuân thủ các Điều khoản dịch vụ này. Nếu bạn không
                  đồng ý, vui lòng không sử dụng Dịch vụ.
                </p>
              </section>

              {/* 2. Tài khoản người dùng */}
              <section id={SECTIONS[1].id} className="scroll-mt-24">
                <SectionHeading section={SECTIONS[1]} />
                <p className="text-[15px] leading-relaxed text-muted-foreground">
                  Bạn chịu trách nhiệm bảo mật mật khẩu tài khoản của mình.
                  HustlyTasker không chịu trách nhiệm cho bất kỳ tổn thất nào
                  do bạn không bảo mật tài khoản. Bạn phải:
                </p>
                <ul className="mt-4 space-y-2.5" role="list">
                  {ACCOUNT_MUST_DOS.map((item) => (
                    <li key={item} className="flex items-start gap-2.5 text-[15px] text-foreground">
                      <CircleCheckBig className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                      {item}
                    </li>
                  ))}
                </ul>
              </section>

              {/* 3. Gói dịch vụ và thanh toán */}
              <section id={SECTIONS[2].id} className="scroll-mt-24">
                <SectionHeading section={SECTIONS[2]} />
                <p className="text-[15px] leading-relaxed text-muted-foreground">
                  HustlyTasker hoạt động theo mô hình thuê bao trả phí. Việc sử
                  dụng Dịch vụ yêu cầu một gói đang hiệu lực — kích hoạt bằng
                  thanh toán chuyển khoản, mã dùng thử, hoặc mã quà tặng do
                  HustlyTasker phát hành.
                </p>

                <dl className="mt-5 divide-y divide-border overflow-hidden rounded-xl border border-border">
                  {PLAN_SPECS.map(({ icon: Icon, label, desc }) => (
                    <div key={label} className="flex flex-col gap-2 p-4 sm:flex-row sm:gap-4 sm:p-5">
                      <dt className="flex shrink-0 items-center gap-2 text-sm font-semibold text-foreground sm:w-44">
                        <Icon className="size-4 text-muted-foreground" aria-hidden />
                        {label}
                      </dt>
                      <dd className="text-sm leading-relaxed text-muted-foreground">{desc}</dd>
                    </div>
                  ))}
                </dl>

                {/* Expiry timeline */}
                <div className="mt-6">
                  <p className="mb-4 flex items-center gap-2 text-sm font-semibold text-foreground">
                    <Clock className="size-4 text-muted-foreground" aria-hidden />
                    Khi gói hết hạn
                  </p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {EXPIRY_STEPS.map((step, i) => (
                      <div key={step.label} className="relative rounded-lg border border-border bg-card p-4">
                        <span className="mb-2 inline-flex size-6 items-center justify-center rounded-full bg-muted text-xs font-bold text-foreground">
                          {i + 1}
                        </span>
                        <p className="text-sm font-semibold text-foreground">{step.label}</p>
                        <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">{step.desc}</p>
                        {i < EXPIRY_STEPS.length - 1 && (
                          <ChevronRight
                            className="absolute top-1/2 -right-2.5 hidden size-4 -translate-y-1/2 text-muted-foreground sm:block"
                            aria-hidden
                          />
                        )}
                      </div>
                    ))}
                  </div>
                  <p className="mt-4 text-[15px] leading-relaxed text-muted-foreground">
                    Không hoàn phí cho phần thời gian chưa dùng, trừ trường
                    hợp lỗi từ phía chúng tôi.
                  </p>
                </div>
              </section>

              {/* 4. Sử dụng được phép */}
              <section id={SECTIONS[3].id} className="scroll-mt-24">
                <SectionHeading section={SECTIONS[3]} />
                <p className="text-[15px] leading-relaxed text-muted-foreground">
                  Bạn <span className="font-semibold text-foreground">KHÔNG</span> được:
                </p>
                <ul className="mt-4 space-y-2.5 rounded-xl border border-destructive/30 bg-destructive/10 p-4" role="list">
                  {NOT_ALLOWED.map((item) => (
                    <li key={item} className="flex items-start gap-2.5 text-[15px] text-foreground">
                      <X className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
                      {item}
                    </li>
                  ))}
                </ul>
              </section>

              {/* 5. Quyền sở hữu trí tuệ */}
              <section id={SECTIONS[4].id} className="scroll-mt-24">
                <SectionHeading section={SECTIONS[4]} />
                <p className="mb-4 text-[15px] leading-relaxed text-muted-foreground">
                  Dữ liệu bạn tạo (task, comment, file) thuộc sở hữu của bạn.
                  HustlyTasker chỉ có quyền lưu trữ và xử lý để cung cấp Dịch
                  vụ. Mã nguồn, giao diện, và thương hiệu HustlyTasker là tài
                  sản của chúng tôi.
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border border-border bg-card p-4">
                    <p className="text-sm font-semibold text-foreground">Của bạn</p>
                    <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
                      Task, comment, và file bạn tạo trong HustlyTasker.
                    </p>
                  </div>
                  <div className="rounded-lg border border-border bg-card p-4">
                    <p className="text-sm font-semibold text-foreground">Của chúng tôi</p>
                    <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
                      Mã nguồn, giao diện, và thương hiệu HustlyTasker.
                    </p>
                  </div>
                </div>
              </section>

              {/* 6. Chấm dứt dịch vụ */}
              <section id={SECTIONS[5].id} className="scroll-mt-24">
                <SectionHeading section={SECTIONS[5]} />
                <p className="text-[15px] leading-relaxed text-muted-foreground">
                  Chúng tôi có quyền tạm dừng hoặc xóa tài khoản nếu bạn vi
                  phạm Điều khoản. Bạn có thể xóa tài khoản bất cứ lúc nào
                  trong phần Cài đặt.
                </p>
                <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/10 p-4">
                  <ShieldAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
                  <p className="text-sm leading-relaxed text-foreground">
                    Sau <span className="font-semibold">30 ngày không hoạt động</span>, dữ liệu có thể
                    được xóa vĩnh viễn.
                  </p>
                </div>
              </section>

              {/* 7. Giới hạn trách nhiệm */}
              <section id={SECTIONS[6].id} className="scroll-mt-24">
                <SectionHeading section={SECTIONS[6]} />
                <div className="rounded-xl border border-border bg-muted/40 p-5">
                  <p className="text-[15px] leading-relaxed text-muted-foreground">
                    HustlyTasker được cung cấp &quot;nguyên trạng&quot;. Chúng
                    tôi không bảo đảm Dịch vụ luôn hoạt động không gián đoạn
                    hoặc không có lỗi.
                  </p>
                  <p className="mt-3 text-[15px] leading-relaxed text-foreground">
                    Trách nhiệm tối đa của HustlyTasker không vượt quá{" "}
                    <span className="font-semibold">
                      phí bạn đã trả trong 12 tháng gần nhất
                    </span>
                    .
                  </p>
                </div>
              </section>

              {/* 8. Thay đổi điều khoản */}
              <section id={SECTIONS[7].id} className="scroll-mt-24">
                <SectionHeading section={SECTIONS[7]} />
                <p className="text-[15px] leading-relaxed text-muted-foreground">
                  Chúng tôi có thể cập nhật Điều khoản này. Thay đổi quan
                  trọng sẽ được thông báo qua email{" "}
                  <span className="font-semibold text-foreground">
                    ít nhất 30 ngày
                  </span>{" "}
                  trước khi có hiệu lực. Tiếp tục sử dụng Dịch vụ sau khi thay
                  đổi đồng nghĩa với việc bạn chấp nhận điều khoản mới.
                </p>
              </section>

              {/* 9. Luật áp dụng */}
              <section id={SECTIONS[8].id} className="scroll-mt-24">
                <SectionHeading section={SECTIONS[8]} />
                <p className="text-[15px] leading-relaxed text-muted-foreground">
                  Điều khoản này được điều chỉnh bởi pháp luật Việt Nam, bao
                  gồm Luật Bảo vệ Dữ liệu Cá nhân số 91/2025/QH15 và các quy
                  định liên quan.
                </p>
              </section>

              {/* 10. Liên hệ */}
              <section id={SECTIONS[9].id} className="scroll-mt-24">
                <SectionHeading section={SECTIONS[9]} />
                <div className="flex flex-col items-start justify-between gap-4 rounded-xl border border-border bg-card p-5 sm:flex-row sm:items-center">
                  <div className="flex items-center gap-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted">
                      <Mail className="size-5 text-foreground" aria-hidden />
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-foreground">
                        Mọi câu hỏi vui lòng gửi về
                      </p>
                      <a
                        href={`mailto:${SUPPORT_EMAIL}`}
                        className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                      >
                        {SUPPORT_EMAIL}
                      </a>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" onClick={handleCopyEmail}>
                      {copied ? (
                        <>
                          <Check className="size-3.5" aria-hidden />
                          Đã sao chép
                        </>
                      ) : (
                        <>
                          <Copy className="size-3.5" aria-hidden />
                          Sao chép
                        </>
                      )}
                    </Button>
                    <Button
                      size="sm"
                      nativeButton={false}
                      render={<a href={`mailto:${SUPPORT_EMAIL}`} />}
                    >
                      Gửi email
                    </Button>
                  </div>
                </div>
              </section>
          </div>
        </div>
      </main>

      {/* Back to top */}
      <button
        type="button"
        onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
        aria-label="Về đầu trang"
        className={`terms-back-to-top fixed bottom-6 right-6 z-40 flex size-11 items-center justify-center rounded-full border border-border bg-background text-foreground shadow-lg transition-all hover:bg-muted ${
          showBackToTop ? "opacity-100 translate-y-0" : "pointer-events-none opacity-0 translate-y-2"
        }`}
      >
        <ArrowUp className="size-4.5" aria-hidden />
      </button>

      <Footer />
    </div>
  );
}
