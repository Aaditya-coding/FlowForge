import { mockDelay } from "./client";
import { templateStore } from "./mock-data";
import type { Template } from "./types";

export async function getTemplates(): Promise<Template[]> {
  return mockDelay(structuredClone(templateStore));
}
