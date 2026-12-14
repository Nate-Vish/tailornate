// Starting board for the role sorting page.
// Since 2026-12-14 the list is the profession names of the HR workbook the owner and the HR
// manager validated that day, written exactly as the workbook writes them: the owner ruled that
// a role exists only if the workbook names it, and that one name is one role. Each role starts
// in the plan the infection-prevention lead gave its counterpart in her arrangement of 2026-12-13.
// guess: true marks a plan we carried over from a neighbouring role, for her to confirm.
// source is for the stored saves only, never shown.
// issue: an open question about the role, shown on the board.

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

export const ROLES: Role[] = [
  // minimum
  { id: "kitchen-staff", title: "עובד מטבח", startColumn: "minimum", guess: false, source: "hr-workbook" },
  { id: "social-worker", title: "עובד\\ת סוציאלי", startColumn: "minimum", guess: false, source: "hr-workbook" },
  { id: "maintenance", title: "איש אחזקה", startColumn: "minimum", guess: false, source: "hr-workbook" },
  { id: "pharmacist", title: "רוקח\\ת +סייעת", startColumn: "minimum", guess: false, source: "hr-workbook" },
  { id: "secretaries", title: "מזכיר/ה", startColumn: "minimum", guess: false, source: "hr-workbook" },
  { id: "accountant", title: "מנהלת חשבונות", startColumn: "minimum", guess: false, source: "hr-workbook" },
  { id: "reception", title: "פקידות קבלה", startColumn: "minimum", guess: false, source: "hr-workbook" },
  { id: "welfare-community", title: "רווחה וקהילה", startColumn: "minimum", guess: false, source: "hr-workbook" },
  { id: "admin-director", title: "מנהל אדמיניסטרטיבי", startColumn: "minimum", guess: false, source: "hr-workbook" },
  { id: "payroll", title: "חשב/ת שכר", startColumn: "minimum", guess: false, source: "hr-workbook" },
  { id: "housemother", title: "אם בית", startColumn: "minimum", guess: false, source: "hr-workbook" },
  { id: "purchasing-manager", title: "מנהלת רכש אחזקה", startColumn: "minimum", guess: false, source: "hr-workbook" },
  { id: "hr-manager", title: "מנהלת משאבי אנוש", startColumn: "minimum", guess: false, source: "hr-workbook" },
  { id: "religious-services", title: "שירותי דת/ רב", startColumn: "minimum", guess: false, source: "hr-workbook" },
  { id: "messengers", title: "שליחויות", startColumn: "minimum", guess: false, source: "hr-workbook" },
  { id: "it-manager", title: "מנהל מערכות מחשוב", startColumn: "minimum", guess: false, source: "hr-workbook" },
  { id: "medical-secretary", title: "מזכירה רפואית", startColumn: "minimum", guess: true, source: "hr-workbook", issue: "התוכנית נלקחה מ״מזכירות״ בסידור של 13 בדצמבר. נכון?" },
  { id: "executive-secretary", title: "מזכירות הנהלה", startColumn: "minimum", guess: true, source: "hr-workbook", issue: "התוכנית נלקחה מ״מזכירות״ בסידור של 13 בדצמבר. נכון?" },
  { id: "admissions-manager", title: "מנהלת משרד קבלת חולים", startColumn: "minimum", guess: true, source: "hr-workbook", issue: "לא היה בלוח לפני האקסל. באיזו תוכנית?" },
  { id: "admissions-secretary", title: "מזכירת משרד לקבלת חולים", startColumn: "minimum", guess: true, source: "hr-workbook", issue: "התוכנית נלקחה מ״פקידות קבלה״ בסידור של 13 בדצמבר. נכון?" },
  { id: "kashrut-supervisor", title: "משגיח כשרות שבת", startColumn: "minimum", guess: true, source: "hr-workbook", issue: "לא היה בלוח לפני האקסל. באיזו תוכנית?" },
  { id: "social-service-manager", title: "מנהלת שירות סוציאלי", startColumn: "minimum", guess: true, source: "hr-workbook", issue: "התוכנית נלקחה מ״עובד סוציאלי״ בסידור של 13 בדצמבר. נכון?" },
  { id: "maintenance-manager", title: "מנהל אחזקה", startColumn: "minimum", guess: true, source: "hr-workbook", issue: "התוכנית נלקחה מ״אחזקה״ בסידור של 13 בדצמבר. נכון?" },
  { id: "social-service-secretary", title: "מזכיר/ה שירות סוציאלי", startColumn: "minimum", guess: true, source: "hr-workbook", issue: "התוכנית נלקחה מ״מזכירות״ בסידור של 13 בדצמבר. נכון?" },
  // basic
  { id: "caregiver", title: "מטפל\\ת", startColumn: "basic", guess: false, source: "hr-workbook" },
  { id: "physiotherapist", title: "פיזיוטרפיסט\\ית", startColumn: "basic", guess: false, source: "hr-workbook" },
  { id: "housekeeping-laundry-grounds", title: "משק + מכבסה + חצרן", startColumn: "basic", guess: false, source: "hr-workbook" },
  { id: "occupational-therapist", title: "מרפא בעיסוק", startColumn: "basic", guess: false, source: "hr-workbook" },
  { id: "speech-therapist", title: "קלינאית תקשורת", startColumn: "basic", guess: false, source: "hr-workbook" },
  { id: "activity", title: "תעסוקה", startColumn: "basic", guess: false, source: "hr-workbook" },
  { id: "dietitian", title: "דיאטנית", startColumn: "basic", guess: false, source: "hr-workbook" },
  { id: "volunteers", title: "מתנדבים", startColumn: "basic", guess: false, source: "hr-workbook" },
  { id: "food-distribution", title: "חלוקת אוכל", startColumn: "basic", guess: false, source: "hr-workbook" },
  { id: "respiratory-tech", title: "מנהל טכנאי מכונות הנשמה", startColumn: "basic", guess: false, source: "hr-workbook" },
  { id: "pedicure-hairdressing", title: "פדיקור\\ספרות", startColumn: "basic", guess: false, source: "hr-workbook" },
  { id: "medical-equipment-tech", title: "טכנאית מכשור רפואי", startColumn: "basic", guess: false, source: "hr-workbook" },
  { id: "medical-director", title: "מנהל רפואי", startColumn: "basic", guess: false, source: "hr-workbook" },
  { id: "occupational-therapist-f", title: "מרפאה בעיסוק", startColumn: "basic", guess: false, source: "hr-workbook", issue: "באקסל זה שם נפרד מ״מרפא בעיסוק״. אותו תפקיד, או שניים?" },
  { id: "physio-ot-aide", title: "סייע לפיזי' + רב\"ע", startColumn: "basic", guess: true, source: "hr-workbook", issue: "התוכנית נלקחה מ״עוזר פיזיותרפיה״ בסידור של 13 בדצמבר. נכון?" },
  { id: "nutrition-manager", title: "מנהלת שירותי תזונה", startColumn: "basic", guess: true, source: "hr-workbook", issue: "התוכנית נלקחה מ״דיאטן״ בסידור של 13 בדצמבר. נכון?" },
  { id: "day-rehab-manager", title: "פיזיוטרפיסט\\ית/ מנהל שיקום יום", startColumn: "basic", guess: true, source: "hr-workbook", issue: "התוכנית נלקחה מ״פיזיותרפיסט״ בסידור של 13 בדצמבר. נכון?" },
  // extended
  { id: "nurse", title: "אח\\אחות מוסמך", startColumn: "extended", guess: false, source: "hr-workbook" },
  { id: "physician", title: "רופאים", startColumn: "extended", guess: false, source: "hr-workbook" },
  { id: "practical-nurse", title: "אח\\אחות מעשי", startColumn: "extended", guess: false, source: "hr-workbook" },
  { id: "ward-head-nurse", title: "אחות אחראית מחלקה", startColumn: "extended", guess: false, source: "hr-workbook" },
  { id: "chief-nurse", title: "מנהלת סיעוד / אחות ראשית", startColumn: "extended", guess: false, source: "hr-workbook" },
  { id: "infection-prevention-lead", title: "אחראית מניעת זיהומים", startColumn: "extended", guess: false, source: "hr-workbook" },
  { id: "ward-head-nurse-m", title: "אח אחראי מחלקה", startColumn: "extended", guess: false, source: "hr-workbook", issue: "באקסל זה שם נפרד מ״אחות אחראית מחלקה״. אותו תפקיד, או שניים?" },
]
