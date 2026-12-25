import { useEffect, useState } from "react";

/**
 * The token from an emailed link (/page#token=...). It is removed from the address bar right away,
 * so it does not stay in the browser history.
 */
export default function useLinkToken() {
  const [token] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get("token") || "");

  useEffect(() => {
    if (window.location.hash) {
      window.history.replaceState(window.history.state, "", window.location.pathname);
    }
  }, []);

  return token;
}
