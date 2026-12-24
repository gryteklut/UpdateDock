import type { HistoryItem, OverallStatus, QueueItem, UpdateState } from "./types";
import { t } from "./i18n";

export function publicAsset(path: string): string {
  const base = import.meta.env.BASE_URL || "/";
  return `${base}${path.replace(/^\//, "")}`;
}

export function visibleWaiting(waiting: UpdateState["waiting"]): UpdateState["waiting"] {
  return waiting.filter((item) => !item.hidden);
}

export function visibleHistory(history: HistoryItem[]): HistoryItem[] {
  return history.filter((item) => item.result === "updated");
}

export function visibleQueue(queue: QueueItem[]): QueueItem[] {
  return queue.filter((item) => item.status !== "failed");
}

export function userFacingStatus(state: Pick<UpdateState, "overallStatus" | "queue" | "waiting"> | null): OverallStatus {
  if (!state) return "checking";
  const derived = deriveOverallStatus(state);
  if (derived === "updating" || derived === "checking") return "updating";
  return "up_to_date";
}

export function deriveOverallStatus(state: Pick<UpdateState, "overallStatus" | "queue" | "waiting">): OverallStatus {
  if (state.overallStatus === "checking") return "checking";
  const active = state.queue.filter((q) => q.status === "downloading" || q.status === "installing" || q.status === "queued" || q.status === "completed");
  if (active.length > 0) return "updating";
  if (visibleWaiting(state.waiting).length > 0) return "waiting";
  if (state.queue.some((q) => q.status === "failed") || state.overallStatus === "error") return "error";
  return "up_to_date";
}

export function trayIconFor(status: OverallStatus): string {
  switch (status) {
    case "updating":
    case "checking":
      return publicAsset("tela/emblem-synchronizing.svg");
    default:
      return publicAsset("tela/emblem-default.svg");
  }
}

export function heroIconFor(status: OverallStatus): string {
  switch (status) {
    case "updating":
    case "checking":
      return publicAsset("tela/emblem-downloads.svg");
    default:
      return publicAsset("tela/emblem-default.svg");
  }
}

export function activeQueueCount(queue: QueueItem[]): number {
  return queue.filter((q) => q.status === "queued" || q.status === "downloading" || q.status === "installing" || q.status === "completed").length;
}

export function formatBytesPerSecond(bps: number | null): string | null {
  if (!bps || bps <= 0) return null;
  if (bps >= 1_000_000) return `${(bps / 1_000_000).toFixed(1)} MB`;
  if (bps >= 1_000) return `${(bps / 1_000).toFixed(0)} KB`;
  return `${bps} B`;
}

export function formatClock(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function statusPhrase(state: UpdateState | null): string {
  if (!state) return t("updatingN");
  const status = userFacingStatus(state);
  if (status === "updating" || status === "checking") return t("updatingN");
  return t("upToDate");
}

export function updatedTodayCount(state: UpdateState | null): number {
  if (!state) return 0;
  const today = new Date().toISOString().slice(0, 10);
  return state.history.filter((h) => h.result === "updated" && h.finishedAt.slice(0, 10) === today).length;
}

export function shortName(name: string): string {
  const stripped = name.replace(/^Google /, "").replace(/^Mozilla /, "").replace(/^Microsoft /, "");
  if (stripped === "Visual Studio Code") return "VS Code";
  if (stripped === "VLC media player") return "VLC";
  return stripped;
}

export function compactVersion(version: string): string {
  const parts = version.split(".");
  if (parts.length >= 4) return parts.slice(0, 2).join(".");
  return version;
}
