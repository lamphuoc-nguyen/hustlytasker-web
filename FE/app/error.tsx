"use client"

import { useEffect } from "react"

import { PageError } from "@/components/errors/page-error"

export default function RootError({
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
    <div className="mx-auto flex min-h-dvh max-w-lg items-center px-6">
      <PageError
        title="Something went wrong"
        message={error.message || "An unexpected error occurred."}
        onRetry={retry}
        className="w-full"
      />
    </div>
  )
}
