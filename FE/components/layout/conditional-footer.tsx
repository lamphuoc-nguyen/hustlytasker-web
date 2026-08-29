"use client"

import { usePathname } from "next/navigation"

import Footer from "@/components/layout/footer"

/** Routes that render their own full-height layout and don't want the marketing footer. */
const HIDE_FOOTER_ON = ["/forgot-password"]

export default function ConditionalFooter() {
  const pathname = usePathname()
  if (HIDE_FOOTER_ON.includes(pathname)) return null
  return <Footer />
}
