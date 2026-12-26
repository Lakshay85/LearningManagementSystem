/* eslint-disable react-refresh/only-export-components */
import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, X } from "lucide-react";

const listeners = new Set();
let count = 0;
const show = (kind, text) => listeners.forEach((listener) => listener({ id: ++count, kind, text }));

/** Short messages at the edge of the screen: toast.success("Saved") */
export const toast = { success: (text) => show("success", text), error: (text) => show("error", text) };

export const Toaster = () => {
  const [items, setItems] = useState([]);

  useEffect(() => {
    const add = (item) => {
      setItems((current) => [...current.slice(-2), item]);
      setTimeout(() => setItems((current) => current.filter(({ id }) => id !== item.id)), item.kind === "error" ? 8000 : 4000);
    };
    listeners.add(add);
    return () => listeners.delete(add);
  }, []);

  return (
    <div aria-live="polite" className="fixed bottom-5 inset-x-4 sm:left-auto sm:right-5 z-[100] flex flex-col items-end gap-2 pointer-events-none">
      {items.map(({ id, kind, text }) => (
        <div key={id} role={kind === "error" ? "alert" : "status"} className="pointer-events-auto flex items-start gap-3 w-full sm:w-auto sm:max-w-sm pl-4 pr-2 py-2.5 rounded-xl bg-ink text-white text-sm shadow-xl border border-white/10 animate-enter">
          {kind === "error" ? <AlertCircle className="w-4.5 h-4.5 mt-0.5 shrink-0 text-[#f49c97]" aria-hidden="true" /> : <CheckCircle2 className="w-4.5 h-4.5 mt-0.5 shrink-0 text-[#72c8a0]" aria-hidden="true" />}
          <span className="flex-1 py-0.5">{text}</span>
          <button onClick={() => setItems((current) => current.filter((item) => item.id !== id))} aria-label="Close" className="p-1 rounded-md text-white/60 hover:text-white"><X className="w-4 h-4" /></button>
        </div>
      ))}
    </div>
  );
};
