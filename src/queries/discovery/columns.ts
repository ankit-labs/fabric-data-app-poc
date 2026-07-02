import type { ColumnMetadataMap } from "@/lib/to-data-table";
import query from "./columns.dax?raw";

export const connection = "omopModel";
export const columnsDiscoveryQuery = query;

export const columnsDiscoveryColumnMetadata: ColumnMetadataMap = {
    "[Table]": { name: "Table", displayName: "Table" },
    "[Column]": { name: "Column", displayName: "Column" },
    "[DataType]": { name: "DataType", displayName: "DataType" },
    "[DataCategory]": { name: "DataCategory", displayName: "DataCategory" },
    "[Format]": { name: "Format", displayName: "Format" },
};
