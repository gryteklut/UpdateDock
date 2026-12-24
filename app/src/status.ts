import type { OverallStatus, QueueItem, UpdateState, WaitingItem } from "./types";

export function deriveOverallStatus(state: Pick<UpdateState, "overallStatus" | "queue" | "waiting">): OverallStatus {
  if (state.overallStatus === "checking") return "checking";
  const active = state.queue.filter((q) => q.status === "downloading" || q.status === "installing" || q.status === "queued");
  if (active.length > 0) return "updating";
  if (state.waiting.length > 0) return "waiting";
  if (state.queue.some((q) => q.status === "failed") || state.overallStatus === "error") return "error";
  return "up_to_date";
}

export function trayIconFor(status: OverallStatus): string {
  switch (status) {
    case "updating":
    case "checking":
      return "/tela/emblem-synchronizing.svg";
    case "waiting":
      return "/tela/emblem-warning.svg";
    case "error":
      return "/tela/emblem-important.svg";
    default:
      return "/tela/emblem-default.svg";
  }
}

export function heroIconFor(status: OverallStatus): string {
  switch (status) {
    case "updating":
      return "/tela/emblem-downloads.svg";
    case "checking":
      return "/tela/emblem-synchronizing.svg";
    case "waiting":
      return "/tela/emblem-warning.svg";
    case "error":
      return "/tela/dialog-error.svg";
    default:
      return "/tela/emblem-default.svg";
  }
}

export function activeQueueCount(queue: QueueItem[]): number {
  return queue.filter((q) => q.status === "queued" || q.status === "downloading" || q.status === "installing").length;
}

export function formatBytesPerSecond(bps: number | null): string | null {
  if (!bps || bps <= 0) return null;
  if (bps >= 1_000_000) return `${(bps / 1_000_000).toFixed(1)} MB`;
  if (bps >= 1_000) return `${(bps / 1_000).toFixed(0)} KB`;
  return `${bps} B`;
}

export function formatClock(iso: string | null, lang: "nb" | "en"): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleString(lang === "nb" ? "nb-NO" : "en-GB", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function waitingHeadline(
  waiting: WaitingItem[],
  translate: (k: "waitingOne" | "waitingN", v?: Record<string, string | number>) => string,
): string {
  if (waiting.length === 1) return translate("waitingOne");
  return translate("waitingN", { n: waiting.length });
}
