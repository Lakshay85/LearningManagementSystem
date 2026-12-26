import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Ellipsis } from "lucide-react";
import { Button } from ".";

/** columns: [{ title, right, hide }]; hide is the width below which a column is left out: "sm", "md" or "lg" */
const HIDE = { sm: "hidden sm:table-cell", md: "hidden md:table-cell", lg: "hidden lg:table-cell" };

export const DataTable = ({ columns, label, children }) => (
  <div className="overflow-x-auto">
    <table className="w-full text-sm" aria-label={label}>
      <thead>
        <tr className="border-b border-line bg-sunken">
          {columns.map((column, index) => (
            <th key={column.title || index} scope="col" className={`h-10 px-5 font-medium text-[0.8125rem] text-slate-500 whitespace-nowrap ${column.right ? "text-right" : "text-left"} ${HIDE[column.hide] || ""}`}>
              {column.title || <span className="sr-only">Actions</span>}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-line">{children}</tbody>
    </table>
  </div>
);

export const Td = ({ right, hide, className = "", children, ...props }) => (
  <td className={`px-5 py-3 ${right ? "text-right tnum whitespace-nowrap" : ""} ${HIDE[hide] || ""} ${className}`} {...props}>{children}</td>
);

/** The button with three dots at the end of a row. items: [{ label, icon, onSelect, danger }] */
export const RowMenu = ({ label, items }) => {
  const [place, setPlace] = useState(null);
  const buttonRef = useRef(null);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!place) return undefined;
    menuRef.current?.querySelector("button")?.focus();
    const close = (event) => {
      if (event.type === "mousedown" && (menuRef.current?.contains(event.target) || buttonRef.current?.contains(event.target))) return;
      if (event.type === "keydown" && event.key !== "Escape") return;
      setPlace(null);
      if (event.type === "keydown") buttonRef.current?.focus();
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [place]);

  // Fixed to the screen, because a table cuts off what sticks out of it
  const toggle = () => {
    if (place) return setPlace(null);
    const box = buttonRef.current.getBoundingClientRect();
    const height = items.length * 36 + 12;
    const up = box.bottom + height + 8 > window.innerHeight;
    return setPlace({ right: window.innerWidth - box.right, top: up ? box.top - height - 4 : box.bottom + 4 });
  };

  return (
    <>
      <button ref={buttonRef} type="button" onClick={toggle} aria-haspopup="menu" aria-expanded={Boolean(place)} aria-label={label} className="btn btn-ghost btn-icon"><Ellipsis aria-hidden="true" /></button>
      {place && (
        <div ref={menuRef} role="menu" style={place} className="fixed z-50 min-w-44 p-1.5 card shadow-lg text-left animate-enter">
          {items.map(({ label: text, icon: Icon, onSelect, danger }) => (
            <button
              key={text}
              role="menuitem"
              onClick={() => {
                setPlace(null);
                onSelect();
              }}
              className={`w-full flex items-center gap-2.5 h-9 px-2.5 rounded-lg text-sm ${danger ? "text-red-700 hover:bg-red-50" : "text-slate-700 hover:bg-slate-100"}`}
            >
              {Icon && <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />} {text}
            </button>
          ))}
        </div>
      )}
    </>
  );
};

export const Pager = ({ page, pages, total, noun, onPage }) => (
  <div className="flex items-center justify-between gap-4 px-5 py-3 border-t border-line text-sm text-slate-500">
    <span className="tnum">{total.toLocaleString()} {noun}</span>
    {pages > 1 && (
      <span className="flex items-center gap-1">
        <Button variant="ghost" size="sm" icon={ChevronLeft} disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</Button>
        <span className="px-2 tnum">Page {page} of {pages}</span>
        <button disabled={page >= pages} onClick={() => onPage(page + 1)} className="btn btn-ghost btn-sm">Next <ChevronRight aria-hidden="true" /></button>
      </span>
    )}
  </div>
);
