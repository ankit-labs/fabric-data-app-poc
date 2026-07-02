import { useMemo } from "react";
import { useSemanticModelQuery } from "@/hooks/use-semantic-model-query";
import { ChartCard } from "./ChartCard";
import { Users, HeartPulse } from "lucide-react";

interface PopulationInsightsProps {
  connection: string;
}

export function PopulationInsights({ connection }: PopulationInsightsProps) {
  const genderQuery = useMemo(
    () => `EVALUATE SUMMARIZECOLUMNS(OMOP_Person[gender_source_value], "Count", DISTINCTCOUNT(OMOP_Person[person_id])) ORDER BY OMOP_Person[gender_source_value]`,
    [],
  );
  const { data: genderData } = useSemanticModelQuery({ connection, query: genderQuery });

  const genderCounts = useMemo(() => {
    if (genderData?.status !== "success") return null;
    const rows = genderData.table.rows as [string, number][];
    const total = rows.reduce((s, r) => s + (r[1] ?? 0), 0);
    return { rows, total };
  }, [genderData]);

  const malePct = genderCounts
    ? Math.round((genderCounts.rows.find((r) => r[0]?.toLowerCase().includes("male"))?.[1] ?? 0) / genderCounts.total * 100)
    : null;
  const femalePct = genderCounts
    ? Math.round((genderCounts.rows.find((r) => r[0]?.toLowerCase().includes("female"))?.[1] ?? 0) / genderCounts.total * 100)
    : null;

  return (
    <ChartCard
      title="Population Overview"
      subtitle="Demographics and cohort characteristics"
      info="1,282 patients in the OMOP cohort. 60% male, 40% female."
    >
      <div className="flex flex-col gap-l">
        <div className="flex gap-xl">
          <div className="flex items-center gap-m rounded-xl bg-accent px-l py-m">
            <div className="flex size-12 items-center justify-center rounded-xl bg-gradient-to-br from-mc-purple/10 to-mc-peach/10">
              <Users className="icon-size-300 text-mc-purple" />
            </div>
            <div>
              <p className="m-0 text-200 text-muted-foreground">Total Cohort</p>
              <p className="m-0 font-heading text-hero-700 font-semibold text-card-foreground">
                {genderCounts?.total.toLocaleString() ?? "..."}
              </p>
            </div>
          </div>

          {malePct != null && femalePct != null && (
            <div className="flex flex-1 items-center gap-l">
              <div className="flex-1">
                <div className="flex items-center justify-between mb-xs">
                  <span className="text-200 font-medium text-muted-foreground">Male</span>
                  <span className="text-200 font-semibold text-card-foreground">{malePct}%</span>
                </div>
                <div className="h-3 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-mc-blue to-mc-blue/70 transition-all"
                    style={{ width: `${malePct}%` }}
                  />
                </div>
              </div>
              <div className="flex-1">
                <div className="flex items-center justify-between mb-xs">
                  <span className="text-200 font-medium text-muted-foreground">Female</span>
                  <span className="text-200 font-semibold text-card-foreground">{femalePct}%</span>
                </div>
                <div className="h-3 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-mc-peach to-mc-peach/70 transition-all"
                    style={{ width: `${femalePct}%` }}
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="grid grid-cols-3 gap-m">
          <div className="rounded-xl border border-card-stroke bg-background p-m">
            <HeartPulse className="icon-size-200 text-mc-pink mb-xs" />
            <p className="m-0 text-200 font-medium text-card-foreground">Avg. Conditions</p>
            <p className="m-0 text-100 text-muted-foreground">per patient</p>
          </div>
          <div className="rounded-xl border border-card-stroke bg-background p-m">
            <HeartPulse className="icon-size-200 text-mc-blue mb-xs" />
            <p className="m-0 text-200 font-medium text-card-foreground">Avg. Procedures</p>
            <p className="m-0 text-100 text-muted-foreground">per patient</p>
          </div>
          <div className="rounded-xl border border-card-stroke bg-background p-m">
            <HeartPulse className="icon-size-200 text-mc-mint mb-xs" />
            <p className="m-0 text-200 font-medium text-card-foreground">Avg. Visits</p>
            <p className="m-0 text-100 text-muted-foreground">per patient</p>
          </div>
        </div>
      </div>
    </ChartCard>
  );
}
