import { useMemo } from "react";
import { DataGrid } from "@microsoft/fabric-datagrid";
import { useCssTheme } from "@microsoft/fabric-visuals";
import { useSemanticModelQuery } from "@/hooks/use-semantic-model-query";
import { useDateRange } from "@/hooks/use-date-range";
import { useFilters } from "@/hooks/use-filters";
import { buildDetailQuery } from "@/lib/dax-builder";
import { mapDetailTable } from "@/lib/query-result-utils";
import type { ModelColumn, ModelMeasure } from "@/lib/schema-utils";
import { ChartCard } from "./ChartCard";

interface DetailGridProps {
  connection: string;
  dimension: ModelColumn;
  measures: ModelMeasure[];
}

export function DetailGrid({ connection, dimension, measures }: DetailGridProps) {
  const theme = useCssTheme();
  const { range } = useDateRange();
  const { activeFilters } = useFilters();

  const query = useMemo(
    () => buildDetailQuery(dimension, measures, 50, range, activeFilters),
    [dimension, measures, range, activeFilters],
  );

  const { data, isLoading, error } = useSemanticModelQuery({ connection, query });

  const gridData = data?.status === "success"
    ? mapDetailTable(data.table, dimension, measures)
    : undefined;

  return (
    <ChartCard
      title="Detail breakdown"
      subtitle={`${dimension.name} with all key measures`}
      className="min-h-[380px]"
      info="Complete data view. Scroll horizontally to see all measures."
    >
      {isLoading ? (
        <div className="flex h-64 items-center justify-center text-200 text-muted-foreground">
          Loading detail rows...
        </div>
      ) : error ? (
        <div className="text-sm text-destructive">{error.message}</div>
      ) : gridData ? (
        <div className="max-h-[420px] overflow-auto rounded-lg border border-card-stroke">
          <DataGrid data={gridData} theme={theme} />
        </div>
      ) : (
        <div className="flex h-64 items-center justify-center text-200 text-muted-foreground">
          No detail data available.
        </div>
      )}
    </ChartCard>
  );
}
