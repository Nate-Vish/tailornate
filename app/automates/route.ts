// Standalone archival page: serve the original document without portfolio CSS/layout.
import { autoMatesHtml } from "./archive"

export const dynamic = "force-static"

export function GET() {
  return new Response(autoMatesHtml, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "X-Robots-Tag": "noindex",
    },
  })
}
