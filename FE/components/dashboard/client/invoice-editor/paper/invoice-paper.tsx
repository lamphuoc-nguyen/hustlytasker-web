"use client"

import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react"
import { AlertCircle, CheckCircle2, TriangleAlert } from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"

import { fieldIssue, useEditor, type TextField } from "../editor-context"
import { COPY } from "../invoice-copy"
import type { FigureMismatch } from "../invoice-math"
import { LIMITS } from "../invoice-validation"
import { PAPER } from "../paper-metrics"
import { formatSheetAmount, sheetDueLabel, SHEET_LABELS } from "../sheet-format"
import { EditableText, FieldMessage, PaperButton, PaperContext, usePaper, type PaperLayout, type PaperMode } from "./editable-text"
import { LineItems } from "./line-items"
import { DiscountRow, DueDateField, IssueDateField, TaxRow, TotalsRowShell } from "./paper-popovers"

/**
 * The invoice as a sheet of paper (UX-SPEC §5): white with light tokens in both themes (`.light`), the PDF's
 * sections in the PDF's order, its labels, type sizes, column ratios and spacing (paper-metrics.ts). In Edit every
 * printed region is a field; in Preview it is exactly what the PDF prints — no placeholder, chip, handle or badge.
 * `stacked` is the phone's one-column version of the same regions.
 */

const LABEL: CSSProperties = { fontSize: PAPER.size.label, fontWeight: 700, color: PAPER.color.label }

/** The paper's 9 pt label (12 px) in every layout: the phone's stacked one used to shrink it to 11 px (WP3.D floor). */
function Label({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={className} style={LABEL}>
      {children}
    </div>
  )
}

/** The paper's own scroll-safe focus target and landmark. */
export function InvoicePaper({ mode, layout }: { mode: PaperMode; layout: PaperLayout }) {
  const { client } = useEditor()
  const sheet = layout === "sheet"
  const style: CSSProperties = sheet
    ? {
        width: PAPER.width,
        minHeight: PAPER.height,
        padding: PAPER.margin,
        fontFamily: PAPER.font,
        fontSize: PAPER.size.body,
        lineHeight: PAPER.lineHeight,
        color: PAPER.color.text,
      }
    : { fontFamily: PAPER.font, fontSize: 15, lineHeight: 1.45, color: PAPER.color.text }
  return (
    <PaperContext.Provider value={{ mode, layout }}>
      <section
        aria-label={mode === "edit" ? COPY.aPaperEdit : COPY.aPaperPreview(client.name)}
        data-paper={mode}
        data-layout={layout}
        className={cn(
          "light relative bg-white text-black",
          sheet
            ? "rounded-[2px] shadow-[0_1px_3px_rgb(0_0_0/0.10),0_12px_32px_-8px_rgb(0_0_0/0.18)] ring-1 ring-black/5"
            : "flex flex-col gap-5 rounded-md p-5 shadow-sm ring-1 ring-black/5 [&_input:focus]:text-[16px] [&_textarea:focus]:text-[16px]",
        )}
        style={style}
      >
        {sheet ? (
          <>
            <div className="grid" style={{ gridTemplateColumns: `${PAPER.header.columns.join("px ")}px`, marginBottom: PAPER.header.gap }}>
              <IssuerBlock />
              <TitleField />
            </div>
            <div className="grid" style={{ gridTemplateColumns: `${PAPER.parties.columns.join("px ")}px`, marginBottom: PAPER.parties.gap }}>
              <BillToBlock />
              <MetaBlock />
            </div>
            <LineItems />
            <PaperTotals />
            <TextBlock field="notes" label={SHEET_LABELS.notes} />
            <TextBlock field="terms" label={SHEET_LABELS.terms} />
            <PaymentInfo />
            {mode === "edit" && <PageGuides />}
          </>
        ) : (
          <>
            <div className="flex items-start justify-between gap-3">
              <TitleField />
              <NumberField />
            </div>
            <IssuerBlock />
            <BillToBlock />
            <MetaBlock />
            <LineItems />
            <PaperTotals />
            <TextBlock field="notes" label={SHEET_LABELS.notes} />
            <TextBlock field="terms" label={SHEET_LABELS.terms} />
            <PaymentInfo />
          </>
        )}
      </section>
    </PaperContext.Provider>
  )
}

/**
 * Edit only, never printed (UX-SPEC §5.1): the sheet is one continuous page, so a long invoice gets a dashed guide
 * where the PDF's next page starts — every page holds its height minus the top and bottom margins.
 */
function PageGuides() {
  // An overlay as tall as the sheet: it measures itself (a parent ref isn't attached yet when a child's effect runs).
  const overlay = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState(0)
  useLayoutEffect(() => {
    const el = overlay.current
    if (!el) return
    setHeight(el.offsetHeight)
    if (typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver(() => setHeight(el.offsetHeight))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const perPage = PAPER.height - 2 * PAPER.margin
  const guides: number[] = []
  for (let top = PAPER.margin + perPage; top < height - PAPER.margin; top += perPage) guides.push(top)
  return (
    <div ref={overlay} data-editor-only aria-hidden className="pointer-events-none absolute inset-0">
      {guides.map((top, index) => (
        <div
          key={top}
          data-page-guide
          className="absolute inset-x-0 border-t border-dashed border-[rgb(200,200,195)]"
          style={{ top }}
        >
          <span className="absolute top-[-8px] left-[8px] bg-white px-1 font-sans text-xs leading-[16px] text-[rgb(130,130,130)]">
            {COPY.pageGuide(index + 2)}
          </span>
        </div>
      ))}
    </div>
  )
}

function IssuerBlock() {
  const { doc, actions, issues, defaults, issuerNamePending, profile } = useEditor()
  const { mode } = usePaper()
  const printedName = doc.issuer.name || defaults.issuerName || profile?.beneficiaryName || ""
  return (
    <div className="flex min-w-0 flex-col" data-section="issuer">
      {mode === "edit" && issuerNamePending && !doc.issuer.name ? (
        <Skeleton className="my-[3px] h-[14px] w-[120px] bg-[rgb(235,235,230)]" aria-hidden />
      ) : (
        <EditableText
          field="issuer.name"
          value={doc.issuer.name}
          // A name on the sheet shows as itself; a blank one shows (and prints) the agency's name. Only a blank field takes
          // the default, so leaving the prefilled name untouched never blanks it.
          defaultText={
            doc.issuer.name ? undefined : mode === "edit" ? defaults.issuerName || undefined : printedName || undefined
          }
          onCommit={(value) => actions.setParty("issuer", "name", value)}
          label={COPY.aIssuerName}
          placeholder={COPY.issuerNameEmpty}
          maxLength={LIMITS.short}
          className="font-bold"
          issue={fieldIssue(issues, "issuer.name")}
        />
      )}
      <EditableText
        field="issuer.address"
        value={doc.issuer.address}
        onCommit={(value) => actions.setParty("issuer", "address", value)}
        label={COPY.aIssuerAddress}
        placeholder={COPY.issuerAddress}
        maxLength={LIMITS.long}
        multiline
        issue={fieldIssue(issues, "issuer.address")}
      />
      <EditableText
        field="issuer.email"
        type="email"
        value={doc.issuer.email}
        onCommit={(value) => actions.setParty("issuer", "email", value)}
        label={COPY.aIssuerEmail}
        placeholder={COPY.issuerEmail}
        maxLength={LIMITS.email}
        issue={fieldIssue(issues, "issuer.email")}
      />
    </div>
  )
}

function TitleField() {
  const { doc, actions, issues } = useEditor()
  const { layout } = usePaper()
  // Noto Sans Bold 22 pt on the sheet (the PDF's title); 24 px on the phone layout.
  const size = layout === "sheet" ? "text-[29.33px]" : "text-[24px]"
  return (
    <EditableText
      field="title"
      value={doc.title}
      defaultText={SHEET_LABELS.title}
      onCommit={(value) => actions.setText("title", value)}
      label={COPY.aTitle}
      maxLength={LIMITS.short}
      align={layout === "sheet" ? "right" : "left"}
      className={cn("font-bold", size)}
      previewClassName={cn("font-bold", size)}
      issue={fieldIssue(issues, "title")}
    />
  )
}

function BillToBlock() {
  const { doc, actions, issues, defaults } = useEditor()
  return (
    <div className="flex min-w-0 flex-col" data-section="billTo">
      <Label>{SHEET_LABELS.billTo}</Label>
      <EditableText
        field="billTo.name"
        value={doc.billTo.name}
        defaultText={defaults.billToName}
        onCommit={(value) => actions.setParty("billTo", "name", value)}
        label={COPY.aBillToName}
        maxLength={LIMITS.short}
        className="font-bold"
        issue={fieldIssue(issues, "billTo.name")}
      />
      <EditableText
        field="billTo.address"
        value={doc.billTo.address}
        onCommit={(value) => actions.setParty("billTo", "address", value)}
        label={COPY.aBillToAddress}
        placeholder={COPY.billToAddress}
        maxLength={LIMITS.long}
        multiline
        issue={fieldIssue(issues, "billTo.address")}
      />
      <EditableText
        field="billTo.email"
        type="email"
        value={doc.billTo.email}
        onCommit={(value) => actions.setParty("billTo", "email", value)}
        label={COPY.aBillToEmail}
        placeholder={COPY.billToEmail}
        maxLength={LIMITS.email}
        issue={fieldIssue(issues, "billTo.email")}
      />
    </div>
  )
}

function NumberField() {
  const { doc, actions, issues } = useEditor()
  const { mode } = usePaper()
  if (mode === "preview") {
    const year = Number(doc.issueDate.slice(0, 4)) || new Date().getFullYear()
    return <div className="font-bold">{`# ${doc.invoiceNumber || COPY.previewNumber(year)}`}</div>
  }
  return (
    <div className="flex items-baseline justify-end gap-[0.3em] font-bold" title={doc.invoiceNumber ? undefined : COPY.numberTooltip}>
      <span aria-hidden>#</span>
      <EditableText
        field="invoiceNumber"
        value={doc.invoiceNumber}
        onCommit={(value) => actions.setText("invoiceNumber", value)}
        label={COPY.aNumber}
        placeholder={COPY.numberAutomatic}
        focusPlaceholder={COPY.numberFocused}
        maxLength={LIMITS.number}
        align="right"
        className="w-auto min-w-[6ch] [field-sizing:content]"
        issue={fieldIssue(issues, "invoiceNumber")}
      />
    </div>
  )
}

function MetaRow({ label, children, row }: { label: ReactNode; children: ReactNode; row: string }) {
  const { layout } = usePaper()
  if (layout === "stacked") {
    return (
      <div className="flex items-start justify-between gap-3" data-row={row}>
        <Label className="pt-[2px]">{label}</Label>
        <div className="min-w-0 text-right">{children}</div>
      </div>
    )
  }
  return (
    <div className="flex items-start justify-end gap-[0.6em]" data-row={row}>
      <span className="shrink-0">{label}</span>
      {children}
    </div>
  )
}

function MetaBlock() {
  const { doc, actions, issues } = useEditor()
  const { mode, layout } = usePaper()
  return (
    <div className={cn("flex min-w-0 flex-col", layout === "sheet" && "items-stretch text-right")} data-section="meta">
      {layout === "sheet" && <NumberField />}
      <MetaRow label={SHEET_LABELS.date} row="issueDate">
        <IssueDateField />
      </MetaRow>
      <MetaRow
        row="dueDate"
        label={
          <EditableText
            field="dueDateLabel"
            value={doc.dueDateLabel}
            defaultText={SHEET_LABELS.dueDate}
            printAs={sheetDueLabel}
            onCommit={(value) => actions.setText("dueDateLabel", value)}
            label={COPY.aDueLabel}
            maxLength={LIMITS.short}
            align="right"
            className="w-auto [field-sizing:content]"
            issue={fieldIssue(issues, "dueDateLabel")}
          />
        }
      >
        <DueDateField />
      </MetaRow>
      {(mode === "edit" || doc.poReference.trim()) && (
        <MetaRow label={mode === "preview" || doc.poReference.trim() ? SHEET_LABELS.po : ""} row="poReference">
          <EditableText
            field="poReference"
            value={doc.poReference}
            onCommit={(value) => actions.setText("poReference", value)}
            label={COPY.aPo}
            placeholder={COPY.po}
            maxLength={LIMITS.short}
            align="right"
            className="w-auto max-w-[260px] [field-sizing:content]"
            issue={fieldIssue(issues, "poReference")}
          />
        </MetaRow>
      )}
    </div>
  )
}

function ServerCheckBadge() {
  const { previewStatus, mismatches, retryPreview, issues } = useEditor()
  const { mode, layout } = usePaper()
  if (mode !== "edit") return null
  const invalid = [...issues.values()].some((list) => list.some((issue) => issue.severity === "error"))
  const wrap = cn(
    "inline-flex items-center gap-1 font-sans text-xs font-normal whitespace-nowrap",
    layout === "sheet" ? "absolute top-[3px] left-full ml-[10px]" : "ml-1.5 align-middle",
  )
  if (previewStatus === "pending" || previewStatus === "stale") {
    return (
      <span data-editor-only className={cn(wrap, "text-[rgb(110,110,110)]")} role="status">
        <Spinner className="size-3" />
        {COPY.badgeChecking}
      </span>
    )
  }
  if (previewStatus === "error") {
    return (
      <span data-editor-only className={cn(wrap, "text-[#b91c1c]")}>
        <AlertCircle className="size-3" aria-hidden />
        <span className="sr-only">{COPY.checkFailed}</span>
        <Button variant="link" size="xs" className="h-auto px-0 text-xs text-[#b91c1c]" onClick={retryPreview}>
          {COPY.retry}
        </Button>
      </span>
    )
  }
  if (previewStatus === "fresh") {
    const differs = mismatches.length > 0
    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <span
              data-editor-only
              data-check={differs ? "differs" : "matches"}
              className={cn(wrap, differs ? "text-amber-700" : "text-emerald-600")}
              role="img"
              aria-label={differs ? COPY.differs : COPY.badgeMatches}
            />
          }
        >
          {differs ? <TriangleAlert className="size-3" aria-hidden /> : <CheckCircle2 className="size-3" aria-hidden />}
        </TooltipTrigger>
        <TooltipContent>{differs ? COPY.differs : COPY.badgeMatches}</TooltipContent>
      </Tooltip>
    )
  }
  if (invalid) {
    return (
      <Tooltip>
        <TooltipTrigger
          render={<span data-editor-only className={cn(wrap, "text-[rgb(150,150,150)]")} role="img" aria-label={COPY.badgeInvalid} />}
        >
          <AlertCircle className="size-3" aria-hidden />
        </TooltipTrigger>
        <TooltipContent>{COPY.badgeInvalid}</TooltipContent>
      </Tooltip>
    )
  }
  return null
}

const ROW_NAMES: Record<FigureMismatch["row"], string> = {
  line: "a line",
  subtotal: SHEET_LABELS.subtotal,
  discount: SHEET_LABELS.discount,
  tax: SHEET_LABELS.tax,
  deposit: SHEET_LABELS.lessDeposit,
  totalDue: SHEET_LABELS.totalDue,
}

function MismatchCallout() {
  const { mismatches, currency, client, depositBalanceNow } = useEditor()
  const { mode } = usePaper()
  if (mode !== "edit" || mismatches.length === 0) return null
  const first = mismatches[0]
  const row = first.row === "line" ? `line ${(first.index ?? 0) + 1}` : ROW_NAMES[first.row]
  // M-02 only when the server read another balance than the one this sheet opened with — and then that balance, as the
  // server read it. Any other deposit difference is rounding (M-03).
  const depositReason =
    mismatches.some((m) => m.row === "deposit") &&
    depositBalanceNow != null &&
    client.depositBalance != null &&
    depositBalanceNow !== client.depositBalance
  return (
    <div
      data-editor-only
      role="status"
      className="mb-4 ml-auto flex max-w-[420px] items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 font-sans text-[12px] text-amber-800"
    >
      <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
      <p>
        {COPY.M01(formatSheetAmount(currency, first.server), row, formatSheetAmount(currency, first.local))}{" "}
        {depositReason && depositBalanceNow != null
          ? COPY.M02(client.name, formatSheetAmount(currency, depositBalanceNow))
          : COPY.M03}
      </p>
    </div>
  )
}

function PaperTotals() {
  const { figures, currency, actions } = useEditor()
  const { mode, layout } = usePaper()
  const subtotal = <TotalsRowShell row="subtotal" label={SHEET_LABELS.subtotal} value={formatSheetAmount(currency, figures.subtotal)} />
  const deposit =
    figures.deposit > 0 ? (
      <TotalsRowShell
        row="deposit"
        label={
          mode === "edit" ? (
            <PaperButton
              field="lessDeposit"
              align="right"
              aria-label={COPY.aLessDeposit(formatSheetAmount(currency, figures.deposit))}
              onClick={() => actions.openSection("deposit")}
              className="relative"
            >
              {/* Out of the flow, beside the label (left of it on the sheet): the label keeps the PDF's width. */}
              <span
                className={cn(
                  "absolute top-1/2 -translate-y-1/2",
                  layout === "stacked" ? "left-full ml-1" : "right-full mr-1",
                )}
              >
                <HintChip>{COPY.hintDeposit}</HintChip>
              </span>
              {SHEET_LABELS.lessDeposit}
            </PaperButton>
          ) : (
            SHEET_LABELS.lessDeposit
          )
        }
        value={`-${formatSheetAmount(currency, figures.deposit)}`}
      />
    ) : null
  const total = (
    <TotalsRowShell
      row="totalDue"
      bold
      label={<span style={{ fontSize: layout === "sheet" ? PAPER.size.total : 17 }}>{SHEET_LABELS.totalDue}</span>}
      value={<span style={{ fontSize: layout === "sheet" ? PAPER.size.total : 17 }}>{formatSheetAmount(currency, figures.totalDue)}</span>}
      extra={<ServerCheckBadge />}
    />
  )
  if (layout === "stacked") {
    return (
      <div className="flex flex-col gap-1" data-section="totals">
        {subtotal}
        <DiscountRow />
        <TaxRow />
        {deposit}
        {total}
        <MismatchCallout />
      </div>
    )
  }
  return (
    <div data-section="totals">
      <table className="w-full border-collapse" style={{ tableLayout: "fixed", marginBottom: PAPER.totals.gap }}>
        <colgroup>
          {PAPER.totals.columns.map((w, i) => (
            <col key={i} style={{ width: w }} />
          ))}
        </colgroup>
        <tbody>
          {subtotal}
          <DiscountRow />
          <TaxRow />
          {deposit}
          {total}
        </tbody>
      </table>
      <MismatchCallout />
    </div>
  )
}

/** An editor-only hint at a read-only region: where it is changed. */
function HintChip({ children }: { children: ReactNode }) {
  return (
    <span
      data-editor-only
      className="pointer-events-none rounded-full border border-[rgb(220,220,214)] bg-white px-1.5 font-sans text-xs font-normal whitespace-nowrap text-[rgb(90,90,90)] opacity-0 transition-opacity group-hover/paper-button:opacity-100 group-focus-visible/paper-button:opacity-100"
    >
      {children}
    </span>
  )
}

function TextBlock({ field, label }: { field: Extract<TextField, "notes" | "terms">; label: string }) {
  const { doc, actions, issues } = useEditor()
  const { mode } = usePaper()
  const value = doc[field]
  const issue = fieldIssue(issues, field)
  if (mode === "preview" && !value.trim()) return null
  return (
    <div style={{ marginTop: PAPER.textBlock.before, marginBottom: PAPER.textBlock.after }} data-section={field}>
      {(mode === "preview" || value.trim()) && <Label>{label}</Label>}
      <EditableText
        field={field}
        value={value}
        onCommit={(next) => actions.setText(field, next)}
        label={field === "notes" ? COPY.aNotes : COPY.aTerms}
        placeholder={field === "notes" ? COPY.notes : COPY.terms}
        focusPlaceholder={field === "notes" ? COPY.notesFocused : COPY.termsFocused}
        maxLength={LIMITS.long}
        multiline
        issue={issue}
      />
    </div>
  )
}

function PaymentInfo() {
  const { doc, actions, issues, profile, profilesLoading } = useEditor()
  const { mode } = usePaper()
  const link = doc.paymentLink.trim()
  const bankLines = profile
    ? ([
        [SHEET_LABELS.beneficiary, profile.beneficiaryName],
        [SHEET_LABELS.bank, profile.bankName],
        [SHEET_LABELS.accountNo, profile.accountNumber],
        [SHEET_LABELS.swift, profile.swiftCode],
        [SHEET_LABELS.bankAddress, profile.address],
      ].filter(([, v]) => v && String(v).trim()) as [string, string][])
    : []
  if (mode === "preview" && !profile && !link) return null
  const safeLink = /^https?:\/\//i.test(link)
  return (
    <div data-section="payment">
      <Label>{SHEET_LABELS.paymentInformation}</Label>
      {mode === "edit" ? (
        <PaperButton
          field="billingProfileId"
          issue={fieldIssue(issues, "billingProfileId")}
          aria-label={profile ? COPY.aBank(profile.profileName) : COPY.noBankDetails}
          onClick={() => actions.openSection("payment")}
          className="relative flex w-full flex-col items-start gap-0"
        >
          {profilesLoading ? (
            <Skeleton className="my-1 h-[14px] w-[200px] bg-[rgb(235,235,230)]" aria-hidden />
          ) : profile ? (
            <>
              <span className="absolute top-0 right-0">
                <HintChip>{COPY.hintPaymentDetails}</HintChip>
              </span>
              {bankLines.map(([label, value]) => (
                <span key={label} className="block whitespace-pre-line">
                  {label}
                  {value}
                </span>
              ))}
            </>
          ) : (
            <span className="text-[rgb(110,110,110)]">{COPY.noBankDetails}</span>
          )}
        </PaperButton>
      ) : (
        bankLines.map(([label, value]) => (
          <div key={label} className="whitespace-pre-line">
            {label}
            {value}
          </div>
        ))
      )}
      {mode === "preview" ? (
        link && (
          <div>
            {SHEET_LABELS.payOnline}
            {safeLink ? (
              <a href={link} target="_blank" rel="noopener noreferrer" className="underline" style={{ color: PAPER.color.link }}>
                {link}
              </a>
            ) : (
              <span>{link}</span>
            )}
          </div>
        )
      ) : (
        <div className="flex items-start gap-[0.3em]">
          {link && <span className="shrink-0">{SHEET_LABELS.payOnline.trim()}</span>}
          <EditableText
            field="paymentLink"
            type="url"
            inputMode="url"
            value={doc.paymentLink}
            onCommit={(value) => actions.setText("paymentLink", value)}
            label={COPY.aPaymentLink}
            placeholder={COPY.payOnline}
            focusPlaceholder={COPY.payOnlineFocused}
            maxLength={LIMITS.link}
            className={cn(link && "text-[rgb(20,90,200)] underline")}
            issue={fieldIssue(issues, "paymentLink")}
          />
        </div>
      )}
      <FieldMessage field="billingProfileId" issue={fieldIssue(issues, "billingProfileId")} />
    </div>
  )
}
