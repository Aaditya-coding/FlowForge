import { mockDelay } from "./client";
import { analyticsSample } from "./mock-data";
import type { Analytics } from "./types";

export async function getAnalytics(): Promise<Analytics> {
  return mockDelay(structuredClone(analyticsSample));
}
