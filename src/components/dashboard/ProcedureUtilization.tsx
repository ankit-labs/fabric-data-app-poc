import { useMemo } from "react";
import { useSemanticModelQuery } from "@/hooks/use-semantic-model-query";
import { useFilters } from "@/hooks/use-filters";
import { ChartCard } from "./ChartCard";
import { extractSnomedDisplayName, simplifyConditionName, classifyDisease } from "@/lib/omop-utils";
import { Syringe, Heart, Scan, Stethoscope, Microscope, Pill } from "lucide-react";

const PROCEDURE_ICONS: Record<string, typeof Syringe> = {
  dialysis: Heart,
  medication: Pill,
  cardioversion: Heart,
  echocardiography: Scan,
  chemotherapy: Microscope,
  catheter: Heart,
  oxygen: Stethoscope,
  colonoscopy: Scan,
  mammography: Scan,
  spirometry: Stethoscope,
  xray: Scan,
};

interface ProcedureUtilizationProps {
  connection: string;
}

export function ProcedureUtilization({ connection }: ProcedureUtilizationProps) {
  const query = useMemo(
    () => `EVALUATE SUMMARIZECOLUMNS(OMOP_ProcedureOccurrence[procedure_source_value], "Count", COUNTROWS(OMOP_ProcedureOccurrence)) ORDER BY [Count] DESC`,
    [],
  );
  const { data, isLoading } = useSemanticModelQuery({ connection, query });

  const { activeFilters } = useFilters();

  const topProcedures = useMemo(() => {
    if (data?.status !== "success") return [];
    const rows = data.table.rows as [string, number][];

    const procedureFilter = activeFilters.find((f) => f.id === "procedureType");
    const allowedCategories = procedureFilter?.values ?? [];
    const hasFilter = allowedCategories.length > 0;

    const filtered = hasFilter
      ? rows.filter(([json]) => {
          const displayName = simplifyConditionName(extractSnomedDisplayName(json));
          const group = classifyDisease(displayName);
          return allowedCategories.includes(group.label);
        })
      : rows;

    return filtered.slice(0, 8).map(([json, count]) => ({
      name: simplifyConditionName(extractSnomedDisplayName(json)),
      count: count as number,
      icon: Object.entries(PROCEDURE_ICONS).find(([kw]) => json.toLowerCase().includes(kw))?.[1] ?? Syringe,
    }));
  }, [data, activeFilters]);

  const maxCount = useMemo(
    () => Math.max(...topProcedures.map((p) => p.count), 1),
    [topProcedures],
  );

  return (
    <ChartCard
      title="Procedure Utilization"
      subtitle="Top procedures by volume"
      className="xl:col-span-2"
      info="Renal dialysis and medication reconciliation are the most frequent procedures, reflecting the high-acuity nature of this cohort."
    >
      {isLoading ? (
        <div className="flex min-h-[260px] items-center justify-center text-300 text-muted-foreground">Loading...</div>
      ) : topProcedures.length > 0 ? (
        <div className="flex flex-col gap-m">
          {topProcedures.map((proc, i) => {
            const Icon = proc.icon;
            const pct = Math.round((proc.count / maxCount) * 100);
            return (
              <div key={proc.name}>
                <div className="flex items-center gap-s mb-xs">
                  <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-accent">
                    <Icon className="icon-size-200 text-mc-purple" />
                  </div>
                  <span className="flex-1 truncate text-200 text-card-foreground">{proc.name}</span>
                  <span className="text-200 font-semibold text-card-foreground">
                    {proc.count.toLocaleString()}
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-mc-purple to-mc-peach transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="flex min-h-[260px] items-center justify-center text-300 text-muted-foreground">No data</div>
      )}
    </ChartCard>
  );
}
