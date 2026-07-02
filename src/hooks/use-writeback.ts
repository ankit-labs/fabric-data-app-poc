import { useSyncExternalStore, useCallback } from "react";
import { writebackStore, type ConditionAnnotation, type DataQualityFlag, type WhatIfAdjustment } from "@/lib/writeback-store";

export function useAnnotations() {
  const state = useSyncExternalStore(
    (cb) => writebackStore.subscribe(cb),
    () => writebackStore.getState(),
  );

  const addAnnotation = useCallback(
    (data: Omit<ConditionAnnotation, "id" | "createdAt" | "updatedAt">) =>
      writebackStore.addAnnotation(data),
    [],
  );

  const updateAnnotation = useCallback(
    (id: string, updates: Partial<Pick<ConditionAnnotation, "note" | "category">>) =>
      writebackStore.updateAnnotation(id, updates),
    [],
  );

  const removeAnnotation = useCallback(
    (id: string) => writebackStore.removeAnnotation(id),
    [],
  );

  return {
    annotations: state.annotations,
    count: state.annotations.length,
    addAnnotation,
    updateAnnotation,
    removeAnnotation,
  };
}

export function useDataQualityFlags() {
  const state = useSyncExternalStore(
    (cb) => writebackStore.subscribe(cb),
    () => writebackStore.getState(),
  );

  const addFlag = useCallback(
    (data: Omit<DataQualityFlag, "id" | "createdAt">) =>
      writebackStore.addFlag(data),
    [],
  );

  const updateStatus = useCallback(
    (id: string, status: DataQualityFlag["status"]) =>
      writebackStore.updateFlagStatus(id, status),
    [],
  );

  return {
    flags: state.flags,
    openCount: state.flags.filter((f) => f.status === "open").length,
    addFlag,
    updateStatus,
  };
}

export function useWhatIfAdjustments() {
  const state = useSyncExternalStore(
    (cb) => writebackStore.subscribe(cb),
    () => writebackStore.getState(),
  );

  const setAdjustment = useCallback(
    (adj: WhatIfAdjustment) => writebackStore.setAdjustment(adj),
    [],
  );

  const removeAdjustment = useCallback(
    (label: string) => writebackStore.removeAdjustment(label),
    [],
  );

  return {
    adjustments: state.adjustments,
    count: state.adjustments.length,
    setAdjustment,
    removeAdjustment,
  };
}

export function useWritebackCounts() {
  const state = useSyncExternalStore(
    (cb) => writebackStore.subscribe(cb),
    () => writebackStore.getState(),
  );

  return {
    annotations: state.annotations.length,
    openFlags: state.flags.filter((f) => f.status === "open").length,
    adjustments: state.adjustments.length,
  };
}
