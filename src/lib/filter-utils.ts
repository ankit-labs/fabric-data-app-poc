import type { ModelColumn } from "@/lib/schema-utils";
import { DISEASE_GROUPS, simplifyConditionName, extractSnomedDisplayName, classifyDisease } from "@/lib/omop-utils";

export interface ActiveFilter {
  id: string;
  label: string;
  table: string;
  column: string;
  values: string[];
  dataType?: string;
}

export interface FilterDefinition {
  id: string;
  label: string;
  table: string;
  column: string;
  options: { value: string; label: string }[];
  dataType?: string;
}

export function genderFilter(genderColumn?: ModelColumn): FilterDefinition | null {
  if (!genderColumn) return null;
  return {
    id: "gender",
    label: "Gender",
    table: genderColumn.table,
    column: genderColumn.name,
    dataType: genderColumn.dataType,
    options: [
      { value: "MALE", label: "Male" },
      { value: "FEMALE", label: "Female" },
    ],
  };
}

export const DISEASE_FILTER_OPTIONS = DISEASE_GROUPS
  .filter((g) => g.label !== "Other")
  .map((g) => ({ value: g.label, label: g.label }));

export function buildFilterDax(filters: ActiveFilter[]): string {
  const active = filters.filter((f) => f.values.length > 0);
  if (active.length === 0) return "";
  return active
    .map((f) => {
      const vals = f.values.map((v) => `"${v.replace(/"/g, '""')}"`).join(", ");
      return `${f.table}[${f.column}] IN {${vals}}`;
    })
    .join(" && ");
}

export function buildFilterArgs(filters: ActiveFilter[]): string[] {
  return filters
    .filter((f) => f.values.length > 0)
    .map((f) => {
      const vals = f.values.map((v) => `"${v.replace(/"/g, '""')}"`).join(", ");
      return `${f.table}[${f.column}] IN {${vals}}`;
    });
}

export function filterRowsByDiseaseCategory(
  rows: [string, number][],
  selectedCategories: string[],
): [string, number][] {
  if (selectedCategories.length === 0) return rows;
  return rows.filter(([json]) => {
    const displayName = simplifyConditionName(extractSnomedDisplayName(json));
    const group = classifyDisease(displayName);
    return selectedCategories.includes(group.label);
  });
}

export function filterRowsByProcedureCategory(
  rows: [string, number][],
  selectedCategories: string[],
): [string, number][] {
  if (selectedCategories.length === 0) return rows;
  return rows.filter(([json]) => {
    const displayName = simplifyConditionName(extractSnomedDisplayName(json));
    const group = classifyDisease(displayName);
    return selectedCategories.includes(group.label);
  });
}
