import { useEffect, useState } from "react";
import { read } from "./http";

export function useResource<T>(path: string) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    read<T>(path, controller.signal)
      .then(setData)
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });

    return () => controller.abort();
  }, [path]);

  return { data, error };
}
