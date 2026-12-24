import { describe, expect, it } from "vitest";
import { copy, t } from "./i18n";
import { scenarioState, MockWingetEngine } from "./mock/engine";
import { compactVersion, deriveOverallStatus, formatBytesPerSecond, statusPhrase, trayIconFor, visibleWaiting } from "./status";

describe("i18n", () => {
  it("uses English copy for the up-to-date hero", () => {
    expect(t("upToDate")).toBe("All up to date");
    expect(copy.updateWhenClosed).toBe("Update on close");
    expect(copy.deferHour).toBe("Defer 1h");
  });
});

describe("status", () => {
  it("maps tray icons to Tela emblems", () => {
    expect(trayIconFor("up_to_date")).toContain("emblem-default");
    expect(trayIconFor("updating")).toContain("emblem-synchronizing");
    expect(trayIconFor("waiting")).toContain("emblem-warning");
    expect(trayIconFor("error")).toContain("emblem-important");
  });

  it("derives updating from an active queue", () => {
    const state = scenarioState("updating");
    expect(deriveOverallStatus(state)).toBe("updating");
    expect(statusPhrase(state)).toBe("Updating 2 apps");
    expect(state.waiting[0]?.packageId).toBe("Google.Chrome");
    expect(state.waiting[0]?.hidden).toBe(true);
    expect(visibleWaiting(state.waiting)).toHaveLength(0);
  });

  it("keeps the header updating while a completed row is still visible", () => {
    const state = scenarioState("updating");
    state.queue = [{ ...state.queue[0], status: "completed", phase: "completed", progress: 100, bytesPerSecond: null }];
    expect(deriveOverallStatus(state)).toBe("updating");
    expect(statusPhrase({ ...state, overallStatus: "updating" })).toBe("Updating 1 app");
  });

  it("formats download speed", () => {
    expect(formatBytesPerSecond(4_823_449)).toBe("4.8 MB");
  });

  it("shortens long target versions", () => {
    expect(compactVersion("132.0.6834.84")).toBe("132.0");
    expect(compactVersion("134.0")).toBe("134.0");
    expect(compactVersion("1.96.4")).toBe("1.96.4");
  });
});

describe("mock engine", () => {
  it("defers Chrome by one hour", () => {
    const engine = new MockWingetEngine("updating");
    engine.dispatch({ type: "defer", packageId: "Google.Chrome" });
    expect(engine.state.waiting[0]?.deferUntil).toBeTruthy();
    expect(engine.state.waiting[0]?.deferCount).toBe(1);
  });

  it("defaults the preview to the WAU GUI mod engine", () => {
    const state = scenarioState("uptodate");
    expect(state.engine).toBe("wau");
    expect(state.policySnapshot?.excluded).toEqual(["Microsoft.Teams", "Google.Chrome", "Docker.DockerDesktop"]);
  });
});
