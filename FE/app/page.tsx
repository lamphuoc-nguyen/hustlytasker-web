import type { Metadata } from "next"
import Image from "next/image"
import Link from "next/link"

import PublicPage from "@/components/marketing/public-page"
import TimelineHero from "@/components/marketing/timeline-hero"
import { formatUsd } from "@/lib/format-money"
import { PUBLIC_PLANS, TRIAL_DAYS } from "@/lib/pricing-plans"

export const metadata: Metadata = {
  title: "HustlyTasker — every video, from brief to paid",
  description:
    "Project software for video agencies and studios: plan each job, review cuts with your client, pay your editors and send the invoice.",
}

/** One stage of a job, in the order the timeline shows them. Each row of the page explains one of them. */
/** `clip` is the timeline stage the row explains — its swatch uses the hero's own clip classes (tl-*). */
const STAGES: { title: string; clip: string; clipLabel: string; desc: string; points: string[] }[] = [
  {
    title: "Plan the job",
    clip: "tl-brief",
    clipLabel: "Brief",
    desc: "Every video is a task with a brief, a deadline and an editor, filed under its client and month.",
    points: ["Projects by client and month", "Bulk-create a batch of videos", "Task marketplace for open jobs"],
  },
  {
    title: "Get the client's sign-off",
    clip: "tl-review",
    clipLabel: "Client review",
    desc: "Upload a cut and send a review link. The client watches, comments and approves — no account needed.",
    points: ["Password-protected review links", "Every version kept (side-by-side compare on Agency and Scale)", "Approval moves the task on by itself"],
  },
  {
    title: "Give clients their own door",
    clip: "tl-brief",
    clipLabel: "New request",
    desc: "A portal per client where they send new requests, follow progress and download finished files.",
    points: ["Request intake on Agency and Scale", "Your logo and colors", "Files, invoices and messages in one place"],
  },
  {
    title: "Pay your editors",
    clip: "tl-paid",
    clipLabel: "Editors' pay",
    desc: "What each editor delivered becomes their pay for the period — no tallying from chat history.",
    points: ["Each editor's tasks and amounts in one list", "Lock a pay period once it's paid", "Payroll export on Agency and Scale"],
  },
  {
    title: "Bill the client",
    clip: "tl-paid",
    clipLabel: "Invoiced",
    desc: "Approved work turns into an invoice. Record payments and deposits, and see what each client owes.",
    points: ["Invoices from finished tasks", "Deposits and part payments", "Revenue by client and month"],
  },
]

/**
 * The public home page — what Paddle's domain review and a first-time visitor see. The hero is a month of jobs drawn
 * as an editing timeline; the rows under it walk the same stages a job moves through.
 */
export default function Home() {
  const fromUsd = Math.min(...PUBLIC_PLANS.map((p) => p.annualMonthlyUsd))

  return (
    <PublicPage>
      <section className="mx-auto max-w-6xl px-4 pt-16 pb-10 sm:px-6 sm:pt-24 lg:px-8">
        <h1 className="max-w-4xl font-heading text-[2.6rem] leading-[1.05] font-bold tracking-[-0.03em] text-foreground sm:text-6xl">
          Every video, from brief to paid.
        </h1>
        <p className="mt-6 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          HustlyTasker is project software for video agencies and studios. Plan each job, review cuts with your client, pay
          your editors and send the invoice — one track per job instead of a spreadsheet, a chat group and a folder of
          screenshots.
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Link
            href="/signup"
            className="rounded-lg bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition-[filter] hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
          >
            Start {TRIAL_DAYS}-day free trial
          </Link>
          <Link
            href="/pricing"
            className="rounded-lg border border-border px-6 py-3 text-sm font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
          >
            See pricing
          </Link>
          <p className="text-sm text-muted-foreground sm:ml-2">
            No card needed. Plans from {formatUsd(fromUsd)} a month, billed yearly.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 pb-20 sm:px-6 lg:px-8">
        <TimelineHero />
      </section>

      <section className="border-t border-border bg-card">
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:px-8">
          <div className="grid gap-6 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-12">
            <h2 className="font-heading text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
              Where your team works every day
            </h2>
            <p className="max-w-xl text-[15px] leading-relaxed text-muted-foreground md:pt-2">
              Every video in one list, grouped by where it stands — to do, in progress, in revision, waiting for approval —
              with its editor and deadline. Switch to a board or a calendar when you&apos;d rather see it that way.
            </p>
          </div>
          <figure className="mt-10">
            <div className="overflow-hidden rounded-xl border border-border shadow-[0_24px_60px_-30px_rgba(25,26,23,0.35)]">
              <Image
                src="/marketing/app-tasks-light.png"
                alt="The HustlyTasker task list: tasks grouped into To do, In progress and In revisions, each with its editor and deadline."
                width={2880}
                height={1800}
                sizes="(min-width: 1152px) 1088px, 100vw"
                className="block h-auto w-full dark:hidden"
              />
              <Image
                src="/marketing/app-tasks-dark.png"
                alt="The HustlyTasker task list: tasks grouped into To do, In progress and In revisions, each with its editor and deadline."
                width={2880}
                height={1800}
                sizes="(min-width: 1152px) 1088px, 100vw"
                className="hidden h-auto w-full dark:block"
              />
            </div>
            <figcaption className="mt-3 text-sm text-muted-foreground">
              A sample studio&apos;s task list. Names and jobs are examples.
            </figcaption>
          </figure>
        </div>
      </section>

      <section className="border-t border-border">
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:px-8">
          <h2 className="max-w-xl font-heading text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            What happens on each track
          </h2>
          <ol className="mt-12">
            {STAGES.map(({ title, clip, clipLabel, desc, points }) => (
              <li
                key={title}
                className="grid gap-4 border-t border-border py-8 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-12"
              >
                <div>
                  <p className="flex items-center gap-2 text-[13px] text-muted-foreground">
                    <span aria-hidden className={`${clip} inline-block h-2.5 w-5 rounded-[3px]`} />
                    {clipLabel}
                  </p>
                  <h3 className="mt-2 font-heading text-xl font-semibold text-foreground sm:text-2xl">{title}</h3>
                </div>
                <div>
                  <p className="max-w-xl text-[15px] leading-relaxed text-muted-foreground">{desc}</p>
                  <ul className="mt-4 flex flex-wrap gap-2" role="list">
                    {points.map((point) => (
                      <li key={point} className="rounded-full border border-border px-3 py-1 text-[13px] text-foreground">
                        {point}
                      </li>
                    ))}
                  </ul>
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-4 max-w-2xl border-t border-border pt-8 text-[15px] leading-relaxed text-muted-foreground">
            Also included: Google Drive and Dropbox folder scanning for delivered files and notifications for your team
            and clients. On Agency and Scale, MCP lets AI assistants read and update your tasks.
          </p>
        </div>
      </section>

      <section className="border-t border-border bg-card">
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h2 className="font-heading text-3xl font-bold tracking-tight text-foreground sm:text-4xl">Priced by team size</h2>
            <Link href="/pricing" className="text-sm font-semibold text-foreground underline underline-offset-4">
              Compare plans
            </Link>
          </div>
          <div className="mt-10 grid divide-y divide-border border-y border-border md:grid-cols-3 md:divide-x md:divide-y-0">
            {PUBLIC_PLANS.map((plan) => (
              <div key={plan.code} className="py-6 md:px-6 md:first:pl-0 md:last:pr-0">
                <h3 className="font-heading text-lg font-semibold text-foreground">{plan.label}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{plan.tagline}</p>
                <p className="mt-4 font-heading text-3xl font-bold text-foreground">
                  {formatUsd(plan.monthlyUsd)}
                  <span className="text-sm font-normal text-muted-foreground"> a month</span>
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {plan.seatsIncluded} seats, {plan.storage} storage, {plan.video.replace(" review", "")}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-col items-start gap-6 px-4 py-20 sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8">
          <h2 className="max-w-xl font-heading text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            Put this month&apos;s jobs on one timeline.
          </h2>
          <Link
            href="/signup"
            className="shrink-0 rounded-lg bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition-[filter] hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
          >
            Start {TRIAL_DAYS}-day free trial
          </Link>
        </div>
      </section>
    </PublicPage>
  )
}
