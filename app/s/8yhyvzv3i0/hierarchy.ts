// Starting hierarchy for the tree under the role board: positions and the staff under
// them, as drawn on the hierarchy whiteboard. Positions only, never a person.
// To add a node, add one line; parent is the id of the node above it (null for the top).
// Siblings show in this order (right to left on the whiteboard: nursing, medical, the domains).

export type TreeNode = {
  id: string
  title: string
  parent: string | null
  issue?: string
}

const DOMAINS: [string, string, string][] = [
  ["physio", "פיזיותרפיה", "פיזיותרפיסטים"],
  ["ot", "ריפוי בעיסוק", "מרפאים בעיסוק"],
  ["diet", "תזונה", "דיאטנים"],
  ["slp", "קלינאות תקשורת", "קלינאי תקשורת"],
  ["spiritual", "ליווי רוחני", "מלווים רוחניים"],
  ["social", "שירות סוציאלי", "עובדים סוציאליים"],
  ["housekeeping", "משק", "עובדי משק"],
  ["maintenance", "אחזקה", "עובדי אחזקה"],
  ["kitchen", "מטבח", "עובדי מטבח"],
  ["pharmacy", "רוקחות", "רוקחים"],
  ["respiratory", "טכנאי הנשמה", "טכנאי הנשמה"],
  ["admin", "מנהלה", "עובדי מנהלה"],
  ["secretaries", "מזכירות רפואית", "מזכירות רפואיות"],
  ["day-rehab", "שיקום יום", "צוות שיקום יום"],
  ["paramedical", "פרא רפואי", "צוות פרא רפואי"],
  ["activity", "תעסוקה", "סייעות תעסוקה"],
]

// Divisions and their wards (the owner, 2026-12-17). Wards are places, not positions:
// each holds a ward head nurse with nurses and caregivers under her.
const DIVISIONS: [string, string, [string, string][]][] = [
  ["vent", "חטיבת מונשמים", [["vent-a", "מונשמים א"], ["vent-b", "מונשמים ב"], ["vent-c", "מונשמים ג"], ["vent-d", "מונשמים ד (בפתיחה)"]]],
  ["rehab", "חטיבת שיקום", [["rehab-a", "שיקום א"], ["rehab-b", "שיקום ב"], ["rehab-c", "שיקום ג"]]],
  ["complex", "חטיבת סיעוד מורכב", [["complex-a", "סיעוד מורכב א"], ["complex-b", "סיעוד מורכב ב"], ["nursing-a", "סיעודית א׳"]]],
]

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
  { id: "t-ceo", title: "מנכ״ל", parent: null },
  { id: "t-chief-nurse", title: "אחות ראשית", parent: "t-ceo" },
  { id: "t-deputy-chief-nurse", title: "סגנית אחות ראשית", parent: "t-chief-nurse" },
  { id: "t-general-nurse", title: "אחות כללית", parent: "t-chief-nurse" },
  { id: "t-division-supervisor", title: "מפקחות חטיבות", parent: "t-chief-nurse" },
  { id: "t-infection-lead", title: "אחראית מניעת זיהומים", parent: "t-chief-nurse" },
  ...DIVISIONS.flatMap(([id, division, wards]): TreeNode[] => [
    { id: `t-division-${id}`, title: division, parent: "t-division-supervisor" },
    ...wards.map(([ward, title]): TreeNode => ({ id: `t-ward-${ward}`, title, parent: `t-division-${id}` })),
  ]),
  { id: "t-ward-head-nurse", title: "אחות אחראית מחלקה (בכל מחלקה)", parent: "t-division-supervisor" },
  { id: "t-nurses", title: "אחיות", parent: "t-ward-head-nurse" },
  { id: "t-caregivers", title: "מטפלות", parent: "t-ward-head-nurse" },

  { id: "t-medical-director", title: "מנהל רפואי", parent: "t-ceo" },
  { id: "t-deputy-medical", title: "סגן מנהל רפואי", parent: "t-medical-director" },
  { id: "t-division-manager", title: "מנהל חטיבה", parent: "t-deputy-medical" },
  { id: "t-ward-manager", title: "מנהל מחלקה", parent: "t-division-manager" },
  // Physicians sit under the medical director for now, not by ward (the owner, 2026-12-17).
  { id: "t-physicians", title: "רופאים", parent: "t-medical-director" },

  { id: "t-admin-director", title: "מנהל אדמיניסטרטיבי", parent: "t-ceo" },

  ...DOMAINS.flatMap(([id, domain, staff]): TreeNode[] => [
    { id: `t-head-${id}`, title: `ראש תחום ${domain}`, parent: "t-admin-director" },
    { id: `t-staff-${id}`, title: staff, parent: `t-head-${id}` },
  ]),

  { id: "t-hats", title: "רכזי תחום (תפקיד נוסף)", parent: null },
  ...HATS.map(([id, title]): TreeNode => ({ id, title, parent: "t-hats" })),
  { id: "t-ward-trustees", title: "נאמני תחום בכל מחלקה (תפקיד נוסף)", parent: "t-hats" },
]
