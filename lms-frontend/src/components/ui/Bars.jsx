import { useState } from "react";

/** The next round number that leaves room for two even steps above zero */
const stepFor = (highest, least) => {
  const half = Math.max(highest / 2, least);
  const power = 10 ** Math.floor(Math.log10(half));
  return [1, 2, 2.5, 5, 10].map((factor) => factor * power).find((step) => step >= half && (least !== 1 || Number.isInteger(step))); // no half calls or half videos
};

/**
 * Upright bars with a scale and an explanation on hover and focus.
 * items: [{ key, label, name, value, detail }], in order; `format` writes a value, `least` is the smallest step of the scale.
 */
const Bars = ({ items, label, format = String, least = 1, height = 192, axis = 48 }) => {
  const [active, setActive] = useState(null);
  const step = stepFor(Math.max(...items.map((item) => item.value), 0), least);
  const top = 2 * step;

  return (
    <figure className="m-0" aria-label={label}>
      <div className="relative" style={{ height, marginLeft: axis }} onMouseLeave={() => setActive(null)}>
        {[2, 1, 0].map((line) => (
          <div key={line} className={`absolute inset-x-0 h-px ${line ? "bg-slate-100" : "bg-slate-300"}`} style={{ bottom: `${line * 50}%` }}>
            <span className="absolute right-full mr-3 -translate-y-1/2 text-xs text-slate-500 whitespace-nowrap tnum">{format(line * step)}</span>
          </div>
        ))}
        <div className="absolute inset-0 flex">
          {items.map((item, index) => {
            const size = (item.value / top) * 100;
            return (
              <div
                key={item.key}
                tabIndex={0}
                role="img"
                aria-label={`${item.name}: ${format(item.value)}${item.detail ? `, ${item.detail}` : ""}`}
                onMouseEnter={() => setActive(index)}
                onFocus={() => setActive(index)}
                onBlur={() => setActive(null)}
                className="relative flex-1 flex items-end justify-center rounded-md"
              >
                <div className={`w-1/2 max-w-7 rounded-t-[4px] transition-colors ${active === index ? "bg-brand-400" : "bg-brand-500"}`} style={{ height: `${size}%`, minHeight: item.value ? 3 : 0 }} />
                {active === index && (
                  <div className={`absolute z-10 mb-2 px-3 py-2 rounded-lg bg-ink text-white text-xs whitespace-nowrap pointer-events-none shadow-lg ${index > items.length - 3 ? "right-0" : index < 2 ? "left-0" : ""}`} style={{ bottom: `${Math.min(size, 70)}%` }}>
                    <div className="font-semibold tnum">{format(item.value)}</div>
                    <div className="text-[#a9b4c9]">{item.name}{item.detail ? `, ${item.detail}` : ""}</div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
      <div className="flex mt-2" style={{ marginLeft: axis }} aria-hidden="true">
        {items.map((item, index) => <span key={item.key} className={`flex-1 min-w-0 flex justify-center text-xs whitespace-nowrap ${index === items.length - 1 ? "font-semibold text-slate-900" : "text-slate-500"}`}>{item.label}</span>)}
      </div>
    </figure>
  );
};

export default Bars;
