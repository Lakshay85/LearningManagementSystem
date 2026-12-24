import { useState } from "react";
import { formatLearningTime } from "../../utils/formatTime";

const STEPS_IN_MINUTES = [5, 10, 15, 30, 60, 120, 180, 240, 360, 720];

// "2026-12-24" would be read as UTC and could land on the day before
const toLocalDate = (isoDay) => new Date(`${isoDay}T00:00:00`);

/** Learning time per day for the last seven days. `days` is [{ date, seconds }], oldest first. */
const WeekChart = ({ days }) => {
  const [active, setActive] = useState(null);
  const longest = Math.max(...days.map((day) => day.seconds));
  const step = STEPS_IN_MINUTES.find((minutes) => longest <= minutes * 60 * 2) || 720;
  const top = Math.max(step * 60 * 2, longest);

  return (
    <figure className="m-0">
      <div className="relative h-52 ml-12" onMouseLeave={() => setActive(null)}>
        {[2, 1, 0].map((line) => (
          <div
            key={line}
            className={`absolute inset-x-0 border-t ${line === 0 ? "border-slate-300" : "border-slate-100"}`}
            style={{ bottom: `${((line * step * 60) / top) * 100}%` }}
          >
            <span className="absolute right-full mr-3 -translate-y-1/2 text-xs text-slate-500 whitespace-nowrap">
              {line === 0 ? "0" : formatLearningTime(line * step * 60)}
            </span>
          </div>
        ))}
        <div className="absolute inset-0 flex">
          {days.map((day, index) => {
            const label = toLocalDate(day.date).toLocaleDateString(undefined, {
              weekday: "long",
              day: "numeric",
              month: "short",
            });
            const height = (day.seconds / top) * 100;
            return (
              <div
                key={day.date}
                tabIndex={0}
                role="img"
                aria-label={`${label}: ${formatLearningTime(day.seconds)}`}
                onMouseEnter={() => setActive(index)}
                onFocus={() => setActive(index)}
                onBlur={() => setActive(null)}
                className="relative flex-1 flex items-end justify-center rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              >
                <div
                  className={`w-6 rounded-t-[4px] transition-colors ${active === index ? "bg-indigo-800" : "bg-indigo-600"}`}
                  style={{ height: `${height}%`, minHeight: day.seconds ? 3 : 0 }}
                />
                {active === index && (
                  <div
                    className="absolute z-10 mb-2 px-3 py-2 rounded-lg bg-slate-900 text-white text-xs whitespace-nowrap pointer-events-none"
                    style={{ bottom: `${Math.min(height, 75)}%` }}
                  >
                    <div className="font-semibold">{formatLearningTime(day.seconds)}</div>
                    <div className="text-slate-300">{label}</div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
      <div className="flex ml-12 mt-2" aria-hidden="true">
        {days.map((day, index) => (
          <span
            key={day.date}
            className={`flex-1 text-center text-xs ${index === days.length - 1 ? "font-semibold text-slate-900" : "text-slate-500"}`}
          >
            {index === days.length - 1
              ? "Today"
              : toLocalDate(day.date).toLocaleDateString(undefined, { weekday: "short" })}
          </span>
        ))}
      </div>
    </figure>
  );
};

export default WeekChart;
