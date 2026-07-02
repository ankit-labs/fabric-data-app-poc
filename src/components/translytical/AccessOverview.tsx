import { useMemo } from "react";
import { VegaVisual, useCssTheme } from "@microsoft/fabric-visuals";
import type { VisualizationSpec } from "@microsoft/fabric-visuals";
import { formatMetric, type PharmaBrand } from "@/data/pharma-mock-data";
import { cn } from "@/lib/utils";

interface AccessOverviewProps {
  scenarioBrands: PharmaBrand[];
}

function BrandKpiCard({ brand }: { brand: PharmaBrand }) {
  return (
    <div className={cn(
      "flex flex-col rounded-xl border p-l transition-shadow",
      brand.isOwnBrand
        ? "border-brand/30 bg-brand/5 shadow-[var(--elevation-card)]"
        : "border-card-stroke bg-card shadow-[var(--elevation-card)]",
    )}>
      <div className="flex items-center justify-between gap-s">
        <div>
          <p className="m-0 text-200 font-medium text-card-foreground">{brand.name}</p>
          <p className="m-0 text-100 text-muted-foreground">{brand.therapyArea}{brand.isOwnBrand ? " · Our brand" : " · Competitor"}</p>
        </div>
        <span className={cn(
          "rounded-md px-s py-xxs text-100 font-medium",
          brand.current.livesCoveredPct >= 70 ? "bg-success-subtle text-success" :
          brand.current.livesCoveredPct >= 50 ? "bg-warning-subtle text-warning" :
          "bg-destructive/10 text-destructive",
        )}>
          {brand.current.livesCoveredPct}% access
        </span>
      </div>

      <div className="mt-m grid grid-cols-3 gap-m">
        <div>
          <p className="m-0 text-100 text-muted-foreground">Net price</p>
          <p className="m-0 text-300 font-semibold text-card-foreground">{formatMetric("netPrice", brand.current.netPrice)}</p>
        </div>
        <div>
          <p className="m-0 text-100 text-muted-foreground">Rebate</p>
          <p className="m-0 text-300 font-semibold text-card-foreground">{brand.current.rebatePct}%</p>
        </div>
        <div>
          <p className="m-0 text-100 text-muted-foreground">Patient share</p>
          <p className="m-0 text-300 font-semibold text-card-foreground">{brand.current.patientSharePct}%</p>
        </div>
      </div>
    </div>
  );
}

function ComparisonChart({ brands, metric }: { brands: PharmaBrand[]; metric: "netPrice" | "patientSharePct" | "livesCoveredPct" }) {
  const theme = useCssTheme();

  const data = useMemo(() => ({
    values: brands.map((b) => ({
      Brand: b.name,
      Value: b.current[metric],
      Type: b.isOwnBrand ? "Our brand" : "Competitor",
    })),
  }), [brands, metric]);

  const spec: VisualizationSpec = {
    mark: { type: "bar", cornerRadiusEnd: 4 },
    encoding: {
      x: {
        field: "Brand",
        type: "nominal",
        title: null,
        sort: "-y",
        axis: { labelFontSize: 11, labelColor: "var(--color-muted-foreground)", tickColor: "transparent", domainColor: "transparent", labelPadding: 6 },
      },
      y: {
        field: "Value",
        type: "quantitative",
        title: null,
        axis: { labelFontSize: 11, labelColor: "var(--color-muted-foreground)", gridColor: "var(--color-border)", tickColor: "transparent", domainColor: "transparent" },
      },
      color: {
        field: "Type",
        type: "nominal",
        title: null,
        scale: { domain: ["Our brand", "Competitor"], range: ["var(--color-brand)", "var(--color-muted-foreground)"] },
        legend: { labelFontSize: 11, labelColor: "var(--color-muted-foreground)" },
      },
    },
    config: { view: { stroke: null } },
  };

  return (
    <div className="h-52 w-full">
      <VegaVisual spec={spec} data={data} theme={theme} style={{ height: "100%", width: "100%" }} />
    </div>
  );
}

export function AccessOverview({ scenarioBrands }: AccessOverviewProps) {
  const brands = scenarioBrands;

  return (
    <div className="space-y-xxl">
      <p className="m-0 text-200 font-medium uppercase tracking-[0.12em] text-brand-foreground">
        Market access landscape
      </p>

      <div className="grid gap-m sm:grid-cols-2 xl:grid-cols-3">
        {brands.map((brand) => (
          <BrandKpiCard key={brand.id} brand={brand} />
        ))}
      </div>

      <div className="grid gap-l xl:grid-cols-3">
        <div className="rounded-xl border border-card-stroke bg-card p-l shadow-[var(--elevation-card)]">
          <p className="m-0 mb-m text-200 font-medium text-card-foreground">Net price comparison</p>
          <ComparisonChart brands={brands} metric="netPrice" />
        </div>
        <div className="rounded-xl border border-card-stroke bg-card p-l shadow-[var(--elevation-card)]">
          <p className="m-0 mb-m text-200 font-medium text-card-foreground">Patient share</p>
          <ComparisonChart brands={brands} metric="patientSharePct" />
        </div>
        <div className="rounded-xl border border-card-stroke bg-card p-l shadow-[var(--elevation-card)]">
          <p className="m-0 mb-m text-200 font-medium text-card-foreground">Lives covered</p>
          <ComparisonChart brands={brands} metric="livesCoveredPct" />
        </div>
      </div>
    </div>
  );
}
