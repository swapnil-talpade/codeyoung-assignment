import { QueryClient } from "@tanstack/react-query"

import { ApiError } from "@/api/errors"

/** A 4xx answer will be the same next time, so only 5xx answers and lost requests are retried. */
function shouldRetry(failureCount: number, error: Error): boolean {
  if (error instanceof ApiError && error.status < 500) return false
  return failureCount < 2
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: shouldRetry },
      // A booking is retried only when the parent asks, with the same idempotency key.
      mutations: { retry: false },
    },
  })
}
