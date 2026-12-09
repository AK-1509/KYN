import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { useEffect } from "react";
import { toast } from "sonner";
import { api, ApiError, qs } from "@/lib/api";
import type { Creator, HitlistPayload, Me } from "@/lib/types";
import { useSession } from "@/stores/session";

export { keepPreviousData };

/** Query keys are namespaced by workspace mode so demo and live caches never mix. */
export function useKey(...parts: unknown[]): QueryKey {
  const mode = useSession((s) => s.mode);
  return [mode, ...parts];
}

export function useMe() {
  const key = useKey("me");
  return useQuery({ queryKey: key, queryFn: () => api.get<Me>("/me"), staleTime: 60_000, retry: false });
}

export function useCreators() {
  const key = useKey("creators");
  const me = useMe();
  return useQuery({ queryKey: key, queryFn: () => api.get<{ creators: Creator[] }>("/creators"), enabled: !!me.data?.user, staleTime: 30_000 });
}

/** The active creator profile (multi-creator accounts can switch in the top bar). */
export function useActiveCreator() {
  const { data, isLoading, error } = useCreators();
  const creatorId = useSession((s) => s.creatorId);
  const setCreatorId = useSession((s) => s.setCreatorId);
  const creators = data?.creators ?? [];
  const active = creators.find((c) => c.id === creatorId) ?? creators[0] ?? null;
  useEffect(() => {
    if (active && active.id !== creatorId) setCreatorId(active.id);
  }, [active, creatorId, setCreatorId]);
  return { creator: active, creators, isLoading, error };
}

export function useHitlist(creatorId: string | undefined, sort = "expected_sales") {
  const key = useKey("hitlist", creatorId, sort);
  return useQuery({
    queryKey: key,
    queryFn: () => api.get<HitlistPayload>(`/hitlist${qs({ creatorId, sort })}`),
    enabled: !!creatorId,
    placeholderData: keepPreviousData,
  });
}

/** Invalidate everything in the current workspace (after mutations with wide effects). */
export function useInvalidate() {
  const qc = useQueryClient();
  const mode = useSession((s) => s.mode);
  return (...prefix: unknown[]) => qc.invalidateQueries({ queryKey: [mode, ...prefix] });
}

export function useAddToHitlist(creatorId: string | undefined) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (v: { sponsorId: string; programId?: string | null; brandName?: string }) => api.post<{ id: string; existed?: boolean }>("/hitlist", { creatorId, sponsorId: v.sponsorId, programId: v.programId ?? null }),
    onSuccess: (r, v) => {
      toast.success(r.existed ? `${v.brandName ?? "Sponsor"} is already on your hitlist` : `Added ${v.brandName ?? "sponsor"} to your hitlist`);
      invalidate("hitlist");
      invalidate("sponsors");
      invalidate("overview");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
}

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  if (e instanceof Error) return e.message;
  return "Something went wrong";
}
