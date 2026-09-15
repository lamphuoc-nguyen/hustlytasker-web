"use client"

import { useEffect } from "react"

import { PageError } from "@/components/errors/page-error"

export default function DashboardError({
  error,
  retry,
}: {
  error: Error & { digest?: string }
  retry: () => void
}) {
  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <PageError
      title="This page hit a snag"
      message={error.message || "Something went wrong while loading this page."}
      onRetry={retry}
    />
  )
}
