import { describe, expect, it } from "vitest";
import { dictionaries, t } from "./i18n";
import { scenarioState, MockWingetEngine } from "./mock/engine";
import { deriveOverallStatus, formatBytesPerSecond, trayIconFor } from "./status";

describe("i18n", () => {
  it("defaults Norwegian copy for the up-to-date hero", () => {
    expect(t("nb", "upToDate")).toBe("Alt er oppdatert");
    expect(t("en", "upToDate")).toBe("Everything is up to date");
  });

  it("keeps Norwegian and English dictionaries aligned", () => {
    expect(Object.keys(dictionaries.nb).sort()).toEqual(Object.keys(dictionaries.en).sort());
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
    expect(state.waiting[0]?.packageId).toBe("Google.Chrome");
  });

  it("formats download speed", () => {
    expect(formatBytesPerSecond(4_823_449)).toBe("4.8 MB");
  });
});

describe("mock engine", () => {
  it("defers Chrome by one hour", () => {
    const engine = new MockWingetEngine("updating");
    engine.dispatch({ type: "defer", packageId: "Google.Chrome" });
    expect(engine.state.waiting[0]?.deferUntil).toBeTruthy();
    expect(engine.state.waiting[0]?.deferCount).toBe(1);
  });
});
