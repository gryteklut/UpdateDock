import { describe, expect, it } from "vitest";
import { copy, t } from "./i18n";
import { scenarioState, MockWingetEngine } from "./mock/engine";
import { compactVersion, deriveOverallStatus, formatBytesPerSecond, publicAsset, statusPhrase, trayIconFor, userFacingStatus, visibleHistory, visibleQueue, visibleWaiting } from "./status";

describe("i18n", () => {
  it("uses English copy for the up-to-date hero", () => {
    expect(t("upToDate")).toBe("Up to date");
    expect(copy.updateWhenClosed).toBe("Update when closed");
    expect(copy.deferHour).toBe("Try later");
  });
});

describe("status", () => {
  it("maps tray icons to Tela emblems", () => {
    expect(trayIconFor("up_to_date")).toContain("emblem-default");
    expect(trayIconFor("updating")).toContain("emblem-synchronizing");
    expect(trayIconFor("waiting")).toContain("emblem-default");
    expect(trayIconFor("error")).toContain("emblem-default");
    expect(publicAsset("tela/emblem-default.svg")).toBe(`${import.meta.env.BASE_URL}tela/emblem-default.svg`);
    expect(trayIconFor("up_to_date").startsWith(import.meta.env.BASE_URL)).toBe(true);
  });

  it("derives updating from an active queue", () => {
    const state = scenarioState("updating");
    expect(deriveOverallStatus(state)).toBe("updating");
    expect(statusPhrase(state)).toBe("Updating apps");
    expect(state.waiting[0]?.packageId).toBe("Google.Chrome");
    expect(state.waiting[0]?.hidden).toBe(true);
    expect(visibleWaiting(state.waiting)).toHaveLength(0);
  });

  it("keeps the header updating while a completed row is still visible", () => {
    const state = scenarioState("updating");
    state.queue = [{ ...state.queue[0], status: "completed", phase: "completed", progress: 100, bytesPerSecond: null }];
    expect(deriveOverallStatus(state)).toBe("updating");
    expect(statusPhrase({ ...state, overallStatus: "updating" })).toBe("Updating apps");
  });

  it("formats download speed", () => {
    expect(formatBytesPerSecond(4_823_449)).toBe("4.8 MB");
  });

  it("hides failed updates from the user-facing flyout", () => {
    const state = scenarioState("error");
    expect(state.history.some((item) => item.result === "failed" && item.name.includes("VLC"))).toBe(true);
    expect(state.queue.some((item) => item.status === "failed")).toBe(true);
    expect(userFacingStatus(state)).toBe("up_to_date");
    expect(statusPhrase(state)).toBe("Up to date");
    expect(trayIconFor(userFacingStatus(state))).toContain("emblem-default");
    expect(visibleQueue(state.queue)).toHaveLength(0);
    expect(visibleHistory(state.history).every((item) => item.result === "updated")).toBe(true);
    expect(visibleHistory(state.history).map((item) => item.name)).toEqual([
      "7-Zip",
      "Notepad++",
      "Google Chrome",
    ]);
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
