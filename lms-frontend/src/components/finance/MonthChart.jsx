import { useState } from "react";
import { formatMoney } from "../../utils/formatMoney";

/** The next round number that leaves room for two steps above zero: 1, 2, 2.5 or 5 times a power of ten */
const stepFor = (highest) => {
  const half = Math.max(highest, 10000) / 2;
  const power = 10 ** Math.floor(Math.log10(half));
  return [1, 2, 2.5, 5, 10].map((factor) => factor * power).find((step) => step >= half);
};

/** Amounts per month. `months` is [{ month: "2026-12", sales }], oldest first; `field` names the amount to show */
const MonthChart = ({ months, field, label }) => {
  const [active, setActive] = useState(null);
  const step = stepFor(Math.max(...months.map((item) => item[field])));
  const nameOf = (month, options) => new Date(`${month}-01T00:00:00`).toLocaleDateString(undefined, options);

  return (
    <figure className="m-0" aria-label={label}>
      <div className="relative h-48 ml-16" onMouseLeave={() => setActive(null)}>
        {[2, 1, 0].map((line) => (
          <div key={line} className={`absolute inset-x-0 h-px ${line === 0 ? "bg-slate-300" : "bg-slate-100"}`} style={{ bottom: `${line * 50}%` }}>
            <span className="absolute right-full mr-3 -translate-y-1/2 text-xs text-slate-500 whitespace-nowrap">{formatMoney(line * step)}</span>
          </div>
        ))}
        <div className="absolute inset-0 flex">
          {months.map((item, index) => {
            const height = (item[field] / (2 * step)) * 100;
            const text = `${nameOf(item.month, { month: "long", year: "numeric" })}: ${formatMoney(item[field])}, ${item.sales} ${item.sales === 1 ? "sale" : "sales"}`;
            return (
              <div
                key={item.month}
                tabIndex={0}
                role="img"
                aria-label={text}
                onMouseEnter={() => setActive(index)}
                onFocus={() => setActive(index)}
                onBlur={() => setActive(null)}
                className="relative flex-1 flex items-end justify-center rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              >
                <div
                  className={`w-1/2 max-w-6 rounded-t-[4px] transition-colors ${active === index ? "bg-indigo-800" : "bg-indigo-600"}`}
                  style={{ height: `${height}%`, minHeight: item[field] ? 3 : 0 }}
                />
                {active === index && (
                  <div
                    className={`absolute z-10 mb-2 px-3 py-2 rounded-lg bg-slate-900 text-white text-xs whitespace-nowrap pointer-events-none ${index > months.length - 3 ? "right-0" : index < 2 ? "left-0" : ""}`}
                    style={{ bottom: `${Math.min(height, 70)}%` }}
                  >
                    <div className="font-semibold">{formatMoney(item[field])}</div>
                    <div className="text-slate-300">{nameOf(item.month, { month: "long", year: "numeric" })}, {item.sales} {item.sales === 1 ? "sale" : "sales"}</div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
      <div className="flex ml-16 mt-2" aria-hidden="true">
        {months.map((item, index) => (
          <span key={item.month} className={`flex-1 text-center text-xs ${index === months.length - 1 ? "font-semibold text-slate-900" : "text-slate-500"}`}>
            {nameOf(item.month, { month: "short" })}
          </span>
        ))}
      </div>
    </figure>
  );
};

export default MonthChart;
