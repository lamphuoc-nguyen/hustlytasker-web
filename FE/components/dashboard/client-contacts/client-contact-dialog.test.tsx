import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"

import type { ClientContactResponse } from "@/lib/api"
import { ClientContactDialog } from "./client-contact-dialog"

/**
 * Help tips (QA-OUTPUT/help-tips/GUIDELINE.md): the contact form prints its labels, states and errors; what the dialog,
 * the fields and each channel do sit behind a (?) next to their labels, and the controls keep that text as their
 * accessible description.
 */

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, createClientContact: vi.fn(), updateClientContact: vi.fn() }
})

const DIALOG_HELP =
  "Someone at the client who reviews your work. HustlyTasker messages them on the channels you turn on."
const PHONE_HELP = "International format with the country code, e.g. +84 ..."
const SLACK_HELP = "From the Incoming Webhooks app in the client's Slack. It's stored encrypted and never shown again."
const PROJECT_HELP = "Pick a project to keep them to that project's tasks."

function contact(overrides: Partial<ClientContactResponse> = {}): ClientContactResponse {
  return {
    id: "c-1",
    clientId: 7,
    projectId: null,
    name: "Linh Tran",
    email: "linh@northwind.test",
    phoneE164: null,
    slackWebhookConfigured: true,
    slackWebhookLast4: "abcd",
    emailEnabled: true,
    whatsappEnabled: false,
    slackEnabled: true,
    emailUnsubscribed: false,
    note: null,
    createdAt: "2026-10-01T00:00:00Z",
    updatedAt: "2026-10-01T00:00:00Z",
    archivedAt: null,
    ...overrides,
  }
}

function renderDialog(existing: ClientContactResponse | null = null) {
  render(
    <ClientContactDialog
      open
      onOpenChange={vi.fn()}
      workspaceId="ws-1"
      clientId={7}
      contact={existing}
      projects={[{ id: 11, name: "Spring campaign" }]}
      defaultProjectId={null}
      onSaved={vi.fn()}
    />
  )
}

describe("ClientContactDialog — help tips", () => {
  it("moves the dialog's subtitle into the title's tip, keeps it as the description, and opens on Name", async () => {
    renderDialog()
    const dialog = await screen.findByRole("dialog")
    expect(dialog).toHaveAccessibleDescription(DIALOG_HELP)
    expect(screen.getByRole("button", { name: "About client contacts" })).toHaveAccessibleDescription(DIALOG_HELP)
    expect(screen.getByText(DIALOG_HELP, { selector: "[data-slot=dialog-description]" })).toHaveClass("sr-only")
    // The (?) in the header doesn't take the first focus: typing can start at once.
    await waitFor(() => expect(screen.getByRole("textbox", { name: /^Name/ })).toHaveFocus())
  })

  it("puts the field help behind the labels' tips; the fields keep it as their description", () => {
    renderDialog()
    expect(screen.getByRole("button", { name: "About Phone (WhatsApp)" })).toHaveAccessibleDescription(PHONE_HELP)
    expect(screen.getByRole("textbox", { name: "Phone (WhatsApp)" })).toHaveAccessibleDescription(PHONE_HELP)
    expect(screen.getByText(PHONE_HELP)).not.toBeVisible()

    expect(screen.getByRole("button", { name: "About Slack incoming webhook" })).toHaveAccessibleDescription(SLACK_HELP)
    expect(screen.getByRole("textbox", { name: "Slack incoming webhook" })).toHaveAccessibleDescription(SLACK_HELP)
    expect(screen.getByText(SLACK_HELP)).not.toBeVisible()

    expect(screen.getByRole("button", { name: "About Hears about" })).toHaveAccessibleDescription(PROJECT_HELP)
    expect(screen.getByRole("combobox", { name: "Hears about" })).toHaveAccessibleDescription(PROJECT_HELP)
    expect(screen.getByText(PROJECT_HELP)).not.toBeVisible()
  })

  it("says what each channel sends in its tip; only a state to act on stays printed", () => {
    renderDialog()
    expect(screen.getByRole("button", { name: "About Email" })).toHaveAccessibleDescription(
      "Updates and their personal link by email."
    )
    expect(screen.getByRole("button", { name: "About WhatsApp" })).toHaveAccessibleDescription(
      "Short updates on WhatsApp."
    )
    expect(screen.getByRole("button", { name: "About Slack" })).toHaveAccessibleDescription(
      "Updates posted to their Slack channel."
    )
    // A new contact has no addresses yet: every channel says what it needs, and its switch says so too.
    expect(screen.getByText("Add an email address first.")).toBeVisible()
    expect(screen.getByText("Add a phone number first.")).toBeVisible()
    expect(screen.getByRole("switch", { name: "Email" })).toHaveAccessibleDescription(
      "Updates and their personal link by email. Add an email address first."
    )
    expect(screen.getByText("Updates and their personal link by email.")).not.toBeVisible()
  })

  it("an available channel prints no line, and its switch still toggles from the row", () => {
    renderDialog(contact())
    const email = screen.getByRole("switch", { name: "Email" })
    expect(email).toHaveAccessibleDescription("Updates and their personal link by email.")
    expect(screen.queryByText("Add an email address first.")).not.toBeInTheDocument()
    expect(email).toHaveAttribute("aria-checked", "true")
    // The row's label (not the Email address field's) points at the switch.
    fireEvent.click(document.querySelector('label[for$="-channel-EMAIL"]') as HTMLLabelElement)
    expect(email).toHaveAttribute("aria-checked", "false")
    // The (?) does not toggle the row it sits in.
    fireEvent.click(screen.getByRole("button", { name: "About Email" }))
    expect(email).toHaveAttribute("aria-checked", "false")
  })

  it("keeps the saved webhook's removal state visible", () => {
    renderDialog(contact())
    expect(screen.getByText("Configured ••••abcd")).toBeVisible()
    fireEvent.click(screen.getByRole("button", { name: "Remove" }))
    expect(screen.getByText("The webhook is removed when you save.")).toBeVisible()
    expect(screen.getByRole("button", { name: "About Slack incoming webhook" })).toHaveAccessibleDescription(SLACK_HELP)
  })
})
