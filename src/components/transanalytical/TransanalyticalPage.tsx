import { useMemo, useState } from "react";
import { ArrowLeft, StickyNote, Flag, Sliders, CheckCircle, AlertTriangle, X, Pen, Plus, RotateCcw } from "lucide-react";
import { useSemanticModelQuery } from "@/hooks/use-semantic-model-query";
import { useAnnotations, useDataQualityFlags, useWhatIfAdjustments } from "@/hooks/use-writeback";
import type { ConditionAnnotation, DataQualityFlag } from "@/lib/writeback-store";
import { cn } from "@/lib/utils";
import { extractSnomedDisplayName, simplifyConditionName, classifyDisease, DISEASE_GROUPS } from "@/lib/omop-utils";

const TABS = [
  { id: "annotate", label: "Condition Annotations", icon: StickyNote },
  { id: "quality", label: "Data Quality Flags", icon: Flag },
  { id: "whatif", label: "What-If Adjustments", icon: Sliders },
] as const;

type TabId = (typeof TABS)[number]["id"];

interface TransanalyticalPageProps {
  connection: string;
  onBack: () => void;
}

/** ─── Condition Annotation Tab ─── */
function AnnotateTab({ connection }: { connection: string }) {
  const query = useMemo(
    () => `EVALUATE TOPN(100, SUMMARIZECOLUMNS(OMOP_ConditionOccurrence[condition_source_value], "Count", COUNTROWS(OMOP_ConditionOccurrence)), [Count], DESC) ORDER BY [Count] DESC`,
    [],
  );
  const { data } = useSemanticModelQuery({ connection, query });
  const { annotations, addAnnotation, removeAnnotation } = useAnnotations();
  const [search, setSearch] = useState("");

  const conditions = useMemo(() => {
    if (data?.status !== "success") return [];
    return (data.table.rows as [string, number][]).map(([json, count]) => ({
      raw: json,
      displayName: simplifyConditionName(extractSnomedDisplayName(json)),
      count: count as number,
    }));
  }, [data]);

  const filtered = useMemo(
    () =>
      search
        ? conditions.filter((c) => c.displayName.toLowerCase().includes(search.toLowerCase()))
        : conditions,
    [conditions, search],
  );

  const [selectedCondition, setSelectedCondition] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [category, setCategory] = useState<ConditionAnnotation["category"]>("clinical_insight");

  const handleAddAnnotation = () => {
    if (!selectedCondition || !note.trim()) return;
    const condition = conditions.find((c) => c.raw === selectedCondition);
    if (!condition) return;
    addAnnotation({
      conditionSourceValue: selectedCondition,
      conditionDisplayName: condition.displayName,
      note: note.trim(),
      category,
    });
    setNote("");
    setSelectedCondition(null);
  };

  const existingAnnots = annotations.filter((a) => a.conditionSourceValue === selectedCondition);

  return (
    <div className="grid gap-l xl:grid-cols-3">
      <div className="xl:col-span-2 space-y-m">
        <input
          type="text"
          placeholder="Search conditions..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full rounded-xl border border-card-stroke bg-card px-m py-s text-200 text-card-foreground placeholder-muted-foreground outline-none transition-colors focus:border-primary"
        />
        <div className="max-h-[500px] space-y-xs overflow-y-auto">
          {filtered.map((c) => {
            const isAnnotated = annotations.some((a) => a.conditionSourceValue === c.raw);
            return (
              <button
                key={c.raw}
                type="button"
                onClick={() => setSelectedCondition(c.raw)}
                className={cn(
                  "flex w-full items-center justify-between rounded-xl border px-m py-s text-left transition-colors",
                  selectedCondition === c.raw
                    ? "border-primary bg-primary/5 text-card-foreground"
                    : "border-card-stroke text-card-foreground hover:bg-accent",
                )}
              >
                <div className="flex items-center gap-s min-w-0 flex-1">
                  {isAnnotated && <Pen className="icon-size-200 shrink-0 text-mc-peach" />}
                  <span className="truncate text-200">{c.displayName}</span>
                </div>
                <span className="shrink-0 text-100 text-muted-foreground">{c.count.toLocaleString()}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-l">
        {selectedCondition ? (
          <>
            <div className="rounded-2xl border border-card-stroke bg-card p-xl">
              <p className="mb-s text-200 font-semibold text-card-foreground">Add Annotation</p>
              <p className="mb-m text-200 text-muted-foreground">
                {conditions.find((c) => c.raw === selectedCondition)?.displayName}
              </p>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="mb-m w-full rounded-xl border border-card-stroke bg-card px-m py-s text-200 text-card-foreground outline-none"
              >
                <option value="clinical_insight">Clinical Insight</option>
                <option value="data_quality">Data Quality</option>
                <option value="classification_review">Classification Review</option>
                <option value="needs_attention">Needs Attention</option>
                <option value="resolved">Resolved</option>
              </select>
              <textarea
                placeholder="Enter your note or annotation..."
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={4}
                className="mb-m w-full rounded-xl border border-card-stroke bg-card px-m py-s text-200 text-card-foreground placeholder-muted-foreground outline-none transition-colors focus:border-primary"
              />
              <button
                type="button"
                onClick={handleAddAnnotation}
                disabled={!note.trim()}
                className="flex w-full items-center justify-center gap-s rounded-xl bg-primary px-m py-s text-200 font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                <Plus className="icon-size-200" />
                Save Annotation
              </button>
            </div>

            {existingAnnots.length > 0 && (
              <div className="space-y-s">
                <p className="text-200 font-medium text-card-foreground">Existing Annotations</p>
                {existingAnnots.map((a) => (
                  <div key={a.id} className="rounded-xl border border-card-stroke bg-card p-m">
                    <div className="flex items-center justify-between mb-xs">
                      <span className={cn(
                        "rounded-full px-s py-xxs text-100 font-medium",
                        a.category === "clinical_insight" && "bg-blue-100 text-blue-700",
                        a.category === "data_quality" && "bg-amber-100 text-amber-700",
                        a.category === "needs_attention" && "bg-red-100 text-red-700",
                        a.category === "resolved" && "bg-green-100 text-green-700",
                      )}>
                        {a.category.replace(/_/g, " ")}
                      </span>
                      <button type="button" onClick={() => removeAnnotation(a.id)} className="text-muted-foreground hover:text-foreground">
                        <X className="icon-size-200" />
                      </button>
                    </div>
                    <p className="text-200 text-card-foreground">{a.note}</p>
                    <p className="mt-xs text-100 text-muted-foreground">{new Date(a.createdAt).toLocaleDateString()}</p>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : (
          <div className="flex min-h-[200px] items-center justify-center rounded-2xl border border-dashed border-card-stroke bg-card p-xl text-center">
            <div>
              <StickyNote className="icon-size-300 mx-auto mb-s text-muted-foreground" />
              <p className="text-200 text-muted-foreground">Select a condition from the list to add an annotation</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/** ─── Data Quality Tab ─── */
function QualityTab({ connection }: { connection: string }) {
  const { flags, openCount, addFlag, updateStatus } = useDataQualityFlags();
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ table: "OMOP_ConditionOccurrence", column: "condition_source_value", recordValue: "", issueType: "invalid_value" as DataQualityFlag["issueType"], description: "" });

  const handleSubmit = () => {
    if (!form.description.trim()) return;
    addFlag({ ...form, recordValue: form.recordValue || "N/A", status: "open" });
    setForm({ table: "OMOP_ConditionOccurrence", column: "condition_source_value", recordValue: "", issueType: "invalid_value", description: "" });
    setShowForm(false);
  };

  return (
    <div className="space-y-l">
      <div className="flex items-center justify-between">
        <p className="text-200 text-muted-foreground">
          {openCount} open flag{openCount !== 1 ? "s" : ""} &middot; {flags.length} total
        </p>
        <button
          type="button"
          onClick={() => setShowForm(!showForm)}
          className="flex items-center gap-s rounded-xl bg-primary px-m py-s text-200 font-medium text-primary-foreground"
        >
          <Plus className="icon-size-200" />
          Report Issue
        </button>
      </div>

      {showForm && (
        <div className="rounded-2xl border border-card-stroke bg-card p-xl space-y-m">
          <select
            value={form.table}
            onChange={(e) => setForm({ ...form, table: e.target.value })}
            className="w-full rounded-xl border border-card-stroke bg-card px-m py-s text-200"
          >
            <option value="OMOP_ConditionOccurrence">Condition Occurrence</option>
            <option value="OMOP_ProcedureOccurrence">Procedure Occurrence</option>
            <option value="OMOP_Person">Person</option>
          </select>
          <select
            value={form.issueType}
            onChange={(e) => setForm({ ...form, issueType: e.target.value as DataQualityFlag["issueType"] })}
            className="w-full rounded-xl border border-card-stroke bg-card px-m py-s text-200"
          >
            <option value="invalid_value">Invalid Value</option>
            <option value="missing_value">Missing Value</option>
            <option value="outlier">Outlier</option>
            <option value="duplicate">Duplicate</option>
            <option value="other">Other</option>
          </select>
          <input
            type="text"
            placeholder="Record value (optional)"
            value={form.recordValue}
            onChange={(e) => setForm({ ...form, recordValue: e.target.value })}
            className="w-full rounded-xl border border-card-stroke bg-card px-m py-s text-200"
          />
          <textarea
            placeholder="Describe the issue..."
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            rows={3}
            className="w-full rounded-xl border border-card-stroke bg-card px-m py-s text-200"
          />
          <button
            type="button"
            onClick={handleSubmit}
            disabled={!form.description.trim()}
            className="w-full rounded-xl bg-primary px-m py-s text-200 font-medium text-primary-foreground disabled:opacity-50"
          >
            Submit Flag
          </button>
        </div>
      )}

      <div className="space-y-s">
        {flags.length === 0 ? (
          <div className="flex min-h-[200px] items-center justify-center rounded-2xl border border-dashed border-card-stroke bg-card p-xl text-center">
            <div>
              <Flag className="icon-size-300 mx-auto mb-s text-muted-foreground" />
              <p className="text-200 text-muted-foreground">No data quality flags yet</p>
            </div>
          </div>
        ) : (
          flags.map((f) => (
            <div key={f.id} className="flex items-center justify-between rounded-xl border border-card-stroke bg-card p-m">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-s mb-xs">
                  <span className={cn(
                    "rounded-full px-s py-xxs text-100 font-medium",
                    f.status === "open" && "bg-red-100 text-red-700",
                    f.status === "acknowledged" && "bg-amber-100 text-amber-700",
                    f.status === "resolved" && "bg-green-100 text-green-700",
                  )}>
                    {f.status}
                  </span>
                  <span className="text-100 text-muted-foreground">{f.table} &middot; {f.issueType}</span>
                </div>
                <p className="text-200 text-card-foreground">{f.description}</p>
              </div>
              {f.status === "open" && (
                <button
                  type="button"
                  onClick={() => updateStatus(f.id, "acknowledged")}
                  className="flex items-center gap-s rounded-lg border border-card-stroke px-m py-xs text-200 hover:bg-accent"
                >
                  <CheckCircle className="icon-size-200" />
                  Acknowledge
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

/** ─── What-If Tab ─── */
function WhatIfTab() {
  const { adjustments, setAdjustment, removeAdjustment } = useWhatIfAdjustments();
  const [measure, setMeasure] = useState("Total Conditions");
  const [label, setLabel] = useState("");
  const [adjType, setAdjType] = useState<"multiply" | "add" | "override">("multiply");
  const [value, setValue] = useState("1.0");

  const MEASURE_OPTIONS = ["Total Conditions", "Total Procedures", "Total Patients", "Total Visits", "Unique Conditions"];

  const handleAdd = () => {
    const numVal = parseFloat(value);
    if (!label.trim() || isNaN(numVal)) return;
    setAdjustment({ id: `adj-${Date.now()}`, measureName: measure, label: label.trim(), adjustmentType: adjType, value: numVal, createdAt: new Date().toISOString() });
    setLabel("");
    setValue("1.0");
  };

  return (
    <div className="grid gap-l xl:grid-cols-3">
      <div className="space-y-m">
        <div className="rounded-2xl border border-card-stroke bg-card p-xl space-y-m">
          <p className="text-200 font-semibold text-card-foreground">New Adjustment</p>
          <select
            value={measure}
            onChange={(e) => setMeasure(e.target.value)}
            className="w-full rounded-xl border border-card-stroke bg-card px-m py-s text-200"
          >
            {MEASURE_OPTIONS.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
          <input
            type="text"
            placeholder="Scenario label (e.g. Conservative estimate)"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            className="w-full rounded-xl border border-card-stroke bg-card px-m py-s text-200"
          />
          <select
            value={adjType}
            onChange={(e) => setAdjType(e.target.value as "multiply" | "add" | "override")}
            className="w-full rounded-xl border border-card-stroke bg-card px-m py-s text-200"
          >
            <option value="multiply">Multiply by</option>
            <option value="add">Add</option>
            <option value="override">Override to</option>
          </select>
          <input
            type="number"
            step="0.1"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="w-full rounded-xl border border-card-stroke bg-card px-m py-s text-200"
          />
          <button
            type="button"
            onClick={handleAdd}
            disabled={!label.trim()}
            className="w-full rounded-xl bg-primary px-m py-s text-200 font-medium text-primary-foreground disabled:opacity-50"
          >
            <Plus className="icon-size-200 mr-s inline" />
            Add Scenario
          </button>
        </div>
      </div>

      <div className="xl:col-span-2 space-y-s">
        {adjustments.length === 0 ? (
          <div className="flex min-h-[200px] items-center justify-center rounded-2xl border border-dashed border-card-stroke bg-card p-xl text-center">
            <div>
              <Sliders className="icon-size-300 mx-auto mb-s text-muted-foreground" />
              <p className="text-200 text-muted-foreground">No what-if scenarios yet. Add one to see projected values.</p>
            </div>
          </div>
        ) : (
          adjustments.map((a) => (
            <div key={a.id} className="flex items-center justify-between rounded-xl border border-card-stroke bg-card p-m">
              <div>
                <div className="flex items-center gap-s mb-xs">
                  <span className="text-200 font-semibold text-card-foreground">{a.label}</span>
                  <span className="rounded-full bg-accent px-s py-xxs text-100 text-muted-foreground">{a.measureName}</span>
                </div>
                <p className="text-200 text-muted-foreground">
                  {a.adjustmentType === "multiply" && `${a.value}x of actual`}
                  {a.adjustmentType === "add" && `+${a.value} over actual`}
                  {a.adjustmentType === "override" && `= ${a.value} (override)`}
                </p>
              </div>
              <button type="button" onClick={() => removeAdjustment(a.label)} className="rounded-lg p-s text-muted-foreground hover:bg-accent hover:text-foreground">
                <X className="icon-size-200" />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

/** ─── TransanalyticalPage ─── */
export function TransanalyticalPage({ connection, onBack }: TransanalyticalPageProps) {
  const [activeTab, setActiveTab] = useState<TabId>("annotate");
  const { annotations } = useAnnotations();
  const { openCount } = useDataQualityFlags();
  const { count: adjCount } = useWhatIfAdjustments();

  return (
    <div className="min-h-full bg-background px-l py-xxxxl md:px-xxl">
      <div className="mx-auto max-w-7xl">
        <button
          type="button"
          onClick={onBack}
          className="mb-l flex items-center gap-s text-300 text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="icon-size-200" />
          Back to Dashboard
        </button>

        <header className="mb-xxxxl">
          <div className="flex items-center gap-m mb-m">
            <div className="flex size-10 items-center justify-center rounded-xl bg-gradient-to-br from-mc-purple to-mc-peach">
              <RotateCcw className="icon-size-200 text-white" />
            </div>
            <div>
              <h1 className="m-0 font-heading text-500 font-semibold tracking-tight text-foreground">
                Transanalytical Workflows
              </h1>
              <p className="m-0 text-200 text-muted-foreground">
                Annotate conditions, flag data quality issues, and run what-if scenarios
              </p>
            </div>
          </div>

          <div className="flex gap-s border-b border-border pb-m">
            {TABS.map((tab) => {
              const TabIcon = tab.icon;
              const count = tab.id === "annotate" ? annotations.length : tab.id === "quality" ? openCount : adjCount;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    "flex items-center gap-s rounded-t-xl px-m py-s text-200 font-medium transition-colors",
                    activeTab === tab.id
                      ? "border-b-2 border-primary text-primary"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <TabIcon className="icon-size-200" />
                  {tab.label}
                  {count > 0 && (
                    <span className="flex size-5 items-center justify-center rounded-full bg-primary text-100 font-bold text-primary-foreground">
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </header>

        {activeTab === "annotate" && (
          <section className="animate-fade-in-up">
            <AnnotateTab connection={connection} />
          </section>
        )}
        {activeTab === "quality" && (
          <section className="animate-fade-in-up">
            <QualityTab connection={connection} />
          </section>
        )}
        {activeTab === "whatif" && (
          <section className="animate-fade-in-up">
            <WhatIfTab />
          </section>
        )}

        <footer className="mt-xxxxl border-t border-border pt-xl text-200 text-muted-foreground">
          <p>Changes are stored in-memory during this session. Production use requires a writeback backend (Rayfin data service or Fabric Lakehouse API).</p>
        </footer>
      </div>
    </div>
  );
}
