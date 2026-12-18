import "@testing-library/jest-dom/vitest"
import { cleanup } from "@testing-library/react"
import { afterEach, vi } from "vitest"

// Vitest runs without globals, so Testing Library cannot register its own cleanup.
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  sessionStorage.clear()
})

// jsdom lacks these. Radix measures popovers with ResizeObserver, cmdk scrolls the
// active option into view, and React Router restores the scroll position.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStub
Element.prototype.scrollIntoView ??= function scrollIntoView() {}
// jsdom defines scrollTo but only to log "Not implemented", so it is replaced outright.
window.scrollTo = function scrollTo() {}
