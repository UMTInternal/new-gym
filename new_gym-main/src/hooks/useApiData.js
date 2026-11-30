import { useCallback, useEffect, useState } from "react";
import Axios from "axios";
import { api, errorMessage } from "../utils/api";

// Load JSON from the API: { data, loading, error, reload }
export default function useApiData(path, initial = []) {
  const [data, setData] = useState(initial);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    setError("");
    try {
      const response = await Axios.get(api(path));
      setData(response.data);
    } catch (err) {
      setError(errorMessage(err, "Could not load data"));
    } finally {
      setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    reload();
  }, [reload]);

  return { data, setData, loading, error, reload };
}
