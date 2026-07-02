import type { ColumnMetadataMap } from "@/lib/to-data-table";
import brandQuery from "./pharma-brand.dax?raw";
import quarterlyQuery from "./pharma-quarterly.dax?raw";

export const connection = "pharmaModel";

export const pharmaBrandQuery = brandQuery;
export const pharmaBrandColumnMetadata: ColumnMetadataMap = {
  "[Id]": { name: "Id", displayName: "Brand ID" },
  "[Name]": { name: "Name", displayName: "Brand" },
  "[TherapyArea]": { name: "TherapyArea", displayName: "Therapy Area" },
  "[IsOwnBrand]": { name: "IsOwnBrand", displayName: "Own Brand" },
  "[LivesCoveredPct]": { name: "LivesCoveredPct", displayName: "Lives Covered", format: "0%" },
  "[FormularyTier]": { name: "FormularyTier", displayName: "Formulary Tier" },
  "[RebatePct]": { name: "RebatePct", displayName: "Rebate", format: "0%" },
  "[GrossPrice]": { name: "GrossPrice", displayName: "Gross Price", format: "$#,0" },
  "[NetPrice]": { name: "NetPrice", displayName: "Net Price", format: "$#,0" },
  "[PatientSharePct]": { name: "PatientSharePct", displayName: "Patient Share", format: "0%" },
  "[AnnualRevenueM]": { name: "AnnualRevenueM", displayName: "Annual Revenue (M)", format: "$#,0M" },
};

export const pharmaQuarterlyQuery = quarterlyQuery;
export const pharmaQuarterlyColumnMetadata: ColumnMetadataMap = {
  "[BrandId]": { name: "BrandId", displayName: "Brand ID" },
  "[Quarter]": { name: "Quarter", displayName: "Quarter" },
  "[LivesCoveredPct]": { name: "LivesCoveredPct", displayName: "Lives Covered", format: "0%" },
  "[PatientSharePct]": { name: "PatientSharePct", displayName: "Patient Share", format: "0%" },
  "[NetPrice]": { name: "NetPrice", displayName: "Net Price", format: "$#,0" },
  "[RevenueM]": { name: "RevenueM", displayName: "Revenue (M)", format: "$#,0M" },
};
