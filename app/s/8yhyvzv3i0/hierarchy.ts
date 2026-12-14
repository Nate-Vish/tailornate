// Starting hierarchy for the tree under the role board: positions only, never a person.
// Since 2026-12-14 every position is a profession name of the HR workbook the owner and the HR
// manager validated that day, written as the workbook writes it. The shape is a first draft that
// keeps the whiteboard's three branches (nursing, medical, administration); the people who know
// the house drag the boxes to where they belong. The top position is not in the workbook.
// To add a node, add one line; parent is the id of the node above it (null for the top).

export type TreeNode = {
  id: string
  title: string
  parent: string | null
  issue?: string
}

const HATS: [string, string][] = [
  ["hat-safety", "רכז בטיחות הטיפול"],
  ["hat-infection", "רכז מניעת זיהומים"],
  ["hat-nutrition", "רכז הזנה והאכלה"],
  ["hat-drugs", "רכז שימוש מושכל בתרופות"],
  ["hat-palliative", "רכז טיפול תומך וכאב"],
  ["hat-emergency", "רכז חירום"],
  ["hat-experience", "רכז חוויית המטופל"],
  ["hat-continence", "רכז דפוסי הפרשות"],
  ["hat-wounds", "רכז פצע וסטומה"],
  ["hat-abuse", "רכז מניעת התעמרות"],
  ["hat-harassment", "ממונה מניעת הטרדה מינית"],
]

export const TREE: TreeNode[] = [
  { id: "t-ceo", title: "מנכ״ל", parent: null, issue: "לא מופיע באקסל העובדים. להשאיר בראש העץ?" },
  { id: "t-chief-nurse", title: "מנהלת סיעוד / אחות ראשית", parent: "t-ceo" },
  { id: "t-infection-lead", title: "אחראית מניעת זיהומים", parent: "t-chief-nurse" },
  { id: "t-ward-head-nurse", title: "אחות אחראית מחלקה", parent: "t-chief-nurse" },
  { id: "t-nurses", title: "אח\\אחות מוסמך", parent: "t-ward-head-nurse" },
  { id: "t-practical-nurses", title: "אח\\אחות מעשי", parent: "t-ward-head-nurse" },
  { id: "t-caregivers", title: "מטפל\\ת", parent: "t-ward-head-nurse" },
  { id: "t-ward-head-nurse-m", title: "אח אחראי מחלקה", parent: "t-chief-nurse", issue: "באקסל זה שם נפרד מ״אחות אחראית מחלקה״. אותו תפקיד, או שניים?" },
  { id: "t-medical-director", title: "מנהל רפואי", parent: "t-ceo" },
  { id: "t-physicians", title: "רופאים", parent: "t-medical-director" },
  { id: "t-admin-director", title: "מנהל אדמיניסטרטיבי", parent: "t-ceo" },
  { id: "t-hr-manager", title: "מנהלת משאבי אנוש", parent: "t-admin-director" },
  { id: "t-payroll", title: "חשב/ת שכר", parent: "t-hr-manager" },
  { id: "t-welfare", title: "רווחה וקהילה", parent: "t-hr-manager" },
  { id: "t-volunteers", title: "מתנדבים", parent: "t-hr-manager" },
  { id: "t-accountant", title: "מנהלת חשבונות", parent: "t-admin-director" },
  { id: "t-it-manager", title: "מנהל מערכות מחשוב", parent: "t-admin-director" },
  { id: "t-purchasing", title: "מנהלת רכש אחזקה", parent: "t-admin-director" },
  { id: "t-maintenance-manager", title: "מנהל אחזקה", parent: "t-admin-director" },
  { id: "t-staff-maintenance", title: "איש אחזקה", parent: "t-maintenance-manager" },
  { id: "t-admissions-manager", title: "מנהלת משרד קבלת חולים", parent: "t-admin-director" },
  { id: "t-admissions-secretary", title: "מזכירת משרד לקבלת חולים", parent: "t-admissions-manager" },
  { id: "t-reception", title: "פקידות קבלה", parent: "t-admissions-manager" },
  { id: "t-housemother", title: "אם בית", parent: "t-admin-director" },
  { id: "t-staff-housekeeping", title: "משק + מכבסה + חצרן", parent: "t-housemother" },
  { id: "t-nutrition-manager", title: "מנהלת שירותי תזונה", parent: "t-admin-director" },
  { id: "t-staff-diet", title: "דיאטנית", parent: "t-nutrition-manager" },
  { id: "t-staff-kitchen", title: "עובד מטבח", parent: "t-admin-director" },
  { id: "t-food-distribution", title: "חלוקת אוכל", parent: "t-admin-director" },
  { id: "t-social-manager", title: "מנהלת שירות סוציאלי", parent: "t-admin-director" },
  { id: "t-staff-social", title: "עובד\\ת סוציאלי", parent: "t-social-manager" },
  { id: "t-social-secretary", title: "מזכיר/ה שירות סוציאלי", parent: "t-social-manager" },
  { id: "t-day-rehab-manager", title: "פיזיוטרפיסט\\ית/ מנהל שיקום יום", parent: "t-admin-director" },
  { id: "t-staff-physio", title: "פיזיוטרפיסט\\ית", parent: "t-admin-director" },
  { id: "t-physio-ot-aide", title: "סייע לפיזי' + רב\"ע", parent: "t-admin-director" },
  { id: "t-staff-ot", title: "מרפא בעיסוק", parent: "t-admin-director" },
  { id: "t-staff-ot-f", title: "מרפאה בעיסוק", parent: "t-admin-director", issue: "באקסל זה שם נפרד מ״מרפא בעיסוק״. אותו תפקיד, או שניים?" },
  { id: "t-staff-slp", title: "קלינאית תקשורת", parent: "t-admin-director" },
  { id: "t-activity", title: "תעסוקה", parent: "t-admin-director" },
  { id: "t-staff-pharmacy", title: "רוקח\\ת +סייעת", parent: "t-admin-director" },
  { id: "t-staff-respiratory", title: "מנהל טכנאי מכונות הנשמה", parent: "t-admin-director" },
  { id: "t-medical-equipment", title: "טכנאית מכשור רפואי", parent: "t-admin-director" },
  { id: "t-staff-secretaries", title: "מזכירה רפואית", parent: "t-admin-director" },
  { id: "t-secretaries", title: "מזכיר/ה", parent: "t-admin-director" },
  { id: "t-executive-secretary", title: "מזכירות הנהלה", parent: "t-admin-director" },
  { id: "t-religious", title: "שירותי דת/ רב", parent: "t-admin-director" },
  { id: "t-kashrut", title: "משגיח כשרות שבת", parent: "t-religious" },
  { id: "t-messengers", title: "שליחויות", parent: "t-admin-director" },
  { id: "t-pedicure", title: "פדיקור\\ספרות", parent: "t-admin-director" },

  { id: "t-hats", title: "רכזי תחום (תפקיד נוסף)", parent: null },
  ...HATS.map(([id, title]): TreeNode => ({ id, title, parent: "t-hats" })),
  { id: "t-ward-trustees", title: "נאמני תחום בכל מחלקה (תפקיד נוסף)", parent: "t-hats" },
]
