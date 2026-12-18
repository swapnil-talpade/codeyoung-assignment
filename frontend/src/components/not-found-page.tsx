import { Link } from "react-router"

import { Page } from "@/components/page"
import { TextLink } from "@/components/ui/text-link"

export function NotFoundPage() {
  return (
    <Page title="Page not found" heading="We can't find that page">
      <p>The address may have a typing mistake in it, or the page may have moved.</p>
      <p>
        <TextLink asChild size="target">
          <Link to="/">Book a free trial class</Link>
        </TextLink>
      </p>
    </Page>
  )
}
