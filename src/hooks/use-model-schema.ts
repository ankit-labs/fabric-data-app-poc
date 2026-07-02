import { useMemo } from "react";
import { useSemanticModelQuery } from "@/hooks/use-semantic-model-query";
import {
    buildDashboardSelections,
    parseColumns,
    parseMeasures,
    type DashboardSelections,
    type ModelColumn,
    type ModelMeasure,
} from "@/lib/schema-utils";
import {
    columnsDiscoveryQuery,
    connection,
    measuresDiscoveryQuery,
} from "@/queries/discovery";

export interface ModelSchemaState {
    connection: string;
    measures: ModelMeasure[];
    columns: ModelColumn[];
    selections: DashboardSelections;
    isLoading: boolean;
    error: Error | undefined;
}

export function useModelSchema(): ModelSchemaState {
    const measuresResult = useSemanticModelQuery({
        connection,
        query: measuresDiscoveryQuery,
    });

    const columnsResult = useSemanticModelQuery({
        connection,
        query: columnsDiscoveryQuery,
    });

    const measures = useMemo(() => {
        if (measuresResult.data?.status !== "success") return [];
        return parseMeasures(measuresResult.data.table);
    }, [measuresResult.data]);

    const columns = useMemo(() => {
        if (columnsResult.data?.status !== "success") return [];
        return parseColumns(columnsResult.data.table);
    }, [columnsResult.data]);

    const selections = useMemo(
        () => buildDashboardSelections(measures, columns),
        [measures, columns],
    );

    const error = measuresResult.error ?? columnsResult.error;
    const isLoading =
        (measuresResult.isLoading || columnsResult.isLoading) && !error;

    return {
        connection,
        measures,
        columns,
        selections,
        isLoading,
        error,
    };
}
