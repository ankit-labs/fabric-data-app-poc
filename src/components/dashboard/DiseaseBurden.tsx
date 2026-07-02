import { useMemo } from "react";
import { VegaVisual, useCssTheme } from "@microsoft/fabric-visuals";
import type { VisualizationSpec } from "@microsoft/fabric-visuals";
import { useSemanticModelQuery } from "@/hooks/use-semantic-model-query";
import { useFilters } from "@/hooks/use-filters";
import { ChartCard } from "./ChartCard";
import { extractSnomedDisplayName, simplifyConditionName, classifyDisease, DISEASE_GROUPS } from "@/lib/omop-utils";

interface DiseaseBurdenProps {
  connection: string;
}

export function DiseaseBurden({ connection }: DiseaseBurdenProps) {
  const theme = useCssTheme();

  const query = useMemo(
    () => `EVALUATE SUMMARIZECOLUMNS(OMOP_ConditionOccurrence[condition_source_value], "Count", COUNTROWS(OMOP_ConditionOccurrence)) ORDER BY [Count] DESC`,
    [],
  );
  const { data, isLoading } = useSemanticModelQuery({ connection, query });

  const { activeFilters } = useFilters();

  const groupedData = useMemo(() => {
    if (data?.status !== "success") return null;
    const rows = data.table.rows as [string, number][];

    const categoryFilter = activeFilters.find((f) => f.id === "conditionCategory");
    const allowedCategories = categoryFilter?.values ?? [];
    const hasCategoryFilter = allowedCategories.length > 0;

    const groups = new Map<string, number>();
    rows.forEach(([json, count]) => {
      const displayName = simplifyConditionName(extractSnomedDisplayName(json));
      const group = classifyDisease(displayName);
      if (hasCategoryFilter && !allowedCategories.includes(group.label)) return;
      groups.set(group.label, (groups.get(group.label) ?? 0) + (count as number));
    });

    return Array.from(groups.entries())
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count);
  }, [data, activeFilters]);

  const spec = useMemo((): VisualizationSpec | null => {
    if (!groupedData) return null;

    return {
      mark: { type: "bar", cornerRadiusEnd: 4 },
      encoding: {
        y: {
          field: "Group",
          type: "nominal",
          sort: "-x",
          title: null,
          axis: {
            labelFontSize: 11,
            labelColor: "var(--color-muted-foreground)",
            tickColor: "transparent",
            domainColor: "transparent",
            labelPadding: 6,
            labelLimit: 160,
          },
        },
        x: {
          field: "Count",
          type: "quantitative",
          title: null,
          axis: {
            labelFontSize: 11,
            labelColor: "var(--color-muted-foreground)",
            gridColor: "var(--color-border)",
            tickColor: "transparent",
            domainColor: "transparent",
          },
        },
        color: {
          field: "Group",
          type: "nominal",
          legend: null,
          scale: {
            domain: DISEASE_GROUPS.map((g) => g.label),
            range: DISEASE_GROUPS.map((g) => g.color),
          },
        },
        tooltip: [
          { field: "Group", type: "nominal", title: "Therapeutic Area" },
          { field: "Count", type: "quantitative", title: "Conditions" },
        ],
      },
      config: { view: { stroke: null } },
      width: "container" as unknown as number,
      autosize: { type: "fit" as const, contains: "padding" as const },
    } satisfies VisualizationSpec;
  }, [groupedData]);

  const totalConditions = useMemo(
    () => groupedData?.reduce((s, g) => s + g.count, 0) ?? 0,
    [groupedData],
  );

  return (
    <ChartCard
      title="Disease Burden"
      subtitle="Condition prevalence by therapeutic area"
      className="xl:col-span-3"
      info="Conditions classified into therapeutic areas by SNOMED CT code mapping. Respiratory conditions (viral sinusitis, pharyngitis) and cardiovascular disease dominate."
    >
      {isLoading ? (
        <div className="flex min-h-[260px] items-center justify-center text-300 text-muted-foreground">Loading...</div>
      ) : groupedData ? (
        <div className="flex h-full flex-col gap-m">
          {groupedData.slice(0, 6).map((g) => {
            const group = DISEASE_GROUPS.find((dg) => dg.label === g.label) ?? DISEASE_GROUPS[DISEASE_GROUPS.length - 1];
            const pct = Math.round((g.count / totalConditions) * 100);
            return (
              <div key={g.label}>
                <div className="flex items-center justify-between mb-xxs">
                  <div className="flex items-center gap-s">
                    <div className="size-3 rounded-full" style={{ backgroundColor: group.color }} />
                    <span className="text-200 font-medium text-card-foreground">{g.label}</span>
                  </div>
                  <span className="text-200 text-muted-foreground">
                    {g.count.toLocaleString()} ({pct}%)
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{ width: `${pct}%`, backgroundColor: group.color }}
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
