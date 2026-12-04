import { apiRequest } from "./client";
import type { RegistryEntry, RegistrySnapshot } from "./types";

export async function getTriggers(): Promise<RegistryEntry[]> {
  const data = await apiRequest<{ triggers: RegistryEntry[] }>("/triggers");
  return data.triggers;
}

export async function getActions(): Promise<RegistryEntry[]> {
  const data = await apiRequest<{ actions: RegistryEntry[] }>("/actions");
  return data.actions;
}

export async function getRegistry(): Promise<RegistrySnapshot> {
  return apiRequest<RegistrySnapshot>("/registry");
}
