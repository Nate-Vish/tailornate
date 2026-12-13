import type { Metadata, Viewport } from "next"
import { Rubik } from "next/font/google"
import { COLUMNS, COLUMN_LABEL, ROLES } from "./roles"
import Board, { type StartRole } from "./Board"
import Tree from "./Tree"
import { TREE } from "./hierarchy"
import "./board.css"

const rubik = Rubik({ subsets: ["hebrew", "latin"], weight: ["400", "500", "700"], display: "swap" })

export const metadata: Metadata = {
  title: "סידור תפקידים",
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
  openGraph: { title: "סידור תפקידים", description: "איזו תוכנית חיסונים לכל תפקיד?" },
  twitter: { title: "סידור תפקידים", description: "איזו תוכנית חיסונים לכל תפקיד?" },
}

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#f4efe6" }

export default function Page() {
  // The source of each role stays on the server; the page gets only what it shows.
  const roles: StartRole[] = ROLES.map(({ id, title, startColumn, guess, issue }) => ({ id, title, startColumn, guess, issue }))
  const columns = COLUMNS.map((id) => ({ id, label: COLUMN_LABEL[id] }))
  return (
    <div className={`rs ${rubik.className}`} dir="rtl" lang="he">
      <Board roles={roles} columns={columns} />
      <Tree start={TREE} />
    </div>
  )
}
