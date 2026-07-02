import { AccessOverview } from "./AccessOverview";
import { ScenarioPlayground } from "./ScenarioPlayground";
import { usePharmaData } from "@/hooks/use-pharma-data";

export function MarketAccessHub() {
  const { brands, isLoading, isLiveModel } = usePharmaData();

  return (
    <div className="space-y-xxxxl">
      <div className="space-y-xs">
        <p className="m-0 text-200 font-medium uppercase tracking-[0.18em] text-brand-foreground">
          Own your intelligence
        </p>
        <h2 className="m-0 font-heading text-hero-800 font-semibold tracking-tight text-foreground">
          Market access translytical flow
        </h2>
        <p className="m-0 max-w-2xl text-300 leading-relaxed text-muted-foreground">
          A proof-of-concept translytical task flow for pharma market access.
          {isLiveModel ? " Data sourced from Live Park semantic model." : " Powered by mock data."}
        </p>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-xxxl">
          <div className="flex flex-col items-center gap-m">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-brand border-t-transparent" />
            <p className="text-200 text-muted-foreground">Loading brand data…</p>
          </div>
        </div>
      ) : (
        <>
          <AccessOverview scenarioBrands={brands} />

          <div className="border-t border-card-stroke" />

          <ScenarioPlayground brands={brands} />
        </>
      )}
    </div>
  );
}
