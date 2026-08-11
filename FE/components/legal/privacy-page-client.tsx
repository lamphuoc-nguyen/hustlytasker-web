"use client";

import { useEffect, useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  Database,
  UserRound,
  FileText,
  Server,
  Settings,
  ShieldCheck,
  Lock,
  Ban,
  History,
  KeyRound,
  Cookie,
  Network,
  Cloud,
  Send,
  Bot,
  Gauge,
  Search,
  ListChecks,
  CircleCheckBig,
  Archive,
  Trash2,
  Clock3,
  Timer,
  Baby,
  RefreshCcw,
  Mail,
  Clock,
  ArrowUp,
  Printer,
  Copy,
  Check,
} from "lucide-react";
import Navbar from "@/components/layout/navbar";
import Footer from "@/components/layout/footer";
import { Button } from "@/components/ui/button";

/* ─────────────────────────────────────────────
   Content config
───────────────────────────────────────────── */
const LAST_UPDATED = "08/05/2026";
const PRIVACY_EMAIL = "privacy@hustlytasker.xyz";
const SUPPORT_EMAIL = "support@hustlytasker.xyz";
const PRIVACY_PATH = "/legal/privacy";

interface SectionDef {
  id: string;
  num: number;
  title: string;
  icon: LucideIcon;
}

const SECTIONS: SectionDef[] = [
  { id: "du-lieu-thu-thap", num: 1, title: "Dữ liệu chúng tôi thu thập", icon: Database },
  { id: "cach-dung-du-lieu", num: 2, title: "Cách chúng tôi dùng dữ liệu", icon: Settings },
  { id: "bao-mat-du-lieu", num: 3, title: "Bảo mật dữ liệu", icon: ShieldCheck },
  { id: "cookie-va-luu-tru", num: 4, title: "Cookie và lưu trữ", icon: Cookie },
  { id: "chia-se-ben-thu-ba", num: 5, title: "Chia sẻ với bên thứ ba", icon: Network },
  { id: "quyen-cua-ban", num: 6, title: "Quyền của bạn (PDPL Việt Nam)", icon: ListChecks },
  { id: "luu-tru-du-lieu", num: 7, title: "Lưu trữ dữ liệu", icon: Archive },
  { id: "tre-em", num: 8, title: "Trẻ em dưới 16 tuổi", icon: Baby },
  { id: "thay-doi-chinh-sach", num: 9, title: "Thay đổi chính sách", icon: RefreshCcw },
  { id: "lien-he", num: 10, title: "Liên hệ", icon: Mail },
];

const DATA_GROUPS = [
  {
    icon: UserRound,
    label: "Thông tin tài khoản",
    items: ["Email, tên hiển thị, mật khẩu (đã hash)", "Số điện thoại (tùy chọn)", "Avatar (nếu bạn upload)"],
  },
  {
    icon: FileText,
    label: "Dữ liệu sử dụng",
    items: ["Tasks, comments, files bạn tạo", "Thông tin thành viên trong workspace", "Lịch sử làm việc và performance metrics"],
  },
  {
    icon: Server,
    label: "Dữ liệu kỹ thuật",
    items: ["IP address, User Agent (cho audit log + chống brute-force)", "Thời gian đăng nhập, thiết bị truy cập", "Cookie phiên (session) để duy trì đăng nhập"],
  },
];

const DATA_USAGE = [
  "Cung cấp và vận hành Dịch vụ",
  "Xác thực danh tính khi đăng nhập",
  "Gửi email thông báo (task assigned, deadline, ...)",
  "Phân tích để cải thiện sản phẩm",
  "Phòng chống gian lận, spam, và lạm dụng",
  "Tuân thủ pháp luật khi có yêu cầu hợp lệ",
];

const SECURITY_MEASURES = [
  { icon: Lock, label: "Hash mật khẩu", desc: "Mật khẩu được hash bằng bcrypt cost 12 — không thể đọc được plaintext." },
  { icon: ShieldCheck, label: "Mã hóa kết nối", desc: "Kết nối HTTPS/TLS bắt buộc cho mọi giao tiếp." },
  { icon: Database, label: "Cách ly dữ liệu", desc: "Database isolation theo workspace — không lộ dữ liệu giữa các tổ chức." },
  { icon: Ban, label: "Chống brute-force", desc: 'Kiểm tra đăng nhập chống brute-force (5 lần sai → khóa 15 phút).' },
  { icon: History, label: "Audit log", desc: "Audit log immutable cho mọi hành động quan trọng." },
  { icon: KeyRound, label: "OTP đặt lại mật khẩu", desc: "Hash SHA-256, hết hạn 10 phút, tối đa 5 lần thử." },
];

const COOKIES = [
  { name: "session", desc: 'JWT phiên đăng nhập (httpOnly, Secure, SameSite=Lax).', duration: '7 ngày (30 ngày nếu "Ghi nhớ")' },
  { name: "tracking_session_id", desc: "UUID phiên ngắn cho analytics.", duration: "30 phút" },
  { name: "NEXT_LOCALE", desc: "Ngôn ngữ ưa thích cho client portal.", duration: "Không giới hạn" },
];

const VENDORS = [
  { icon: Cloud, name: "Vercel", role: "Hosting (Mỹ, EU)" },
  { icon: Database, name: "Neon", role: "Database PostgreSQL (Mỹ)" },
  { icon: Send, name: "Resend", role: "Gửi email transactional" },
  { icon: Bot, name: "Vercel BotID", role: "Chống bot signup (passive detection)" },
  { icon: Gauge, name: "Upstash Redis", role: "Rate limiting" },
  { icon: Search, name: "Have I Been Pwned", role: "Kiểm tra password leak (k-anonymity, không gửi password)" },
];

const PDPL_RIGHTS = [
  "Xem dữ liệu cá nhân chúng tôi đang lưu trữ",
  "Sửa thông tin không chính xác",
  "Xóa tài khoản và toàn bộ dữ liệu",
  "Rút lại sự đồng ý xử lý dữ liệu",
  "Phản đối việc xử lý nhất định",
  "Khiếu nại với cơ quan có thẩm quyền",
];

const RETENTION = [
  { icon: Clock3, label: "Tài khoản đang hoạt động", desc: "Dữ liệu được lưu trong suốt thời gian tài khoản còn hoạt động." },
  { icon: Trash2, label: "Sau khi xóa tài khoản", desc: "Dữ liệu được xóa trong vòng 30 ngày." },
  { icon: History, label: "Audit log", desc: "Lưu 90 ngày để phục vụ bảo mật." },
  { icon: ShieldCheck, label: "Login attempts", desc: "Lưu 90 ngày." },
  { icon: Timer, label: "Email tokens & OTP", desc: "Xóa ngay sau khi hết hạn." },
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

function ContactCard({ label, email }: { label: string; email: string }) {
  const [copied, setCopied] = useState(false);

  function handleCopy() {
    navigator.clipboard.writeText(email).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  }

  return (
    <div className="flex flex-col items-start justify-between gap-4 rounded-xl border border-border bg-card p-5 sm:flex-row sm:items-center">
      <div className="flex items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted">
          <Mail className="size-5 text-foreground" aria-hidden />
        </span>
        <div>
          <p className="text-sm font-semibold text-foreground">{label}</p>
          <a
            href={`mailto:${email}`}
            className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            {email}
          </a>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" onClick={handleCopy}>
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
        <Button size="sm" nativeButton={false} render={<a href={`mailto:${email}`} />}>
          Gửi email
        </Button>
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────
   Main component
───────────────────────────────────────────── */
export default function PrivacyPageClient() {
  const [showBackToTop, setShowBackToTop] = useState(false);

  useEffect(() => {
    const onScroll = () => setShowBackToTop(window.scrollY > 480);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <div className="flex min-h-full flex-col">
      <style>{`
        @media print {
          .ht-navbar, .ht-navbar-mobile, .privacy-back-to-top, .privacy-print-btn, footer {
            display: none !important;
          }
          .privacy-content { max-width: 100% !important; }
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
              Chính sách bảo mật
            </h1>
            <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-muted-foreground">
              Chính sách này giải thích HustlyTasker thu thập, sử dụng, và bảo
              vệ dữ liệu cá nhân của bạn như thế nào.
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
                className="privacy-print-btn inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
              >
                <Printer className="size-3.5" aria-hidden />
                In trang này
              </button>
            </div>
          </div>
        </div>

        {/* ── Content ── */}
        <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="privacy-content space-y-14">
              {/* 1. Dữ liệu chúng tôi thu thập */}
              <section id={SECTIONS[0].id} className="scroll-mt-24">
                <SectionHeading section={SECTIONS[0]} />
                <p className="mb-5 text-[15px] leading-relaxed text-muted-foreground">
                  Khi bạn dùng HustlyTasker, chúng tôi thu thập:
                </p>
                <div className="space-y-4">
                  {DATA_GROUPS.map(({ icon: Icon, label, items }) => (
                    <div key={label} className="rounded-xl border border-border bg-card p-4 sm:p-5">
                      <p className="mb-2.5 flex items-center gap-2 text-sm font-semibold text-foreground">
                        <Icon className="size-4 text-muted-foreground" aria-hidden />
                        {label}
                      </p>
                      <ul className="space-y-1.5" role="list">
                        {items.map((item) => (
                          <li key={item} className="pl-6 text-sm leading-relaxed text-muted-foreground before:float-left before:-ml-6 before:content-['–_']">
                            {item}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </section>

              {/* 2. Cách chúng tôi dùng dữ liệu */}
              <section id={SECTIONS[1].id} className="scroll-mt-24">
                <SectionHeading section={SECTIONS[1]} />
                <ul className="space-y-2.5" role="list">
                  {DATA_USAGE.map((item) => (
                    <li key={item} className="flex items-start gap-2.5 text-[15px] text-foreground">
                      <CircleCheckBig className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                      {item}
                    </li>
                  ))}
                </ul>
              </section>

              {/* 3. Bảo mật dữ liệu */}
              <section id={SECTIONS[2].id} className="scroll-mt-24">
                <SectionHeading section={SECTIONS[2]} />
                <dl className="divide-y divide-border overflow-hidden rounded-xl border border-border">
                  {SECURITY_MEASURES.map(({ icon: Icon, label, desc }) => (
                    <div key={label} className="flex flex-col gap-2 p-4 sm:flex-row sm:gap-4 sm:p-5">
                      <dt className="flex shrink-0 items-center gap-2 text-sm font-semibold text-foreground sm:w-52">
                        <Icon className="size-4 text-muted-foreground" aria-hidden />
                        {label}
                      </dt>
                      <dd className="text-sm leading-relaxed text-muted-foreground">{desc}</dd>
                    </div>
                  ))}
                </dl>
              </section>

              {/* 4. Cookie và lưu trữ */}
              <section id={SECTIONS[3].id} className="scroll-mt-24">
                <SectionHeading section={SECTIONS[3]} />
                <p className="mb-4 text-[15px] leading-relaxed text-muted-foreground">
                  Chúng tôi sử dụng các cookie sau:
                </p>
                <div className="overflow-x-auto rounded-xl border border-border">
                  <table className="w-full min-w-[520px] text-left text-sm">
                    <thead>
                      <tr className="border-b border-border bg-muted/40">
                        <th scope="col" className="px-4 py-3 font-semibold text-foreground">Cookie</th>
                        <th scope="col" className="px-4 py-3 font-semibold text-foreground">Mục đích</th>
                        <th scope="col" className="px-4 py-3 font-semibold text-foreground">Thời hạn</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {COOKIES.map((c) => (
                        <tr key={c.name}>
                          <td className="whitespace-nowrap px-4 py-3 font-mono text-[13px] text-foreground">{c.name}</td>
                          <td className="px-4 py-3 text-muted-foreground">{c.desc}</td>
                          <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">{c.duration}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* 5. Chia sẻ với bên thứ ba */}
              <section id={SECTIONS[4].id} className="scroll-mt-24">
                <SectionHeading section={SECTIONS[4]} />
                <p className="mb-5 text-[15px] leading-relaxed text-muted-foreground">
                  Chúng tôi{" "}
                  <span className="font-semibold text-foreground">KHÔNG bán</span>{" "}
                  dữ liệu cá nhân của bạn. Chỉ chia sẻ với các nhà cung cấp
                  dịch vụ vận hành thiết yếu:
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {VENDORS.map(({ icon: Icon, name, role }) => (
                    <div key={name} className="flex items-start gap-3 rounded-lg border border-border bg-card p-4">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted">
                        <Icon className="size-4 text-foreground" aria-hidden />
                      </span>
                      <div>
                        <p className="text-sm font-semibold text-foreground">{name}</p>
                        <p className="mt-0.5 text-[13px] leading-relaxed text-muted-foreground">{role}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* 6. Quyền của bạn (PDPL Việt Nam) */}
              <section id={SECTIONS[5].id} className="scroll-mt-24">
                <SectionHeading section={SECTIONS[5]} />
                <p className="mb-4 text-[15px] leading-relaxed text-muted-foreground">
                  Theo Luật Bảo vệ Dữ liệu Cá nhân số 91/2025/QH15, bạn có quyền:
                </p>
                <ul className="mb-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2" role="list">
                  {PDPL_RIGHTS.map((item) => (
                    <li key={item} className="flex items-start gap-2.5 text-[15px] text-foreground">
                      <CircleCheckBig className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                      {item}
                    </li>
                  ))}
                </ul>
                <div className="rounded-xl border border-border bg-muted/40 p-4">
                  <p className="text-sm leading-relaxed text-foreground">
                    Để thực hiện các quyền trên, vui lòng email{" "}
                    <a href={`mailto:${PRIVACY_EMAIL}`} className="font-semibold underline-offset-4 hover:underline">
                      {PRIVACY_EMAIL}
                    </a>{" "}
                    với chủ đề <span className="font-semibold">&quot;Yêu cầu PDPL&quot;</span>.
                  </p>
                </div>
              </section>

              {/* 7. Lưu trữ dữ liệu */}
              <section id={SECTIONS[6].id} className="scroll-mt-24">
                <SectionHeading section={SECTIONS[6]} />
                <dl className="divide-y divide-border overflow-hidden rounded-xl border border-border">
                  {RETENTION.map(({ icon: Icon, label, desc }) => (
                    <div key={label} className="flex flex-col gap-2 p-4 sm:flex-row sm:gap-4 sm:p-5">
                      <dt className="flex shrink-0 items-center gap-2 text-sm font-semibold text-foreground sm:w-52">
                        <Icon className="size-4 text-muted-foreground" aria-hidden />
                        {label}
                      </dt>
                      <dd className="text-sm leading-relaxed text-muted-foreground">{desc}</dd>
                    </div>
                  ))}
                </dl>
              </section>

              {/* 8. Trẻ em dưới 16 tuổi */}
              <section id={SECTIONS[7].id} className="scroll-mt-24">
                <SectionHeading section={SECTIONS[7]} />
                <div className="flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/10 p-4">
                  <Baby className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
                  <p className="text-sm leading-relaxed text-foreground">
                    HustlyTasker không dành cho người dưới{" "}
                    <span className="font-semibold">16 tuổi</span>. Nếu phát
                    hiện tài khoản của trẻ em, chúng tôi sẽ xóa ngay lập tức.
                  </p>
                </div>
              </section>

              {/* 9. Thay đổi chính sách */}
              <section id={SECTIONS[8].id} className="scroll-mt-24">
                <SectionHeading section={SECTIONS[8]} />
                <p className="text-[15px] leading-relaxed text-muted-foreground">
                  Chúng tôi có thể cập nhật Chính sách này. Thay đổi quan
                  trọng sẽ được thông báo qua email{" "}
                  <span className="font-semibold text-foreground">
                    ít nhất 30 ngày
                  </span>{" "}
                  trước. Phiên bản hiện tại luôn có tại:{" "}
                  <code className="rounded-md border border-border bg-muted px-1.5 py-0.5 font-mono text-[13px] text-foreground">
                    {PRIVACY_PATH}
                  </code>
                </p>
              </section>

              {/* 10. Liên hệ */}
              <section id={SECTIONS[9].id} className="scroll-mt-24">
                <SectionHeading section={SECTIONS[9]} />
                <div className="space-y-3">
                  <ContactCard label="Câu hỏi về quyền riêng tư" email={PRIVACY_EMAIL} />
                  <ContactCard label="Hỗ trợ chung" email={SUPPORT_EMAIL} />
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
        className={`privacy-back-to-top fixed bottom-6 right-6 z-40 flex size-11 items-center justify-center rounded-full border border-border bg-background text-foreground shadow-lg transition-all hover:bg-muted ${
          showBackToTop ? "opacity-100 translate-y-0" : "pointer-events-none opacity-0 translate-y-2"
        }`}
      >
        <ArrowUp className="size-4.5" aria-hidden />
      </button>

      <Footer />
    </div>
  );
}
