import { useEffect, useState } from "react";

const KEY = "appearance";
const EVENT = "appearance-change";
const prefersDark = () => window.matchMedia("(prefers-color-scheme: dark)");

export const getAppearance = () => localStorage.getItem(KEY) || "light";

const apply = () => {
  const choice = getAppearance();
  document.documentElement.dataset.theme = choice === "dark" || (choice === "system" && prefersDark().matches) ? "dark" : "light";
};

/** "light", "dark" or "system". index.html applies the choice before the first paint. */
export const useAppearance = () => {
  const [appearance, setState] = useState(getAppearance);

  useEffect(() => {
    const update = () => {
      setState(getAppearance());
      apply();
    };
    const system = prefersDark();
    window.addEventListener(EVENT, update);
    window.addEventListener("storage", update);
    system.addEventListener("change", update);
    return () => {
      window.removeEventListener(EVENT, update);
      window.removeEventListener("storage", update);
      system.removeEventListener("change", update);
    };
  }, []);

  const setAppearance = (choice) => {
    localStorage.setItem(KEY, choice);
    window.dispatchEvent(new Event(EVENT));
  };
  return [appearance, setAppearance];
};
