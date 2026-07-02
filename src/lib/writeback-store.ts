export interface ConditionAnnotation {
  id: string;
  conditionSourceValue: string;
  conditionDisplayName: string;
  note: string;
  category: "data_quality" | "clinical_insight" | "classification_review" | "needs_attention" | "resolved";
  createdAt: string;
  updatedAt: string;
}

export interface DataQualityFlag {
  id: string;
  table: string;
  column: string;
  recordValue: string;
  issueType: "missing_value" | "invalid_value" | "outlier" | "duplicate" | "other";
  description: string;
  status: "open" | "acknowledged" | "resolved";
  createdAt: string;
}

export interface WhatIfAdjustment {
  id: string;
  measureName: string;
  label: string;
  adjustmentType: "multiply" | "add" | "override";
  value: number;
  createdAt: string;
}

export interface WritebackState {
  annotations: ConditionAnnotation[];
  flags: DataQualityFlag[];
  adjustments: WhatIfAdjustment[];
}

type Listener = () => void;

class WritebackStore {
  private state: WritebackState = {
    annotations: [],
    flags: [],
    adjustments: [],
  };
  private listeners = new Set<Listener>();

  getState(): WritebackState {
    return this.state;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    this.listeners.forEach((fn) => fn());
  }

  /** Annotations */
  addAnnotation(annotation: Omit<ConditionAnnotation, "id" | "createdAt" | "updatedAt">): ConditionAnnotation {
    const entry: ConditionAnnotation = {
      ...annotation,
      id: `ann-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.state = { ...this.state, annotations: [...this.state.annotations, entry] };
    this.notify();
    return entry;
  }

  updateAnnotation(id: string, updates: Partial<Pick<ConditionAnnotation, "note" | "category">>) {
    this.state = {
      ...this.state,
      annotations: this.state.annotations.map((a) =>
        a.id === id ? { ...a, ...updates, updatedAt: new Date().toISOString() } : a,
      ),
    };
    this.notify();
  }

  removeAnnotation(id: string) {
    this.state = { ...this.state, annotations: this.state.annotations.filter((a) => a.id !== id) };
    this.notify();
  }

  /** Data Quality Flags */
  addFlag(flag: Omit<DataQualityFlag, "id" | "createdAt">): DataQualityFlag {
    const entry: DataQualityFlag = {
      ...flag,
      id: `flag-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
    };
    this.state = { ...this.state, flags: [...this.state.flags, entry] };
    this.notify();
    return entry;
  }

  updateFlagStatus(id: string, status: DataQualityFlag["status"]) {
    this.state = {
      ...this.state,
      flags: this.state.flags.map((f) => (f.id === id ? { ...f, status } : f)),
    };
    this.notify();
  }

  /** What-If Adjustments */
  setAdjustment(adjustment: WhatIfAdjustment) {
    const existing = this.state.adjustments.findIndex((a) => a.label === adjustment.label);
    if (existing >= 0) {
      this.state = {
        ...this.state,
        adjustments: this.state.adjustments.map((a, i) => (i === existing ? adjustment : a)),
      };
    } else {
      this.state = { ...this.state, adjustments: [...this.state.adjustments, adjustment] };
    }
    this.notify();
  }

  removeAdjustment(label: string) {
    this.state = {
      ...this.state,
      adjustments: this.state.adjustments.filter((a) => a.label !== label),
    };
    this.notify();
  }

  /** Count helpers */
  get annotationCount(): number {
    return this.state.annotations.length;
  }
  get openFlagCount(): number {
    return this.state.flags.filter((f) => f.status === "open").length;
  }
  get adjustmentCount(): number {
    return this.state.adjustments.length;
  }
}

export const writebackStore = new WritebackStore();
