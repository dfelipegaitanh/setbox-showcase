import { apiFetch } from "../../lib/api-client";

export interface AuthProvidersResponse {
  ok: true;
  providers: {
    emailAndPassword: boolean;
    google: boolean;
  };
}

export function fetchAuthProviders(): Promise<AuthProvidersResponse> {
  return apiFetch<AuthProvidersResponse>("/api/auth-config");
}
