/**
 * Who runs HustlyTasker and how to reach them — the one place the public, legal and billing pages read it from.
 * Paddle's domain review checks these on the live site: a seller name in the Terms and contact details that work.
 */

/** Inboxes on the domain checkout runs from. They need MX records (mail hosting or forwarding) to actually receive mail. */
export const SUPPORT_EMAIL = "support@hustlytasker.com"
export const SUPPORT_MAILTO = `mailto:${SUPPORT_EMAIL}`
export const PRIVACY_EMAIL = "privacy@hustlytasker.com"

/** Shown on the contact surfaces when set; an empty string hides it. */
export const SUPPORT_PHONE: string = ""

/**
 * HustlyTasker is sold by an individual (sole trader), not a company. Paddle accepts the brand for a sole trader but
 * prefers the legal name: put the owner's full name here and the Terms, Refund Policy and footer name them.
 */
export const OPERATOR_LEGAL_NAME: string = "Tran Bao Phuc"
export const OPERATOR_COUNTRY = "Vietnam"

/** "HustlyTasker is operated by <name>, an individual sole trader based in Vietnam" — without the name while it's empty. */
export const OPERATOR_STATEMENT = OPERATOR_LEGAL_NAME
  ? `HustlyTasker is operated by ${OPERATOR_LEGAL_NAME}, an individual sole trader based in ${OPERATOR_COUNTRY}`
  : `HustlyTasker is operated by an individual sole trader based in ${OPERATOR_COUNTRY}`

/** Days after the first payment of a new subscription in which a full refund can be asked for (Refund Policy). */
export const REFUND_WINDOW_DAYS = 14
