import { useCallback, useEffect, useState, type DependencyList } from "react";

export function useApi<T>(loader: () => Promise<T>, deps: DependencyList = []) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const load = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!options?.silent) setLoading(true);
      setError("");
      try {
        setData(await loader());
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Something went wrong.");
      } finally {
        if (!options?.silent) setLoading(false);
      }
      // The caller controls refresh dependencies.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    },
    deps,
  );
  useEffect(() => {
    void load();
  }, [load]);
  return { data, loading, error, reload: load, setData };
}
