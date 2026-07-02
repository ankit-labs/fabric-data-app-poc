export interface PharmaBrand {
  id: string;
  name: string;
  therapyArea: string;
  isOwnBrand: boolean;
  current: AccessMetrics;
  history: QuarterlyMetrics[];
}

export interface AccessMetrics {
  livesCoveredPct: number;
  formularyTier: 1 | 2 | 3;
  rebatePct: number;
  grossPrice: number;
  netPrice: number;
  patientSharePct: number;
  annualRevenueM: number;
}

export interface QuarterlyMetrics {
  quarter: string;
  livesCoveredPct: number;
  patientSharePct: number;
  netPrice: number;
  revenueM: number;
}

export interface ScenarioChange {
  brandId: string;
  metric: keyof AccessMetrics;
  newValue: number;
}

export function calculateImpact(
  brand: PharmaBrand,
  change: ScenarioChange,
): { projected: AccessMetrics; delta: Partial<Record<string, number>> } {
  const base = brand.current;
  const projected = { ...base, [change.metric]: change.newValue };
  const delta: Partial<Record<string, number>> = {};

  if (change.metric === "rebatePct") {
    const oldRebate = base.rebatePct;
    const diff = change.newValue - oldRebate;
    projected.netPrice = Math.round(base.grossPrice * (1 - change.newValue / 100));
    projected.patientSharePct = Math.min(90, base.patientSharePct + diff * 1.2);
    projected.livesCoveredPct = Math.min(95, base.livesCoveredPct + diff * 0.8);
    projected.annualRevenueM = Math.round((projected.netPrice * projected.patientSharePct * 50000) / 1_000_000);
    delta.netPrice = projected.netPrice - base.netPrice;
    delta.patientSharePct = projected.patientSharePct - base.patientSharePct;
    delta.livesCoveredPct = projected.livesCoveredPct - base.livesCoveredPct;
    delta.annualRevenueM = projected.annualRevenueM - base.annualRevenueM;
  }

  if (change.metric === "netPrice") {
    const diff = change.newValue - base.netPrice;
    projected.rebatePct = Math.round((1 - change.newValue / base.grossPrice) * 100);
    projected.patientSharePct = Math.max(10, base.patientSharePct - diff / 500);
    projected.annualRevenueM = Math.round((change.newValue * projected.patientSharePct * 50000) / 1_000_000);
    delta.rebatePct = projected.rebatePct - base.rebatePct;
    delta.patientSharePct = projected.patientSharePct - base.patientSharePct;
    delta.annualRevenueM = projected.annualRevenueM - base.annualRevenueM;
  }

  if (change.metric === "formularyTier") {
    const oldTier = base.formularyTier;
    const improvement = oldTier - change.newValue;
    projected.livesCoveredPct = Math.min(95, base.livesCoveredPct + improvement * 12);
    projected.patientSharePct = Math.min(85, base.patientSharePct + improvement * 8);
    projected.annualRevenueM = Math.round((projected.netPrice * projected.patientSharePct * 50000) / 1_000_000);
    delta.livesCoveredPct = projected.livesCoveredPct - base.livesCoveredPct;
    delta.patientSharePct = projected.patientSharePct - base.patientSharePct;
    delta.annualRevenueM = projected.annualRevenueM - base.annualRevenueM;
  }

  return { projected, delta };
}

function generateHistory(base: AccessMetrics): QuarterlyMetrics[] {
  const quarters = ["Q1 2025", "Q2 2025", "Q3 2025", "Q4 2025", "Q1 2026", "Q2 2026"];
  return quarters.map((q, i) => {
    const drift = (i - 2.5) * 2;
    return {
      quarter: q,
      livesCoveredPct: Math.round(Math.min(95, Math.max(20, base.livesCoveredPct + drift + Math.random() * 4))),
      patientSharePct: Math.round(Math.min(90, Math.max(5, base.patientSharePct + drift * 0.8 + Math.random() * 3))),
      netPrice: Math.round(base.netPrice + drift * 150 + (Math.random() - 0.5) * 200),
      revenueM: Math.round(base.annualRevenueM / 4 + drift * 3 + (Math.random() - 0.5) * 5),
    };
  });
}

export const pharmaBrands: PharmaBrand[] = [
  {
    id: "brand-a",
    name: "OncoGuard",
    therapyArea: "Oncology",
    isOwnBrand: true,
    current: { livesCoveredPct: 78, formularyTier: 2, rebatePct: 35, grossPrice: 19200, netPrice: 12500, patientSharePct: 32, annualRevenueM: 520 },
    history: generateHistory({ livesCoveredPct: 78, formularyTier: 2, rebatePct: 35, grossPrice: 19200, netPrice: 12500, patientSharePct: 32, annualRevenueM: 520 }),
  },
  {
    id: "brand-b",
    name: "CardioVive",
    therapyArea: "Cardiology",
    isOwnBrand: true,
    current: { livesCoveredPct: 65, formularyTier: 3, rebatePct: 28, grossPrice: 11400, netPrice: 8200, patientSharePct: 22, annualRevenueM: 310 },
    history: generateHistory({ livesCoveredPct: 65, formularyTier: 3, rebatePct: 28, grossPrice: 11400, netPrice: 8200, patientSharePct: 22, annualRevenueM: 310 }),
  },
  {
    id: "brand-c",
    name: "NeuroCalm",
    therapyArea: "Neurology",
    isOwnBrand: true,
    current: { livesCoveredPct: 45, formularyTier: 3, rebatePct: 22, grossPrice: 22500, netPrice: 15000, patientSharePct: 15, annualRevenueM: 180 },
    history: generateHistory({ livesCoveredPct: 45, formularyTier: 3, rebatePct: 22, grossPrice: 22500, netPrice: 15000, patientSharePct: 15, annualRevenueM: 180 }),
  },
  {
    id: "comp-x",
    name: "ChemoShield",
    therapyArea: "Oncology",
    isOwnBrand: false,
    current: { livesCoveredPct: 82, formularyTier: 2, rebatePct: 40, grossPrice: 19700, netPrice: 11800, patientSharePct: 38, annualRevenueM: 610 },
    history: generateHistory({ livesCoveredPct: 82, formularyTier: 2, rebatePct: 40, grossPrice: 19700, netPrice: 11800, patientSharePct: 38, annualRevenueM: 610 }),
  },
  {
    id: "comp-y",
    name: "VascuCare",
    therapyArea: "Cardiology",
    isOwnBrand: false,
    current: { livesCoveredPct: 70, formularyTier: 2, rebatePct: 32, grossPrice: 11600, netPrice: 7900, patientSharePct: 28, annualRevenueM: 380 },
    history: generateHistory({ livesCoveredPct: 70, formularyTier: 2, rebatePct: 32, grossPrice: 11600, netPrice: 7900, patientSharePct: 28, annualRevenueM: 380 }),
  },
  {
    id: "comp-z",
    name: "SynapseRx",
    therapyArea: "Neurology",
    isOwnBrand: false,
    current: { livesCoveredPct: 55, formularyTier: 3, rebatePct: 25, grossPrice: 21800, netPrice: 14200, patientSharePct: 18, annualRevenueM: 210 },
    history: generateHistory({ livesCoveredPct: 55, formularyTier: 3, rebatePct: 25, grossPrice: 21800, netPrice: 14200, patientSharePct: 18, annualRevenueM: 210 }),
  },
];

export const therapyAreas = ["Oncology", "Cardiology", "Neurology"];

export const metricLabels: Record<keyof AccessMetrics, string> = {
  livesCoveredPct: "Lives covered",
  formularyTier: "Formulary tier",
  rebatePct: "Rebate",
  grossPrice: "Gross price",
  netPrice: "Net price",
  patientSharePct: "Patient share",
  annualRevenueM: "Annual revenue",
};

export const metricFormats: Record<keyof AccessMetrics, string> = {
  livesCoveredPct: "0%",
  formularyTier: "0",
  rebatePct: "0%",
  grossPrice: "$#,0",
  netPrice: "$#,0",
  patientSharePct: "0%",
  annualRevenueM: "$#,0M",
};

export function formatMetric(metric: keyof AccessMetrics, value: number): string {
  switch (metric) {
    case "livesCoveredPct":
    case "rebatePct":
    case "patientSharePct":
      return `${Math.round(value)}%`;
    case "formularyTier":
      return `Tier ${value}`;
    case "grossPrice":
    case "netPrice":
      return `$${value.toLocaleString()}`;
    case "annualRevenueM":
      return `$${value}M`;
    default:
      return String(value);
  }
}
