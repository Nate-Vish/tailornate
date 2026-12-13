// Small line icons for the page's buttons; they take the text colour.

const line = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2.2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
}

// Points right: back, in a right-to-left page.
export function UndoIcon() {
  return (
    <svg className="rs-icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path d="M15 14l5-5-5-5" {...line} />
      <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" {...line} />
    </svg>
  )
}

export function TreeIcon() {
  return (
    <svg className="rs-icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <rect x="8.5" y="2.5" width="7" height="5" rx="1.2" {...line} />
      <rect x="2.5" y="16.5" width="7" height="5" rx="1.2" {...line} />
      <rect x="14.5" y="16.5" width="7" height="5" rx="1.2" {...line} />
      <path d="M12 7.5v4.5M6 16.5V12h12v4.5" {...line} />
    </svg>
  )
}

// Indented lines, starting at the right as the list does.
export function ListIcon() {
  return (
    <svg className="rs-icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path d="M21 5H7M17 12H3M17 19H3" {...line} />
    </svg>
  )
}
