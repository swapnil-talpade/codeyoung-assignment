import { vi } from "vitest"

export interface RecordedRequest {
  method: string
  url: URL
  headers: Headers
  body: unknown
}

type Reply = Response | Error
/** A reply, or a function giving one; a function can return a promise to hold the request open. */
type Answer = Reply | ((request: RecordedRequest) => Reply | Promise<Reply>)

export function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  })
}

export function errorResponse(
  status: number,
  code: string,
  message = "",
  details: Record<string, unknown> = {},
): Response {
  return jsonResponse(status, { error: { code, message, details } })
}

/**
 * An answer the server takes its time over: the request stays open until `release` is
 * called, so a test can look at the page while it is still loading.
 */
export function heldAnswer(reply: Reply) {
  let release = () => {}
  const sent = new Promise<Reply>((resolve) => {
    release = () => resolve(reply)
  })
  return { answer: () => sent, release }
}

/** What fetch rejects with when the server cannot be reached. */
export function networkFailure(): Error {
  return new TypeError("Failed to fetch")
}

/**
 * Replaces fetch, the app's only way out, with one that answers by method and path:
 * `"GET /api/slots"`. A route given several answers gives them in turn and then repeats
 * the last. Every request is recorded, headers and parsed body included.
 */
export function mockApi(routes: Record<string, Answer | Answer[]>) {
  const queues = new Map(
    Object.entries(routes).map(([route, answers]) => [
      route,
      Array.isArray(answers) ? [...answers] : [answers],
    ]),
  )
  const requests: RecordedRequest[] = []

  const fetchMock = vi.fn<typeof fetch>(async (input, init = {}) => {
    const url = new URL(String(input), "http://localhost")
    const request: RecordedRequest = {
      method: init.method ?? "GET",
      url,
      headers: new Headers(init.headers),
      body: typeof init.body === "string" ? JSON.parse(init.body) : undefined,
    }
    requests.push(request)

    const route = `${request.method} ${url.pathname}`
    const queue = queues.get(route)
    if (!queue) throw new Error(`No mocked answer for ${route}`)
    const answer = queue.length > 1 ? queue.shift() : queue[0]
    if (!answer) throw new Error(`No mocked answer for ${route}`)
    const reply = typeof answer === "function" ? await answer(request) : answer
    if (reply instanceof Error) throw reply
    return reply.clone()
  })

  vi.stubGlobal("fetch", fetchMock)
  return { requests, fetchMock }
}
