export function DashboardSkeleton() {
  return (
    <div className="space-y-xxxxl">
      <div className="flex items-center gap-m">
        <div className="size-10 animate-pulse rounded-xl bg-muted" />
        <div className="space-y-s">
          <div className="h-5 w-48 animate-pulse rounded-lg bg-muted" />
          <div className="h-3 w-32 animate-pulse rounded-full bg-muted" />
        </div>
        <div className="ml-auto flex gap-m">
          <div className="h-9 w-28 animate-pulse rounded-xl bg-muted" />
          <div className="h-9 w-20 animate-pulse rounded-xl bg-muted" />
        </div>
      </div>

      <div className="grid gap-l sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="h-28 animate-pulse rounded-2xl border border-card-stroke bg-card shadow-[var(--elevation-card)]"
            style={{ animationDelay: `${i * 80}ms` }}
          />
        ))}
      </div>

      <div className="grid gap-l xl:grid-cols-5">
        <div className="h-[380px] animate-pulse rounded-2xl border border-card-stroke bg-card shadow-[var(--elevation-card)] xl:col-span-3" />
        <div className="h-[380px] animate-pulse rounded-2xl border border-card-stroke bg-card shadow-[var(--elevation-card)] xl:col-span-2" />
      </div>

      <div className="h-[420px] animate-pulse rounded-2xl border border-card-stroke bg-card shadow-[var(--elevation-card)]" />
    </div>
  );
}
