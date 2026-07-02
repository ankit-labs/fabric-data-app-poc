import { useMemo } from "react";
import { useSemanticModelQuery } from "./use-semantic-model-query";
import { pharmaBrandQuery, pharmaQuarterlyQuery, connection } from "@/queries/pharma";
import { toDataTable } from "@/lib/to-data-table";
import { mapDetailTable } from "@/lib/query-result-utils";
import { pharmaBrands as mockBrands, type PharmaBrand, type QuarterlyMetrics } from "@/data/pharma-mock-data";

interface PharmaDataResult {
  brands: PharmaBrand[];
  isLoading: boolean;
  error: Error | undefined;
  isLiveModel: boolean;
}

/**
 * Hook that tries to load pharma data from the real semantic model,
 * falling back to mock data when the model connection is unavailable.
 */
export function usePharmaData(): PharmaDataResult {
  const brandsQuery = useSemanticModelQuery({
    connection,
    query: pharmaBrandQuery,
    bypassCache: false,
  });

  const quarterlyQuery = useSemanticModelQuery({
    connection,
    query: pharmaQuarterlyQuery,
    bypassCache: false,
  });

  const isLoading = brandsQuery.isLoading || quarterlyQuery.isLoading;
  const anyError = brandsQuery.error || quarterlyQuery.error;

  // Check if the model is configured (has data or specific error for missing model)
  const isLiveModel = useMemo(() => {
    if (brandsQuery.data?.status === "success") return true;
    if (brandsQuery.data?.status === "error") {
      // If error mentions "not found" or "unauthorized", it means model exists but has issues
      return brandsQuery.data.error?.message?.includes("not found") === false;
    }
    return false;
  }, [brandsQuery.data]);

  const brands: PharmaBrand[] = useMemo(() => {
    if (brandsQuery.data?.status === "success" && brandsQuery.data.table) {
      const dt = toDataTable(brandsQuery.data.table, {});
      return dt.rows.map((row) => {
        const id = String(row.values[dt.columns.findIndex((c) => c.name === "Id")] ?? "");
        const name = String(row.values[dt.columns.findIndex((c) => c.name === "Name")] ?? "");
        const therapyArea = String(row.values[dt.columns.findIndex((c) => c.name === "TherapyArea")] ?? "");
        const isOwnBrand = Boolean(row.values[dt.columns.findIndex((c) => c.name === "IsOwnBrand")] ?? false);

        return {
          id,
          name,
          therapyArea,
          isOwnBrand,
          current: {
            livesCoveredPct: Number(row.values[dt.columns.findIndex((c) => c.name === "LivesCoveredPct")] ?? 0),
            formularyTier: Number(row.values[dt.columns.findIndex((c) => c.name === "FormularyTier")] ?? 3) as 1 | 2 | 3,
            rebatePct: Number(row.values[dt.columns.findIndex((c) => c.name === "RebatePct")] ?? 0),
            grossPrice: Number(row.values[dt.columns.findIndex((c) => c.name === "GrossPrice")] ?? 0),
            netPrice: Number(row.values[dt.columns.findIndex((c) => c.name === "NetPrice")] ?? 0),
            patientSharePct: Number(row.values[dt.columns.findIndex((c) => c.name === "PatientSharePct")] ?? 0),
            annualRevenueM: Number(row.values[dt.columns.findIndex((c) => c.name === "AnnualRevenueM")] ?? 0),
          },
          history: [],
        };
      });
    }
    return mockBrands;
  }, [brandsQuery.data]);

  // Merge quarterly data into brands
  const brandsWithHistory: PharmaBrand[] = useMemo(() => {
    if (quarterlyQuery.data?.status === "success" && quarterlyQuery.data.table) {
      const dt = toDataTable(quarterlyQuery.data.table, {});
      const quarterlyRows = dt.rows.map((row) => ({
        brandId: String(row.values[dt.columns.findIndex((c) => c.name === "BrandId")] ?? ""),
        quarter: String(row.values[dt.columns.findIndex((c) => c.name === "Quarter")] ?? ""),
        livesCoveredPct: Number(row.values[dt.columns.findIndex((c) => c.name === "LivesCoveredPct")] ?? 0),
        patientSharePct: Number(row.values[dt.columns.findIndex((c) => c.name === "PatientSharePct")] ?? 0),
        netPrice: Number(row.values[dt.columns.findIndex((c) => c.name === "NetPrice")] ?? 0),
        revenueM: Number(row.values[dt.columns.findIndex((c) => c.name === "RevenueM")] ?? 0),
      }));

      return brands.map((brand) => ({
        ...brand,
        history: quarterlyRows
          .filter((r) => r.brandId === brand.id)
          .map((r): QuarterlyMetrics => ({
            quarter: r.quarter,
            livesCoveredPct: r.livesCoveredPct,
            patientSharePct: r.patientSharePct,
            netPrice: r.netPrice,
            revenueM: r.revenueM,
          })),
      }));
    }
    return brands;
  }, [brands, quarterlyQuery.data]);

  return {
    brands: brandsWithHistory,
    isLoading,
    error: anyError,
    isLiveModel,
  };
}
