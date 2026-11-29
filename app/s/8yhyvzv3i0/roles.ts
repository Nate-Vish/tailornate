// Starting board for the role sorting page. To add a role, add one line.
// guess: true marks our guess; false marks a placement that came from the
// person filling the board. source is for the email only, never shown.

export const COLUMNS = ["minimum", "basic", "extended", "none"] as const
export type Column = (typeof COLUMNS)[number]

export const COLUMN_LABEL: Record<Column, string> = {
  minimum: "תוכנית מינימום",
  basic: "תוכנית בסיס",
  extended: "תוכנית מורחבת",
  none: "לא קיים אצלנו",
}

export type Source = "handwritten" | "hr-list" | "org-chart"

export type Role = {
  id: string
  title: string
  startColumn: Column
  guess: boolean
  source: Source
}

export const ROLES: Role[] = [
  // Minimum, placed by her
  { id: "social-worker", title: "עובד סוציאלי", startColumn: "minimum", guess: false, source: "handwritten" },
  { id: "spiritual-care", title: "מלווה רוחני", startColumn: "minimum", guess: false, source: "handwritten" },
  { id: "pharmacist", title: "רוקח", startColumn: "minimum", guess: false, source: "handwritten" },
  { id: "pharmacy-assistant", title: "עוזר רוקח", startColumn: "minimum", guess: false, source: "handwritten" },
  { id: "secretaries", title: "מזכירות", startColumn: "minimum", guess: false, source: "handwritten" },
  { id: "security-guard", title: "מאבטח", startColumn: "minimum", guess: false, source: "handwritten" },
  { id: "transporter", title: "משנע", startColumn: "minimum", guess: false, source: "handwritten" },
  { id: "maintenance", title: "אחזקה", startColumn: "minimum", guess: false, source: "handwritten" },
  { id: "kitchen-staff", title: "עובדי מטבח", startColumn: "minimum", guess: false, source: "handwritten" },
  { id: "admin-staff", title: "עובדי מנהלה", startColumn: "minimum", guess: false, source: "handwritten" },

  // Basic, placed by her
  { id: "dietitian", title: "דיאטן", startColumn: "basic", guess: false, source: "handwritten" },
  { id: "imaging-tech", title: "טכנאי הדמיה", startColumn: "basic", guess: false, source: "handwritten" },
  { id: "respiratory-tech", title: "טכנאי הנשמה", startColumn: "basic", guess: false, source: "handwritten" },
  { id: "occupational-therapist", title: "מרפא בעיסוק", startColumn: "basic", guess: false, source: "handwritten" },
  { id: "speech-therapist", title: "קלינאית תקשורת", startColumn: "basic", guess: false, source: "handwritten" },

  // Extended, placed by her
  { id: "physician", title: "רופא", startColumn: "extended", guess: false, source: "handwritten" },
  { id: "nurse", title: "אחות", startColumn: "extended", guess: false, source: "handwritten" },

  // Minimum, our guess
  { id: "ceo", title: "מנכ״ל", startColumn: "minimum", guess: true, source: "org-chart" },
  { id: "admin-director", title: "מנהל אדמיניסטרטיבי", startColumn: "minimum", guess: true, source: "org-chart" },
  { id: "vp-inpatient", title: "סמנכ״ל אשפוז", startColumn: "minimum", guess: true, source: "hr-list" },
  { id: "hr-manager", title: "מנהלת משאבי אנוש", startColumn: "minimum", guess: true, source: "hr-list" },
  { id: "it-manager", title: "מנהל מערכות מחשוב", startColumn: "minimum", guess: true, source: "hr-list" },
  { id: "bookkeeper", title: "מנהלת חשבונות", startColumn: "minimum", guess: true, source: "hr-list" },
  { id: "payroll", title: "חשבת שכר", startColumn: "minimum", guess: true, source: "hr-list" },
  { id: "billing", title: "גבייה", startColumn: "minimum", guess: true, source: "hr-list" },
  { id: "procurement-manager", title: "מנהלת רכש ואחזקה", startColumn: "minimum", guess: true, source: "hr-list" },
  { id: "maintenance-manager", title: "מנהל אחזקה", startColumn: "minimum", guess: true, source: "hr-list" },
  { id: "plumber", title: "אינסטלטור", startColumn: "minimum", guess: true, source: "hr-list" },
  { id: "electrician", title: "חשמלאי", startColumn: "minimum", guess: true, source: "hr-list" },
  { id: "medical-gases", title: "אחראי גזים רפואיים", startColumn: "minimum", guess: true, source: "hr-list" },
  { id: "water-systems", title: "אחראי מערכות מים", startColumn: "minimum", guess: true, source: "hr-list" },
  { id: "housekeeper", title: "אם הבית", startColumn: "minimum", guess: true, source: "hr-list" },
  { id: "deputy-housekeeper", title: "סגנית אם הבית", startColumn: "minimum", guess: true, source: "hr-list" },
  { id: "household-lead", title: "אחראית משק", startColumn: "minimum", guess: true, source: "hr-list" },
  { id: "groundskeepers", title: "חצרנים", startColumn: "minimum", guess: true, source: "hr-list" },
  { id: "safety-officer", title: "ממונה בטיחות", startColumn: "minimum", guess: true, source: "hr-list" },

  // Basic, our guess (the first two are hers, but two of her sources disagree)
  { id: "physiotherapist", title: "פיזיותרפיסט", startColumn: "basic", guess: true, source: "handwritten" },
  { id: "aide", title: "כוח עזר", startColumn: "basic", guess: true, source: "handwritten" },
  { id: "physio-head", title: "ראש תחום פיזיותרפיה", startColumn: "basic", guess: true, source: "org-chart" },
  { id: "cleaning", title: "ניקיון", startColumn: "basic", guess: true, source: "hr-list" },
  { id: "physio-aide", title: "כוח עזר לפיזיותרפיה", startColumn: "basic", guess: true, source: "hr-list" },
  { id: "ot-aide", title: "כוח עזר לריפוי בעיסוק", startColumn: "basic", guess: true, source: "hr-list" },
  { id: "activity-instructor", title: "מדריכת תעסוקה", startColumn: "basic", guess: true, source: "hr-list" },
  { id: "psychologist", title: "פסיכולוג", startColumn: "basic", guess: true, source: "hr-list" },
  { id: "hairdresser", title: "ספרית", startColumn: "basic", guess: true, source: "hr-list" },
  { id: "pedicurist", title: "פדיקוריסטית", startColumn: "basic", guess: true, source: "hr-list" },
  { id: "laundry", title: "מכבסה", startColumn: "basic", guess: true, source: "hr-list" },
  { id: "food-ward-staff", title: "מחלקות אוכל", startColumn: "basic", guess: true, source: "hr-list" },

  // Extended, our guess
  { id: "caregiver", title: "מטפלת", startColumn: "extended", guess: true, source: "hr-list" },
  { id: "chief-nurse", title: "אחות ראשית", startColumn: "extended", guess: true, source: "org-chart" },
  { id: "deputy-chief-nurse", title: "סגנית אחות ראשית", startColumn: "extended", guess: true, source: "org-chart" },
  { id: "general-nurse", title: "אחות כללית", startColumn: "extended", guess: true, source: "org-chart" },
  { id: "division-supervisor", title: "מפקחת חטיבה", startColumn: "extended", guess: true, source: "org-chart" },
  { id: "head-nurse", title: "אחות אחראית מחלקה", startColumn: "extended", guess: true, source: "org-chart" },
  { id: "infection-prevention", title: "אחראית מניעת זיהומים", startColumn: "extended", guess: true, source: "org-chart" },
  { id: "medical-director", title: "מנהל רפואי", startColumn: "extended", guess: true, source: "org-chart" },
  { id: "deputy-medical-director", title: "סגן מנהל רפואי", startColumn: "extended", guess: true, source: "org-chart" },
  { id: "division-head", title: "מנהל חטיבה", startColumn: "extended", guess: true, source: "org-chart" },
  { id: "ward-head", title: "מנהל מחלקה", startColumn: "extended", guess: true, source: "org-chart" },
]
