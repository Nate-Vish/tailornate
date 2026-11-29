// Starting board for the role sorting page. To add a role, add one line.
// guess: true marks our guess; false marks a placement that came from the
// person filling the board. source is for the stored saves only, never shown.

export const COLUMNS = ["minimum", "basic", "extended"] as const
export type Column = (typeof COLUMNS)[number]

export const COLUMN_LABEL: Record<Column, string> = {
  minimum: "מינימום",
  basic: "בסיס",
  extended: "מורחבת",
}

export type Source = "handwritten" | "hr-workbook" | "org-chart"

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

  // Basic, our guess: hers, but two of her own sources disagree
  { id: "physiotherapist", title: "פיזיותרפיסט", startColumn: "basic", guess: true, source: "handwritten" },
  { id: "aide", title: "כוח עזר", startColumn: "basic", guess: true, source: "handwritten" },

  // Extended, our guess
  { id: "caregiver", title: "מטפל/ת", startColumn: "extended", guess: true, source: "hr-workbook" },
  { id: "practical-nurse", title: "אח/אחות מעשי/ת", startColumn: "extended", guess: true, source: "hr-workbook" },

  // Basic, our guess
  { id: "housekeeping-laundry-grounds", title: "משק, מכבסה וחצרנים", startColumn: "basic", guess: true, source: "hr-workbook" },
  { id: "activity", title: "תעסוקה", startColumn: "basic", guess: true, source: "hr-workbook" },
  { id: "volunteers", title: "מתנדבים", startColumn: "basic", guess: true, source: "hr-workbook" },
  { id: "food-distribution", title: "חלוקת אוכל", startColumn: "basic", guess: true, source: "hr-workbook" },
  { id: "pedicure-hairdressing", title: "פדיקור וספרות", startColumn: "basic", guess: true, source: "hr-workbook" },
  { id: "medical-equipment-tech", title: "טכנאית מכשור רפואי", startColumn: "basic", guess: true, source: "hr-workbook" },

  // Minimum, our guess
  { id: "reception", title: "פקידות קבלה", startColumn: "minimum", guess: true, source: "hr-workbook" },
  { id: "welfare-community", title: "רווחה וקהילה", startColumn: "minimum", guess: true, source: "hr-workbook" },
  { id: "religious-services", title: "שירותי דת", startColumn: "minimum", guess: true, source: "hr-workbook" },
  { id: "housemother", title: "אם בית", startColumn: "minimum", guess: true, source: "hr-workbook" },
  { id: "messengers", title: "שליחויות", startColumn: "minimum", guess: true, source: "hr-workbook" },
  { id: "bookkeeper", title: "מנהלת חשבונות", startColumn: "minimum", guess: true, source: "hr-workbook" },
  { id: "payroll", title: "חשב/ת שכר", startColumn: "minimum", guess: true, source: "hr-workbook" },
  { id: "admin-director", title: "מנהל אדמיניסטרטיבי", startColumn: "minimum", guess: true, source: "hr-workbook" },
  { id: "it-manager", title: "מנהל מערכות מחשוב", startColumn: "minimum", guess: true, source: "hr-workbook" },
  // Every role of the organisation chart, on the owner's word; the person sorting removes what does not apply.
  { id: "ceo", title: "מנכ״ל", startColumn: "minimum", guess: true, source: "org-chart" },
  { id: "day-rehab", title: "שיקום יום", startColumn: "basic", guess: true, source: "org-chart" },
  { id: "domain-lead", title: "ראש תחום", startColumn: "basic", guess: true, source: "org-chart" },
  { id: "medical-director", title: "מנהל רפואי", startColumn: "extended", guess: true, source: "org-chart" },
  { id: "deputy-medical-director", title: "סגן מנהל רפואי", startColumn: "extended", guess: true, source: "org-chart" },
  { id: "division-manager", title: "מנהל חטיבה", startColumn: "extended", guess: true, source: "org-chart" },
  { id: "ward-manager", title: "מנהל מחלקה", startColumn: "extended", guess: true, source: "org-chart" },
  { id: "chief-nurse", title: "אחות ראשית", startColumn: "extended", guess: true, source: "org-chart" },
  { id: "deputy-chief-nurse", title: "סגנית אחות ראשית", startColumn: "extended", guess: true, source: "org-chart" },
  { id: "general-nurse", title: "אחות כללית", startColumn: "extended", guess: true, source: "org-chart" },
  { id: "division-supervisor", title: "מפקחת חטיבה", startColumn: "extended", guess: true, source: "org-chart" },
  { id: "infection-prevention-lead", title: "אחראית מניעת זיהומים", startColumn: "extended", guess: true, source: "org-chart" },
  { id: "ward-head-nurse", title: "אחות אחראית מחלקה", startColumn: "extended", guess: true, source: "org-chart" },
]
