import { useEffect, useRef } from "react"
import { Link, Outlet, ScrollRestoration, useLocation } from "react-router"

import { Announcer } from "@/components/announcer"
import { TextLink } from "@/components/ui/text-link"

/** Moves focus to the new page's title after a navigation, as a page load would. */
function useFocusTitleOnNavigation() {
  const { pathname } = useLocation()
  const previous = useRef(pathname)

  useEffect(() => {
    if (previous.current === pathname) return
    previous.current = pathname
    document.querySelector<HTMLElement>("main h1")?.focus({ preventScroll: true })
  }, [pathname])
}

function FooterLink() {
  const { pathname } = useLocation()
  if (pathname.startsWith("/mentor")) {
    return (
      <p>
        Booking for a child?{" "}
        <TextLink asChild>
          <Link to="/">Book a free trial class</Link>
        </TextLink>
      </p>
    )
  }
  return (
    <p>
      Are you a mentor?{" "}
      <TextLink asChild>
        <Link to="/mentor">See your classes</Link>
      </TextLink>
    </p>
  )
}

export function Layout() {
  useFocusTitleOnNavigation()

  return (
    <Announcer>
      <div className="mx-auto flex min-h-dvh w-full max-w-page flex-col px-4 sm:px-6">
        <header className="border-b border-border py-3">
          <TextLink asChild tone="ink" size="target" className="font-heading text-lg font-semibold">
            <Link to="/">Trial classes</Link>
          </TextLink>
        </header>
        <main className="flex-1 py-8 sm:py-12">
          <Outlet />
        </main>
        <footer className="border-t border-border py-6 text-muted-foreground">
          <FooterLink />
        </footer>
      </div>
      <ScrollRestoration />
    </Announcer>
  )
}
