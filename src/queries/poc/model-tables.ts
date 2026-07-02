import type { ColumnMetadataMap } from "@/lib/to-data-table";
import query from "./model-tables.dax?raw";

export const connection = "pocModel";

export const modelTablesQuery = query;

export const modelTablesColumnMetadata: ColumnMetadataMap = {
    "[Table]": { name: "Table", displayName: "Table" },
    "[Hidden]": { name: "Hidden", displayName: "Hidden" },
};
