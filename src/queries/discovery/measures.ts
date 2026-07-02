import type { ColumnMetadataMap } from "@/lib/to-data-table";
import query from "./measures.dax?raw";

export const connection = "omopModel";
export const measuresDiscoveryQuery = query;

export const measuresDiscoveryColumnMetadata: ColumnMetadataMap = {
    "[Table]": { name: "Table", displayName: "Table" },
    "[Measure]": { name: "Measure", displayName: "Measure" },
    "[Format]": { name: "Format", displayName: "Format" },
    "[State]": { name: "State", displayName: "State" },
};
