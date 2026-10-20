"use client"

import { useMemo, useState, type ReactNode } from "react"
import { Search, TriangleAlert, X } from "lucide-react"

import { PAYROLL_PERIOD_ALL } from "@/lib/api"
import type { BillingProfileResponse, InvoicePreviewResponse, UnbilledTaskResponse } from "@/lib/api"
import { billingCurrency, groupAmount, parseAmount } from "@/lib/currency"
import { formatUsd } from "@/lib/format-money"
import { cn } from "@/lib/utils"
import BillingProfilesManager from "@/components/dashboard/billing-profiles-manager"
import { CurrencySelect } from "@/components/dashboard/currency-select"
import PeriodSelect from "@/components/dashboard/payroll/period-select"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldContent, FieldDescription, FieldLabel, FieldTitle } from "@/components/ui/field"
import { HelpTip } from "@/components/ui/help-tip"
import { Input } from "@/components/ui/input"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"

import { BillingProfileForm } from "../billing-profile-form"
import { fieldIssue, useEditor, type PanelSectionId } from "../editor-context"
import { COPY } from "../invoice-copy"
import { depositCapNote } from "../invoice-errors"
import { profileCurrencyCode } from "../invoice-math"
import { effectiveSendTo, groupingOf, lineOfTask, projectNames, type Grouping } from "../invoice-model"
import type { InvoiceEditorData } from "../use-invoice-editor-data"

/**
 * The settings that don't print but change what is billed (UX-SPEC §9): the tasks to bill, the bank details and
 * currency, the deposit, and sending. Docked beside the paper on wide screens, a drawer or a tab on smaller ones —
 * the same sections everywhere.
 */

export interface PanelProps {
  data: InvoiceEditorData
  /** The last fresh preview (the period it bills, the deposit cap note). */
  preview: InvoicePreviewResponse | null
  /** The section to ring for a moment (opened from the paper). */
  highlight: PanelSectionId | null
  unlinedCount: number
  onPeriodChange: (filter: string) => void
  onToggleTask: (task: UnbilledTaskResponse, billed: boolean) => void
  onSetTasks: (tasks: UnbilledTaskResponse[], billed: boolean) => void
  onGroupingChange: (grouping: Grouping) => void
  onProfileChange: (id: string) => void
  onProfilesChange: (profiles: BillingProfileResponse[]) => void
  onCurrencyChange: (code: string) => void
  onDepositChange: (patch: { useDeposit?: boolean; depositAmount?: number }) => void
  onSendChange: (patch: { sendEmail?: boolean; sendTo?: string }) => void
}

const SECTION_FIELDS: Record<PanelSectionId, string[]> = {
  tasks: ["taskIds"],
  payment: ["billingProfileId", "currency"],
  deposit: ["deposit"],
  send: ["sendTo"],
}

/** How many sections have an error (the Settings button's "{n} need attention"). */
export function sectionsNeedingAttention(issues: Map<string, { severity: string }[]>): number {
  return (Object.keys(SECTION_FIELDS) as PanelSectionId[]).filter((id) =>
    SECTION_FIELDS[id].some((field) => issues.get(field)?.some((issue) => issue.severity === "error")),
  ).length
}

export function panelSectionId(section: PanelSectionId): string {
  return `invoice-panel-${section}`
}

function PanelSection({
  id,
  title,
  action,
  highlight,
  children,
}: {
  id: PanelSectionId
  title: string
  action?: ReactNode
  highlight: boolean
  children: ReactNode
}) {
  const { issues } = useEditor()
  const hasError = SECTION_FIELDS[id].some((field) => issues.get(field)?.some((issue) => issue.severity === "error"))
  return (
    <section
      id={panelSectionId(id)}
      aria-labelledby={`${panelSectionId(id)}-title`}
      tabIndex={-1}
      className={cn(
        "flex scroll-mt-3 flex-col gap-2.5 rounded-xl border border-border px-3.5 py-3 outline-none transition-shadow duration-300 motion-reduce:transition-none",
        highlight && "ring-2 ring-ring/50",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <h3
          id={`${panelSectionId(id)}-title`}
          className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-primary-ink uppercase"
        >
          {title}
          {hasError && <span className="size-1.5 rounded-full bg-destructive" aria-label="Needs attention" role="img" />}
        </h3>
        {action}
      </div>
      {children}
    </section>
  )
}

export function EditorSidePanel(props: PanelProps) {
  const { client } = useEditor()
  return (
    <div className="flex flex-col gap-3 p-4" data-panel>
      <TasksSection {...props} />
      <PaymentDetailsSection {...props} />
      <DepositSection {...props} client={client} />
      <SendSection {...props} />
    </div>
  )
}

function TasksSection({
  data,
  preview,
  highlight,
  unlinedCount,
  onPeriodChange,
  onToggleTask,
  onSetTasks,
  onGroupingChange,
}: PanelProps) {
  const { doc, client, workspaceId, nothingLeft, creating, issues } = useEditor()
  const [query, setQuery] = useState("")
  const names = useMemo(() => projectNames(client), [client])
  const tasks = data.tasks
  const visible = useMemo(() => {
    if (!tasks) return []
    const q = query.trim().toLowerCase()
    const filtered = q
      ? tasks.filter(
          (t) => t.title.toLowerCase().includes(q) || (names.get(t.clientId) ?? "").toLowerCase().includes(q),
        )
      : tasks
    return [...filtered].sort((a, b) => {
      const pa = names.get(a.clientId) ?? ""
      const pb = names.get(b.clientId) ?? ""
      return pa === pb ? a.title.localeCompare(b.title) : a.clientId === client.id ? -1 : b.clientId === client.id ? 1 : pa.localeCompare(pb)
    })
  }, [tasks, query, names, client.id])
  const billed = (task: UnbilledTaskResponse) => lineOfTask(doc.lines, task.id) !== undefined
  const selected = (tasks ?? []).filter(billed)
  const sum = selected.reduce((total, t) => total + (t.jobPriceUSD ?? 0), 0)
  const allPeriods = data.periodFilter === PAYROLL_PERIOD_ALL
  const taskIssue = fieldIssue(issues, "taskIds")

  const groups: { project: string; tasks: UnbilledTaskResponse[] }[] = []
  for (const task of visible) {
    const project = names.get(task.clientId) ?? client.name
    const last = groups[groups.length - 1]
    if (last && last.project === project) last.tasks.push(task)
    else groups.push({ project, tasks: [task] })
  }

  return (
    <PanelSection id="tasks" title={COPY.sectionTasks} highlight={highlight === "tasks"}>
      {data.showPeriodPicker && (
        <div className="flex flex-col gap-1">
          <label htmlFor="invoice-payroll-period" className="text-xs font-medium text-muted-foreground">
            {COPY.period}
          </label>
          <PeriodSelect
            id="invoice-payroll-period"
            workspaceId={workspaceId}
            value={data.periodFilter}
            onValueChange={onPeriodChange}
            allPeriodsOption
            noPeriodOption={COPY.withoutPeriod}
            disabled={creating}
            triggerClassName="h-9 w-full rounded-lg"
            className="w-full"
          />
        </div>
      )}

      {data.tasksError ? (
        <Alert variant="destructive">
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            <span>{data.tasksError.message}</span>
            <Button size="xs" variant="outline" onClick={() => data.reloadTasks("load")}>
              {COPY.tryAgain}
            </Button>
          </AlertDescription>
        </Alert>
      ) : !tasks ? (
        <div className="flex flex-col gap-2" aria-label={COPY.B01} role="status">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-7 w-full" />
          ))}
        </div>
      ) : tasks.length === 0 ? (
        <p className="py-2 text-sm text-muted-foreground">{nothingLeft}</p>
      ) : (
        <>
          <InputGroup className="h-9">
            <InputGroupAddon>
              <Search aria-hidden />
            </InputGroupAddon>
            <InputGroupInput
              value={query}
              aria-label={COPY.searchTasks}
              placeholder={COPY.searchTasks}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape" && query) {
                  event.preventDefault()
                  setQuery("")
                }
              }}
            />
            {query && (
              <InputGroupAddon align="inline-end">
                <InputGroupButton aria-label={COPY.clear} onClick={() => setQuery("")}>
                  <X aria-hidden />
                </InputGroupButton>
              </InputGroupAddon>
            )}
          </InputGroup>
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="tabular-nums">{COPY.bulkSummary(selected.length, tasks.length, formatUsd(sum))}</span>
            <span className="flex gap-0.5">
              <Button size="xs" variant="ghost" disabled={creating} onClick={() => onSetTasks(visible, true)}>
                {COPY.selectAll}
              </Button>
              <Button size="xs" variant="ghost" disabled={creating} onClick={() => onSetTasks(visible, false)}>
                {COPY.clear}
              </Button>
            </span>
          </div>
          <div className="-mx-1.5 flex max-h-[22rem] flex-col overflow-y-auto">
            {groups.map((group) => (
              <div key={group.project} role="group" aria-label={group.project}>
                <p className="sticky top-0 z-[1] bg-card px-1.5 py-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                  {group.project} · {group.tasks.length}
                </p>
                {group.tasks.map((task) => (
                  <label
                    key={task.id}
                    className="flex cursor-pointer items-center gap-2.5 rounded-lg px-1.5 py-1.5 transition-colors hover:bg-muted/60"
                  >
                    {/* An explicit name: Base UI would otherwise name the box after the whole row (title, project, price). */}
                    <span id={`invoice-bill-${task.id}`} className="sr-only">
                      {COPY.billTask(task.title)}
                    </span>
                    <Checkbox
                      checked={billed(task)}
                      disabled={creating}
                      aria-labelledby={`invoice-bill-${task.id}`}
                      onCheckedChange={(checked) => onToggleTask(task, Boolean(checked))}
                    />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm text-foreground">{task.title}</span>
                      <span className="truncate text-xs text-muted-foreground">
                        {group.project}
                        {allPeriods && data.showPeriodPicker ? ` · ${task.payrollPeriodName ?? COPY.noPeriod}` : ""}
                      </span>
                    </span>
                    <span className="shrink-0 text-sm font-medium text-foreground tabular-nums">
                      {task.jobPriceUSD != null ? (
                        formatUsd(task.jobPriceUSD)
                      ) : (
                        <Badge variant="secondary" size="sm">
                          {COPY.noPrice}
                        </Badge>
                      )}
                    </span>
                  </label>
                ))}
              </div>
            ))}
          </div>
          <GroupingField grouping={groupingOf(doc)} disabled={creating} onChange={onGroupingChange} />
        </>
      )}
      {taskIssue && <p className="text-xs text-destructive">{taskIssue.message}</p>}
      {unlinedCount > 0 && (
        <p className="flex items-start gap-1.5 text-xs text-amber-800 dark:text-amber-300">
          <TriangleAlert className="mt-0.5 size-3 shrink-0" aria-hidden />
          {COPY.unlinedTasks(unlinedCount)}
        </p>
      )}
      {data.showPeriodPicker && preview && (
        <div className="flex justify-between gap-3 text-xs text-muted-foreground">
          <span>{COPY.bills}</span>
          <span className="truncate text-right text-foreground">{preview.payrollPeriodName ?? COPY.noSinglePeriod}</span>
        </div>
      )}
    </PanelSection>
  )
}

// The picked option reads at a glance in both themes (the plain pressed tint is faint on a dark card).
const PRESSED = "flex-1 data-pressed:border-ring data-pressed:font-semibold data-pressed:text-primary-ink"

/** What each grouping choice prints — one tip after "Group by project", and the toggle's accessible description. */
const GROUPING_HELP = [
  `${COPY.groupingOff}: ${COPY.groupingHelp.off}`,
  `${COPY.groupingHeadings}: ${COPY.groupingHelp.headings}`,
  `${COPY.groupingLines}: ${COPY.groupingHelp.lines}`,
]

/** Group by project: Off · Headings (a bold heading per project, lines kept) · One line (per project). */
function GroupingField({
  grouping,
  disabled,
  onChange,
}: {
  grouping: Grouping
  disabled: boolean
  onChange: (grouping: Grouping) => void
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-1.5">
        <span id="invoice-grouping-label" className="text-xs font-medium text-muted-foreground">
          {COPY.grouping}
        </span>
        <HelpTip topic={COPY.grouping} content={GROUPING_HELP} descriptionId="invoice-grouping-help" />
      </div>
      <ToggleGroup
        variant="outline"
        size="sm"
        className="w-full"
        value={[grouping]}
        disabled={disabled}
        aria-labelledby="invoice-grouping-label"
        aria-describedby="invoice-grouping-help"
        onValueChange={(next: string[]) => {
          const picked = next[0] as Grouping | undefined
          if (picked && picked !== grouping) onChange(picked)
        }}
      >
        <ToggleGroupItem value="off" className={PRESSED}>
          {COPY.groupingOff}
        </ToggleGroupItem>
        <ToggleGroupItem value="headings" className={PRESSED}>
          {COPY.groupingHeadings}
        </ToggleGroupItem>
        <ToggleGroupItem value="lines" className={PRESSED}>
          {COPY.groupingLines}
        </ToggleGroupItem>
      </ToggleGroup>
    </div>
  )
}

function PaymentDetailsSection({ data, highlight, onProfileChange, onProfilesChange, onCurrencyChange }: PanelProps) {
  const { doc, workspaceId, issues, creating, profile } = useEditor()
  const [managing, setManaging] = useState(false)
  const profiles = data.profiles
  const profileIssue = fieldIssue(issues, "billingProfileId")
  const currencyIssue = fieldIssue(issues, "currency")
  const items = (profiles ?? []).map((p) => ({ value: p.id, label: `${p.profileName} — ${p.bankName} ${p.accountNumber}` }))
  return (
    <PanelSection
      id="payment"
      title={COPY.sectionPayment}
      highlight={highlight === "payment"}
      action={
        profiles && profiles.length > 0 && !managing ? (
          <Button size="xs" variant="ghost" onClick={() => setManaging(true)}>
            {COPY.manage}
          </Button>
        ) : null
      }
    >
      {data.profilesError ? (
        <Alert variant="destructive">
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            <span>{COPY.E04}</span>
            <Button size="xs" variant="outline" onClick={data.reloadProfiles}>
              {COPY.tryAgain}
            </Button>
          </AlertDescription>
        </Alert>
      ) : !profiles ? (
        <Skeleton className="h-9 w-full" />
      ) : profiles.length === 0 ? (
        <BillingProfileForm workspaceId={workspaceId} onCreated={(created) => onProfilesChange([created])} />
      ) : managing ? (
        <BillingProfilesManager
          workspaceId={workspaceId}
          profiles={profiles}
          onChange={(next) => {
            onProfilesChange(next)
            if (next.length === 0) setManaging(false)
          }}
          onDone={() => setManaging(false)}
        />
      ) : (
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-1.5">
            <label htmlFor="invoice-bank-details" className="text-xs font-medium text-muted-foreground">
              {COPY.bankDetails}
            </label>
            <HelpTip topic={COPY.bankDetails} content={COPY.bankHelp} descriptionId="invoice-bank-details-help" />
          </div>
          <Select
            items={items}
            value={doc.billingProfileId || null}
            onValueChange={(value) => value && onProfileChange(value)}
            disabled={creating}
          >
            <SelectTrigger
              id="invoice-bank-details"
              aria-invalid={profileIssue?.severity === "error" ? true : undefined}
              aria-describedby="invoice-bank-details-help"
              className="h-9 w-full rounded-lg px-3 text-sm text-foreground"
            >
              <SelectValue className="min-w-0 flex-1 truncate text-left" />
            </SelectTrigger>
            <SelectContent align="start">
              {items.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {profileIssue && <p className="text-xs text-destructive">{profileIssue.message}</p>}
        </div>
      )}
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-medium text-muted-foreground">{COPY.currency}</span>
          <HelpTip topic={COPY.currency} content={COPY.currencyHelp} descriptionId="invoice-currency-help" />
        </div>
        <CurrencySelect
          value={doc.currency || profileCurrencyCode(profile)}
          onValueChange={onCurrencyChange}
          ariaLabel={COPY.currencyAria}
          ariaDescribedBy="invoice-currency-help"
          disabled={creating}
          className="h-9 w-full rounded-lg"
        />
        {currencyIssue && <p className="text-xs text-destructive">{currencyIssue.message}</p>}
      </div>
    </PanelSection>
  )
}

function DepositSection({
  preview,
  highlight,
  onDepositChange,
  client,
}: PanelProps & { client: { name: string; depositBalance: number | null } }) {
  const { doc, issues, creating, currencyCode, figures, serverFresh } = useEditor()
  const balance = Math.max(0, client.depositBalance ?? 0)
  const [text, setText] = useState<string | null>(null)
  const issue = fieldIssue(issues, "deposit")
  const most = Math.max(0, Math.min(balance, figures.payable))
  const symbol = billingCurrency(currencyCode).symbol
  const note = serverFresh && preview && !issue ? depositCapNote(preview) : null
  const shown = text ?? (doc.depositAmount ? groupAmount(String(doc.depositAmount), currencyCode) : "")

  function commit(raw: string) {
    const parsed = parseAmount(raw, currencyCode)
    setText(null)
    if (parsed !== null && parsed !== doc.depositAmount) onDepositChange({ depositAmount: parsed })
  }

  return (
    <PanelSection id="deposit" title={COPY.sectionDeposit} highlight={highlight === "deposit"}>
      {balance <= 0 ? (
        <p className="text-sm text-muted-foreground">{COPY.depositNone(client.name)}</p>
      ) : (
        <>
          <p className="text-sm text-foreground">{COPY.depositBalance(formatUsd(balance))}</p>
          <Field orientation="horizontal">
            <FieldContent className="flex-row items-center gap-1.5">
              <FieldLabel htmlFor="invoice-use-deposit">{COPY.useDeposit}</FieldLabel>
              <HelpTip
                topic={COPY.useDeposit}
                content={COPY.depositHelp(client.name)}
                descriptionId="invoice-use-deposit-help"
              />
            </FieldContent>
            <Switch
              id="invoice-use-deposit"
              aria-describedby="invoice-use-deposit-help"
              checked={doc.useDeposit}
              disabled={creating}
              onCheckedChange={(checked) =>
                onDepositChange(
                  checked
                    ? { useDeposit: true, depositAmount: doc.depositAmount > 0 ? doc.depositAmount : most }
                    : { useDeposit: false },
                )
              }
            />
          </Field>
          {doc.useDeposit && (
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="invoice-deposit-amount" className="text-xs font-medium text-muted-foreground">
                  {COPY.depositAmount}
                </label>
                <Button
                  size="xs"
                  variant="link"
                  className="h-auto px-0"
                  disabled={creating}
                  onClick={() => {
                    setText(null)
                    onDepositChange({ depositAmount: most })
                  }}
                >
                  {COPY.depositMost(formatUsd(most))}
                </Button>
              </div>
              <InputGroup className="h-9">
                <InputGroupAddon>{symbol}</InputGroupAddon>
                <InputGroupInput
                  id="invoice-deposit-amount"
                  data-field="deposit"
                  inputMode="decimal"
                  value={shown}
                  disabled={creating}
                  aria-invalid={issue?.severity === "error" ? true : undefined}
                  aria-describedby={issue ? "invoice-deposit-error" : undefined}
                  onChange={(event) => setText(groupAmount(event.target.value, currencyCode))}
                  onBlur={(event) => commit(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault()
                      commit(event.currentTarget.value)
                    }
                  }}
                />
              </InputGroup>
              {issue && (
                <p id="invoice-deposit-error" className="text-xs text-destructive">
                  {issue.message}
                </p>
              )}
              {note && <p className="text-xs text-muted-foreground">{note}</p>}
            </div>
          )}
        </>
      )}
    </PanelSection>
  )
}

function SendSection({ highlight, onSendChange }: PanelProps) {
  const { doc, client, issues, creating } = useEditor()
  const issue = fieldIssue(issues, "sendTo")
  const sendTo = effectiveSendTo(doc)
  const [text, setText] = useState<string | null>(null)
  return (
    <PanelSection id="send" title={COPY.sectionSend} highlight={highlight === "send"}>
      <Field orientation="horizontal">
        <FieldContent>
          <FieldTitle>
            <label htmlFor="invoice-send-email">{COPY.sendSwitch}</label>
          </FieldTitle>
          <FieldDescription>
            {doc.sendEmail && sendTo.trim() ? COPY.sendOn(sendTo.trim()) : COPY.sendOff(client.name)}
          </FieldDescription>
        </FieldContent>
        <Switch
          id="invoice-send-email"
          checked={doc.sendEmail}
          disabled={creating}
          onCheckedChange={(checked) => onSendChange({ sendEmail: Boolean(checked) })}
        />
      </Field>
      {doc.sendEmail && (
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-1.5">
            <label htmlFor="invoice-send-to" className="text-xs font-medium text-muted-foreground">
              {COPY.sendTo}
            </label>
            <HelpTip topic={COPY.sendTo} content={COPY.sendToHelp} descriptionId="invoice-send-to-help" />
          </div>
          <Input
            id="invoice-send-to"
            data-field="sendTo"
            type="email"
            autoComplete="off"
            value={text ?? sendTo}
            placeholder="client@example.com"
            disabled={creating}
            maxLength={254}
            aria-invalid={issue?.severity === "error" ? true : undefined}
            aria-describedby={issue ? "invoice-send-to-help invoice-send-to-error" : "invoice-send-to-help"}
            onChange={(event) => setText(event.target.value)}
            onBlur={(event) => {
              setText(null)
              if (event.target.value !== sendTo) onSendChange({ sendTo: event.target.value })
            }}
          />
          {issue && (
            <p id="invoice-send-to-error" className="text-xs text-destructive">
              {issue.message}
            </p>
          )}
        </div>
      )}
    </PanelSection>
  )
}
