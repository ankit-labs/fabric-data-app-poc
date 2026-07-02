export function extractSnomedDisplayName(sourceValue: string): string {
  try {
    const parsed = JSON.parse(sourceValue);
    const text = parsed.text ?? parsed[0]?.text;
    if (text) return text;
    const display = parsed.coding?.[0]?.display ?? parsed[0]?.coding?.[0]?.display;
    if (display) return display;
    return sourceValue;
  } catch {
    if (sourceValue && sourceValue !== "null") return sourceValue;
    return "Unknown";
  }
}

export function simplifyConditionName(displayName: string): string {
  return displayName
    .replace(/\s*\((disorder|finding|situation|procedure|regime\/therapy)\)/gi, "")
    .replace(/\s*\(procedure\)/gi, "")
    .trim();
}

export interface DiseaseGroup {
  label: string;
  keywords: string[];
  color: string;
}

export const DISEASE_GROUPS: DiseaseGroup[] = [
  { label: "Cardiovascular", keywords: ["heart", "cardiac", "stroke", "hypertension", "coronary", "atrial", "arrhythmia", "infarction", "cardiovascular", "vascular"], color: "#FB5B66" },
  { label: "Respiratory", keywords: ["sinusitis", "pharyngitis", "bronchitis", "lung", "pulmonary", "asthma", "respiratory", "chest", "breath"], color: "#478BDB" },
  { label: "Metabolic / Endocrine", keywords: ["diabetes", "obesity", "hyperlipidemia", "prediabetes", "metabolic", "thyroid", "cholesterol", "triglyceride"], color: "#2ECDAA" },
  { label: "Neurological", keywords: ["alzheimer", "dementia", "stroke", "cognition", "hemorrhage", "gait", "epilepsy", "neurologic", "cerebral", "brain"], color: "#6D44B2" },
  { label: "Cancer / Oncology", keywords: ["neoplasm", "carcinoma", "malignant", "cancer", "tumor", "biopsy", "chemotherapy", "radiation"], color: "#FFA497" },
  { label: "Renal", keywords: ["renal", "kidney", "dialysis", "nephropathy"], color: "#937961" },
  { label: "Musculoskeletal", keywords: ["osteoporosis", "fracture", "arthritis", "bone", "knee", "hip", "joint", "musculoskeletal"], color: "#EA75A5" },
  { label: "Mental Health", keywords: ["depression", "anxiety", "mental", "psychiatric", "mood"], color: "#F2BC5C" },
  { label: "Other", keywords: [], color: "#7C8795" },
];

export function classifyDisease(displayName: string): DiseaseGroup {
  const lower = displayName.toLowerCase();
  for (const group of DISEASE_GROUPS) {
    if (group.label === "Other") continue;
    if (group.keywords.some((kw) => lower.includes(kw))) return group;
  }
  return DISEASE_GROUPS[DISEASE_GROUPS.length - 1];
}
