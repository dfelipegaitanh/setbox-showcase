import { apiFetch } from "./api-client";

export interface HealthResponse {
  ok: boolean;
  service: string;
  db: string;
  bgWorker: boolean;
  timestamp: string;
}

export function fetchHealth(): Promise<HealthResponse> {
  return apiFetch<HealthResponse>("/api/health");
}
