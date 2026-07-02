import { createContext, useContext, useCallback, useMemo, type ReactNode } from "react";
import type { ActiveFilter, FilterDefinition } from "@/lib/filter-utils";
import { DISEASE_FILTER_OPTIONS } from "@/lib/filter-utils";
import type { ModelColumn } from "@/lib/schema-utils";

export interface FilterState {
  activeFilters: ActiveFilter[];
  availableFilters: FilterDefinition[];
  toggleFilter: (id: string, value: string) => void;
  clearFilter: (id: string) => void;
  clearAll: () => void;
  hasActiveFilters: boolean;
}

const FilterContext = createContext<FilterState | null>(null);

export function useFilters(): FilterState {
  const ctx = useContext(FilterContext);
  if (!ctx) throw new Error("useFilters must be used within FilterProvider");
  return ctx;
}

interface FilterProviderProps {
  children: ReactNode;
  columns: ModelColumn[];
  filters: ActiveFilter[];
  onFiltersChange: (filters: ActiveFilter[]) => void;
}

export function FilterProvider({ children, columns, filters, onFiltersChange }: FilterProviderProps) {
  const availableFilters = useMemo((): FilterDefinition[] => {
    const result: FilterDefinition[] = [];

    const genderCol = columns.find(
      (c) => c.name.toLowerCase().includes("gender") && c.table === "OMOP_Person",
    );
    if (genderCol) {
      result.push({
        id: "gender",
        label: "Gender",
        table: genderCol.table,
        column: genderCol.name,
        options: [
          { value: "MALE", label: "Male" },
          { value: "FEMALE", label: "Female" },
        ],
      });
    }

    const conditionCol = columns.find(
      (c) => c.name === "condition_source_value" && c.table === "OMOP_ConditionOccurrence",
    );
    if (conditionCol) {
      result.push({
        id: "conditionCategory",
        label: "Condition Category",
        table: conditionCol.table,
        column: conditionCol.name,
        options: DISEASE_FILTER_OPTIONS,
      });
    }

    const procedureCol = columns.find(
      (c) => c.name === "procedure_source_value" && c.table === "OMOP_ProcedureOccurrence",
    );
    if (procedureCol) {
      result.push({
        id: "procedureType",
        label: "Procedure Type",
        table: procedureCol.table,
        column: procedureCol.name,
        options: DISEASE_FILTER_OPTIONS,
      });
    }

    return result;
  }, [columns]);

  const toggleFilter = useCallback(
    (id: string, value: string) => {
      onFiltersChange(
        filters.map((f) =>
          f.id === id
            ? {
                ...f,
                values: f.values.includes(value)
                  ? f.values.filter((v) => v !== value)
                  : [...f.values, value],
              }
            : f,
        ),
      );
    },
    [filters, onFiltersChange],
  );

  const clearFilter = useCallback(
    (id: string) => {
      onFiltersChange(
        filters.map((f) => (f.id === id ? { ...f, values: [] } : f)),
      );
    },
    [filters, onFiltersChange],
  );

  const clearAll = useCallback(() => {
    onFiltersChange(filters.map((f) => ({ ...f, values: [] })));
  }, [filters, onFiltersChange]);

  const hasActiveFilters = filters.some((f) => f.values.length > 0);

  const value = useMemo(
    () => ({ activeFilters: filters, availableFilters, toggleFilter, clearFilter, clearAll, hasActiveFilters }),
    [filters, availableFilters, toggleFilter, clearFilter, clearAll, hasActiveFilters],
  );

  return <FilterContext.Provider value={value}>{children}</FilterContext.Provider>;
}
