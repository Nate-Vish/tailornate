// Starting board for the role sorting page. To add a role, add one line.
// guess: true marks our guess; false marks a placement that came from the
// person filling the board. source is for the stored saves only, never shown.
// issue: an open question about the role, shown on the board, for the people who
// settle the role list together (where the system's list and this one differ).

export const COLUMNS = ["minimum", "basic", "extended"] as const
export type Column = (typeof COLUMNS)[number]

export const COLUMN_LABEL: Record<Column, string> = {
  minimum: "מינימום",
  basic: "בסיס",
  extended: "מורחבת",
}

export type Source = "handwritten" | "hr-workbook" | "org-chart" | "system"

export type Role = {
  id: string
  title: string
  startColumn: Column
  guess: boolean
  source: Source
  issue?: string
}

const MANAGEMENT =
  "תפקיד ניהולי. לפי הכלל, סוג התפקיד של מנהל הוא המקצוע שלו, והניהול הוא מקום בהיררכיה. להשאיר כסוג תפקיד, או להסיר?"
const NOT_IN_SYSTEM = "לא קיים במערכת היום. זה תפקיד אצלכם, שצריך להוסיף?"
const ONLY_IN_SYSTEM = "קיים במערכת, ולא ברשימה שלכם. יש אצלכם תפקיד כזה? אם כן, באיזו תוכנית?"
const SOURCES_DISAGREE = "שני מקורות סותרים זה את זה לגבי התוכנית. באיזו תוכנית?"
const rename = (name: string) => `במערכת השם הוא ״${name}״. איך קוראים לתפקיד?`

const LIST: Role[] = [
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
  // In the system's list of role types and not in the organisation's lists; placed as our guess.
  { id: "psychologist", title: "פסיכולוג", startColumn: "basic", guess: true, source: "system" },
  { id: "collections", title: "רכז גבייה", startColumn: "minimum", guess: true, source: "system" },
  { id: "plumber", title: "שרברב", startColumn: "minimum", guess: true, source: "system" },
  { id: "electrician", title: "חשמלאי", startColumn: "minimum", guess: true, source: "system" },
  { id: "safety-officer", title: "ממונה בטיחות", startColumn: "minimum", guess: true, source: "system" },
  { id: "physio-assistant", title: "עוזר פיזיותרפיה", startColumn: "basic", guess: true, source: "system" },
  { id: "hr-manager", title: "מנהל משאבי אנוש", startColumn: "minimum", guess: true, source: "system" },
  { id: "purchasing-manager", title: "מנהל רכש ואחזקה", startColumn: "minimum", guess: true, source: "system" },
  { id: "vent-ward-lead", title: "אחראי מחלקת מונשמים", startColumn: "extended", guess: true, source: "system" },
  { id: "housekeeping-supervisor", title: "מפקח משק", startColumn: "basic", guess: true, source: "system" },
]

// Where the system's list of role types and this board differ, by role id.
const ISSUES: Record<string, string> = {
  "domain-lead": MANAGEMENT,
  "deputy-medical-director": MANAGEMENT,
  "division-manager": MANAGEMENT,
  "ward-manager": MANAGEMENT,
  "deputy-chief-nurse": MANAGEMENT,
  "general-nurse": "במערכת רשומה כסגנות הנהלה. תפקיד ניהולי, או אחות?",
  "division-supervisor": MANAGEMENT,
  "infection-prevention-lead": MANAGEMENT,
  "ward-head-nurse": MANAGEMENT,
  "hr-manager": MANAGEMENT,
  "purchasing-manager": MANAGEMENT,
  "vent-ward-lead": MANAGEMENT,
  "housekeeping-supervisor": MANAGEMENT,
  "medical-director": `${MANAGEMENT} בסידור שנשמר ב־1 בדצמבר הוא הועבר למינימום, ורופא נמצא במורחבת.`,
  "chief-nurse": `${MANAGEMENT} בסידור שנשמר ב־1 בדצמבר היא הועברה לבסיס, ואחות נמצאת במורחבת.`,
  "day-rehab": "שיקום יום הוא יחידה ולא תפקיד. מי עובד בה, ובאיזה תפקיד?",
  housemother: "במערכת, ״אם בית״ רשומה כתפקיד ניהולי. ניהול, או מקצוע?",
  "it-manager": rename("מנהל מערכות מידע"),
  "imaging-tech": rename("טכנאי רנטגן"),
  activity: rename("מדריך תעסוקה"),
  secretaries: "במערכת יש רק ״מזכירה רפואית״. תפקיד אחד, או שניים?",
  "housekeeping-laundry-grounds": "במערכת אלה שלושה תפקידים: עובד ניקיון, עובד מכבסה ועובד חצר. תפקיד אחד, או שלושה?",
  physiotherapist: SOURCES_DISAGREE,
  aide: `${SOURCES_DISAGREE} וגם: במערכת ״כוח עזר״ הוא שם אחר של ״מטפל/ת״, שנמצא בתוכנית אחרת. אותו תפקיד, או שניים?`,
  caregiver: "בסידור שנשמר ב־1 בדצמבר הועבר ממורחבת לבסיס. ובמערכת ״כוח עזר״ הוא שם אחר שלו. באיזו תוכנית? ואותו תפקיד כמו כוח עזר?",
  volunteers: "מתנדבים אינם עובדים, ולא קיימים במערכת. לנהל אותם בה?",
  "pharmacy-assistant": NOT_IN_SYSTEM,
  "security-guard": NOT_IN_SYSTEM,
  transporter: NOT_IN_SYSTEM,
  "admin-staff": NOT_IN_SYSTEM,
  reception: NOT_IN_SYSTEM,
  "welfare-community": NOT_IN_SYSTEM,
  "religious-services": NOT_IN_SYSTEM,
  messengers: NOT_IN_SYSTEM,
  "food-distribution": NOT_IN_SYSTEM,
  "pedicure-hairdressing": NOT_IN_SYSTEM,
  "medical-equipment-tech": NOT_IN_SYSTEM,
  "practical-nurse": NOT_IN_SYSTEM,
  psychologist: ONLY_IN_SYSTEM,
  collections: ONLY_IN_SYSTEM,
  plumber: ONLY_IN_SYSTEM,
  electrician: ONLY_IN_SYSTEM,
  "safety-officer": `${ONLY_IN_SYSTEM} במערכת הוא גם תפקיד נוסף שעובד יכול לקבל.`,
  "physio-assistant": `${ONLY_IN_SYSTEM} אולי זה כוח עזר?`,
}

export const ROLES: Role[] = LIST.map((r) => (ISSUES[r.id] ? { ...r, issue: ISSUES[r.id] } : r))
