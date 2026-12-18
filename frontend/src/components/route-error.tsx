import { Page } from "@/components/page"

/** Shown inside the layout if a page fails to render, instead of a blank screen. */
export function RouteError() {
  return (
    <Page title="Something went wrong" heading="Something went wrong on this page">
      <p>Reload the page to try again.</p>
    </Page>
  )
}
