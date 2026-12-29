import { useQuery } from "@tanstack/react-query";
import { fetchAuthProviders } from "./api";

export function useAuthProviders() {
  return useQuery({
    queryKey: ["auth-providers"],
    queryFn: fetchAuthProviders,
    staleTime: 5 * 60_000,
  });
}
