import { useCallback, useEffect, useRef, useState } from "react";

const PAGE_SIZE = 15;
const SEARCH_DELAY_MS = 350;

/**
 * One page of a long list on the server, with a search box and filters.
 * request({ search, page, limit, ...filters }) answers with { items, total }
 */
const useAdminList = (request, initialFilters = {}) => {
  const [query, setQuery] = useState({ search: "", page: 1, ...initialFilters });
  const [typed, setTyped] = useState("");
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const latest = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => setQuery((current) => (current.search === typed.trim() ? current : { ...current, search: typed.trim(), page: 1 })), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [typed]);

  const reload = useCallback(() => {
    const number = ++latest.current; // a slow answer to an old search must not replace a newer one
    return request({ ...query, limit: PAGE_SIZE })
      .then((answer) => {
        if (number !== latest.current) return;
        setResult(answer);
        setError("");
      })
      .catch((err) => number === latest.current && setError(err?.message || "The list could not be loaded."));
  }, [request, query]);
  useEffect(() => {
    reload();
  }, [reload]);

  return {
    items: result?.items || [],
    total: result?.total || 0,
    pages: Math.max(1, Math.ceil((result?.total || 0) / PAGE_SIZE)),
    loading: !result && !error,
    error,
    query,
    typed,
    setTyped,
    setFilter: (name) => (event) => setQuery((current) => ({ ...current, [name]: event.target.value, page: 1 })),
    setPage: (page) => setQuery((current) => ({ ...current, page })),
    reload,
  };
};

export default useAdminList;
