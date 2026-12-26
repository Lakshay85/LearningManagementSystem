import { useEffect, useRef, useState } from "react";
import { CornerDownLeft, Search } from "lucide-react";

/** Jump to any page or course by name: click the box, or press Ctrl K. Entries: { key, label, group, icon, run } */
const QuickSearch = ({ entries }) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [position, setPosition] = useState(0);
  const dialogRef = useRef(null);

  useEffect(() => {
    const onKey = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (open) dialogRef.current?.showModal();
  }, [open]);

  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const found = entries.filter((entry) => words.every((word) => `${entry.label} ${entry.group}`.toLowerCase().includes(word))).slice(0, 9);
  const current = Math.min(position, Math.max(0, found.length - 1));

  const close = () => {
    setOpen(false);
    setQuery("");
    setPosition(0);
  };
  const run = (entry) => {
    close();
    entry?.run();
  };
  const onKeyDown = (event) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setPosition(Math.min(found.length - 1, Math.max(0, current + (event.key === "ArrowDown" ? 1 : -1))));
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (found[current]) run(found[current]);
    }
  };

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="hidden sm:flex items-center gap-2.5 w-full max-w-sm h-9 pl-3 pr-2 rounded-lg border border-line bg-sunken text-sm text-slate-500 hover:border-slate-300 transition-colors"
      >
        <Search className="w-4 h-4" aria-hidden="true" />
        <span className="flex-1 text-left">Go to a page or course</span>
        <kbd className="px-1.5 h-5 leading-5 rounded border border-line bg-surface font-sans text-xs">Ctrl K</kbd>
      </button>
      <button onClick={() => setOpen(true)} aria-label="Search" className="sm:hidden btn btn-ghost btn-icon"><Search /></button>
      {open && (
        <dialog
          ref={dialogRef}
          aria-label="Go to a page or course"
          onCancel={(event) => {
            event.preventDefault();
            close();
          }}
          onClick={(event) => event.target === dialogRef.current && close()}
          className="mx-auto mt-[12vh] w-[calc(100%-2rem)] max-w-xl p-0 rounded-2xl border border-line bg-surface text-slate-900 shadow-2xl backdrop:bg-slate-950/40"
        >
          <div className="flex items-center gap-3 px-4 border-b border-line">
            <Search className="w-4.5 h-4.5 text-slate-400" aria-hidden="true" />
            <input
              autoFocus
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPosition(0);
              }}
              onKeyDown={onKeyDown}
              role="combobox"
              aria-expanded="true"
              aria-controls="quick-search-list"
              aria-activedescendant={found[current] ? `quick-${found[current].key}` : undefined}
              aria-label="Name of a page or course"
              placeholder="Type a name"
              className="flex-1 h-13 bg-transparent text-[0.9375rem] outline-none"
            />
          </div>
          <ul id="quick-search-list" role="listbox" className="max-h-96 overflow-y-auto p-2">
            {found.map((entry, index) => (
              <li
                key={entry.key}
                id={`quick-${entry.key}`}
                role="option"
                aria-selected={index === current}
                onClick={() => run(entry)}
                onMouseMove={() => setPosition(index)}
                className={`flex items-center gap-3 h-10 px-3 rounded-lg text-sm cursor-pointer ${index === current ? "bg-slate-100" : ""}`}
              >
                <entry.icon className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
                <span className="flex-1 truncate">{entry.label}</span>
                {index === current ? <CornerDownLeft className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" /> : <span className="text-xs text-slate-500">{entry.group}</span>}
              </li>
            ))}
            {found.length === 0 && <li className="px-3 py-8 text-center text-sm text-slate-500">Nothing has this name</li>}
          </ul>
        </dialog>
      )}
    </>
  );
};

export default QuickSearch;
