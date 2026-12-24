import { isTauriRuntime } from "./mock/engine";
import type { AppConfig, UpdateState, UserAction } from "./types";
import { defaultConfig } from "./config";
import { logFor } from "./logs";

export async function loadNativeState(): Promise<UpdateState | null> {
  if (!isTauriRuntime()) return null;
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<UpdateState>("get_state");
}

export async function loadNativeConfig(): Promise<AppConfig> {
  if (!isTauriRuntime()) return defaultConfig;
  const { invoke } = await import("@tauri-apps/api/core");
  try {
    return await invoke<AppConfig>("get_config");
  } catch {
    return defaultConfig;
  }
}

export async function loadNativeLog(packageId: string): Promise<string> {
  if (!isTauriRuntime()) return logFor(packageId);
  const { invoke } = await import("@tauri-apps/api/core");
  try {
    return await invoke<string>("get_log", { packageId });
  } catch {
    return logFor(packageId);
  }
}

export async function sendNativeAction(action: UserAction): Promise<void> {
  if (!isTauriRuntime()) return;
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("write_user_action", { action });
}

export async function hideNativeFlyout(): Promise<void> {
  if (!isTauriRuntime()) return;
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("hide_flyout");
}

export async function resizeNativeFlyout(height: number): Promise<void> {
  if (!isTauriRuntime()) return;
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("resize_flyout", { height });
}

export async function listenNativeState(onState: (state: UpdateState) => void): Promise<() => void> {
  if (!isTauriRuntime()) return () => undefined;
  const { listen } = await import("@tauri-apps/api/event");
  const un = await listen<UpdateState>("state-updated", (event) => onState(event.payload));
  return un;
}

export async function listenNativeFlyout(onShow: () => void, onHide: () => void): Promise<() => void> {
  if (!isTauriRuntime()) return () => undefined;
  const { listen } = await import("@tauri-apps/api/event");
  const stopShow = await listen("flyout-shown", () => onShow());
  const stopHide = await listen("flyout-hide", () => onHide());
  return () => {
    stopShow();
    stopHide();
  };
}
