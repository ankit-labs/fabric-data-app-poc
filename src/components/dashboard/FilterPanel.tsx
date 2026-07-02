import { useFilters } from "@/hooks/use-filters";
import { X, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";

interface FilterPanelProps {
  onClose: () => void;
}

export function FilterPanel({ onClose }: FilterPanelProps) {
  const { activeFilters, availableFilters, toggleFilter, clearAll, hasActiveFilters } = useFilters();

  return (
    <>
      <div className="fixed inset-0 z-50 bg-black/20 backdrop-blur-sm" onClick={onClose} />
      <div className="fixed right-l top-1/2 z-50 w-full max-w-sm -translate-y-1/2">
        <div className="rounded-2xl border border-card-stroke bg-card p-xl shadow-[var(--elevation-chat)]">
          <div className="mb-m flex items-center justify-between">
            <h3 className="m-0 font-heading text-400 font-semibold text-card-foreground">Filters</h3>
            <div className="flex items-center gap-s">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearAll}
                  className="flex items-center gap-xs rounded-lg px-m py-xs text-200 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                >
                  <RotateCcw className="icon-size-200" />
                  Reset
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <X className="icon-size-200" />
              </button>
            </div>
          </div>

          {availableFilters.length === 0 && (
            <p className="text-200 text-muted-foreground">No filterable dimensions available for this model.</p>
          )}

          <div className="space-y-l">
            {availableFilters.map((def) => {
              const active = activeFilters.find((f) => f.id === def.id);
              const selected = active?.values ?? [];
              return (
                <div key={def.id}>
                  <p className="mb-s text-200 font-semibold text-card-foreground">{def.label}</p>
                  <div className="flex flex-wrap gap-xs">
                    {def.options.map((opt) => {
                      const isOn = selected.includes(opt.value);
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => toggleFilter(def.id, opt.value)}
                          className={cn(
                            "rounded-lg border px-m py-xs text-200 font-medium transition-colors",
                            isOn
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-card-stroke text-muted-foreground hover:border-muted-foreground/30 hover:text-card-foreground",
                          )}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {hasActiveFilters && (
            <p className="mt-l text-200 text-muted-foreground">
              Filters apply to all visible charts. Data refreshes automatically.
            </p>
          )}
        </div>
      </div>
    </>
  );
}
