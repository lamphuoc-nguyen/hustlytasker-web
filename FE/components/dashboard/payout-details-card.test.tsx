import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"

import { UPLOAD_IMAGE_TYPES_LABEL } from "@/lib/image-upload"
import PayoutDetailsCard, { PAYOUT_SAVE_NOTE } from "./payout-details-card"

const current = vi.hoisted(() => ({
  user: { id: "u-1", paymentQrUrl: null, paymentBankName: "VCB", paymentAccountNum: "0123" } as Record<string, unknown>,
}))

vi.mock("@/lib/hooks/use-current-user", () => ({
  useCurrentUser: () => ({ user: current.user, loading: false, error: null, unauthorized: false }),
  publishCurrentUser: vi.fn(),
}))

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, uploadPaymentQr: vi.fn() }
})

beforeEach(() => {
  current.user = { id: "u-1", paymentQrUrl: null, paymentBankName: "VCB", paymentAccountNum: "0123" }
})

describe("PayoutDetailsCard — explanations behind (?)", () => {
  it("puts what the card is and how saving works in the title's tip", () => {
    render(<PayoutDetailsCard />)

    expect(screen.getByRole("button", { name: "About Payout details" })).toHaveAccessibleDescription(
      `The QR code and bank account you get paid to. ${PAYOUT_SAVE_NOTE}`
    )
    expect(screen.getByText(/The QR code and bank account you get paid to\./)).not.toBeVisible()
    // The saved values stay on the card face.
    expect(screen.getByText("VCB")).toBeVisible()
    expect(screen.getByText("0123")).toBeVisible()
  })

  it("keeps the image format in the QR image's tip and the one instruction that explains a disabled Save", () => {
    render(<PayoutDetailsCard />)
    fireEvent.click(screen.getByRole("button", { name: "Update" }))

    const format = `${UPLOAD_IMAGE_TYPES_LABEL}, up to 4 MB. Kept sharp and uncropped so it still scans.`
    expect(screen.getByRole("button", { name: "About QR image" })).toHaveAccessibleDescription(format)
    expect(screen.getByText(format)).not.toBeVisible()

    // Save waits for an image: the reason stays printed, short; the full rule is in the card's tip.
    expect(screen.getByText("Choose the QR image again, even if only the bank details changed.")).toBeVisible()
    expect(screen.getByRole("button", { name: "Save payout details" })).toBeDisabled()
    // A (?) inside the form never submits it.
    fireEvent.click(screen.getByRole("button", { name: "About QR image" }))
    expect(screen.queryByText("Choose your QR image — bank details are saved together with it.")).not.toBeInTheDocument()
  })
})
