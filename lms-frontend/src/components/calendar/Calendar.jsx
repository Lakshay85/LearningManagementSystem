import { useEffect, useState } from "react";
import { CalendarPlus, CheckCircle, ChevronLeft, ChevronRight, NotebookPen, Video } from "lucide-react";
import liveApi from "../../utils/liveApi";
import { formatClock } from "../../utils/formatTime";
import ClassLinks from "./ClassLinks";
import FeedDialog from "./FeedDialog";

const DAY_MS = 24 * 60 * 60 * 1000;
const dayKey = (date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
const firstOfMonth = (date, months = 0) => new Date(date.getFullYear(), date.getMonth() + months, 1);

/** The days shown for a month: whole weeks, starting on Monday */
const daysOf = (month) => {
  const lead = (month.getDay() + 6) % 7;
  const length = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const count = Math.ceil((lead + length) / 7) * 7;
  return Array.from({ length: count }, (_, index) => new Date(month.getFullYear(), month.getMonth(), 1 - lead + index));
};

const chipStyle = (event) => {
  if (event.isCancelled) return "bg-gray-100 text-gray-500 line-through";
  return event.kind === "class" ? "bg-indigo-100 text-indigo-900" : "bg-amber-100 text-amber-900";
};

const EventRow = ({ event, onManage, readOnly }) => {
  const isClass = event.kind === "class";
  const Icon = isClass ? Video : NotebookPen;
  return (
    <li className="py-4 flex gap-3">
      <Icon className={`w-5 h-5 mt-0.5 shrink-0 ${isClass ? "text-indigo-600" : "text-amber-600"}`} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className={`text-sm font-semibold text-gray-900 ${event.isCancelled ? "line-through" : ""}`}>{event.title}</p>
        <p className="text-xs text-gray-500 mt-0.5">
          {isClass ? `${formatClock(event.startsAt)} to ${formatClock(event.endsAt)}` : `Due at ${formatClock(event.startsAt)}`}, {event.courseTitle}
        </p>
        {event.children && <p className="text-xs font-medium text-gray-700 mt-0.5">{event.children.join(", ")}</p>}
        {event.description && <p className="text-sm text-gray-700 mt-2 whitespace-pre-wrap break-words">{event.description}</p>}
        <div className="mt-2 empty:hidden">
          {isClass && onManage && <button onClick={() => onManage(event)} className="text-sm font-semibold text-emerald-800 hover:underline">{event.isCancelled ? "Cancelled" : "Manage"}</button>}
          {isClass && !onManage && !readOnly && <ClassLinks item={event} />}
          {isClass && readOnly && event.isCancelled && <span className="text-xs font-semibold text-rose-700">Cancelled</span>}
          {!isClass && event.isDone && <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700"><CheckCircle className="w-4 h-4" /> Handed in</span>}
          {!isClass && event.isDone === false && new Date(event.startsAt) < new Date() && <span className="text-xs font-semibold text-rose-700">Not handed in</span>}
        </div>
      </div>
    </li>
  );
};

/**
 * Live classes and due dates of the signed-in user, month by month.
 * @param {Function} [onManage] - teachers open a class with it
 * @param {boolean} [readOnly] - parents see classes but do not join them
 * @param {number} [version] - change it to load again
 */
const Calendar = ({ onManage, readOnly = false, version = 0, action = null }) => {
  const [month, setMonth] = useState(() => firstOfMonth(new Date()));
  const [selected, setSelected] = useState(() => new Date());
  const [loaded, setLoaded] = useState({}); // events by month, so a slow answer never shows up in another one
  const [showFeed, setShowFeed] = useState(false);
  const [error, setError] = useState("");

  const days = daysOf(month);
  const key = `${dayKey(month)}/${version}`;
  const events = loaded[key];

  useEffect(() => {
    const shown = daysOf(month);
    liveApi
      .events(shown[0], new Date(shown.at(-1).getTime() + DAY_MS + 60 * 60 * 1000)) // an hour more, for days with 25
      .then((list) => {
        setLoaded((current) => ({ ...current, [key]: list }));
        setError("");
      })
      .catch((err) => setError(err?.message || "The calendar could not be loaded."));
  }, [month, key]);

  const byDay = Object.groupBy(events || [], (event) => dayKey(new Date(event.startsAt)));
  const today = dayKey(new Date());
  const go = (months) => {
    const next = firstOfMonth(month, months);
    setMonth(next);
    setSelected(dayKey(firstOfMonth(new Date())) === dayKey(next) ? new Date() : next);
  };
  const chosen = byDay[dayKey(selected)] || [];

  return (
    <div className="grid xl:grid-cols-[minmax(0,1fr)_22rem] gap-6 items-start">
      <section className="bg-white rounded-3xl border border-gray-100 shadow-sm p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-1">
            <button onClick={() => go(-1)} aria-label="Month before" className="p-2 rounded-lg text-gray-600 hover:bg-gray-100"><ChevronLeft className="w-5 h-5" /></button>
            <h2 aria-live="polite" className="text-lg font-bold text-gray-900 min-w-40 text-center">
              {month.toLocaleDateString(undefined, { month: "long", year: "numeric" })}
            </h2>
            <button onClick={() => go(1)} aria-label="Next month" className="p-2 rounded-lg text-gray-600 hover:bg-gray-100"><ChevronRight className="w-5 h-5" /></button>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button onClick={() => setShowFeed(true)} className="inline-flex items-center gap-1.5 text-sm font-semibold text-gray-700 hover:text-gray-900">
              <CalendarPlus className="w-4 h-4" /> Add to my calendar app
            </button>
            {action}
          </div>
        </div>
        {error && <p role="alert" className="text-sm text-red-700 mb-3">{error}</p>}
        <div className="grid grid-cols-7 text-center text-xs font-semibold text-gray-500 mb-1" aria-hidden="true">
          {days.slice(0, 7).map((day) => <span key={day.getDay()}>{day.toLocaleDateString(undefined, { weekday: "short" })}</span>)}
        </div>
        <div className={`grid grid-cols-7 gap-px p-px bg-slate-200 transition-opacity ${events || error ? "" : "opacity-50"}`}>
          {days.map((day) => {
            const list = byDay[dayKey(day)] || [];
            const isSelected = dayKey(day) === dayKey(selected);
            return (
              <button
                key={dayKey(day)}
                onClick={() => setSelected(day)}
                aria-pressed={isSelected}
                aria-label={`${day.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}, ${list.length} ${list.length === 1 ? "entry" : "entries"}`}
                className={`min-h-20 min-w-0 p-1.5 text-left flex flex-col gap-1 ${isSelected ? "bg-indigo-50" : "bg-white hover:bg-gray-50"}`}
              >
                <span
                  className={`text-xs w-6 h-6 inline-flex items-center justify-center rounded-full ${
                    dayKey(day) === today ? "bg-indigo-600 text-white font-bold" : day.getMonth() === month.getMonth() ? "text-gray-900 font-medium" : "text-gray-400"
                  }`}
                >
                  {day.getDate()}
                </span>
                {list.slice(0, 2).map((event) => (
                  <span key={`${event.kind}-${event.id}`} className={`w-full truncate rounded px-1.5 py-0.5 text-[11px] font-medium ${chipStyle(event)}`}>
                    <span className="hidden 2xl:inline">{formatClock(event.startsAt)} </span>{event.title}
                  </span>
                ))}
                {list.length > 2 && <span className="text-[11px] text-gray-600 px-1">{list.length - 2} more</span>}
              </button>
            );
          })}
        </div>
      </section>

      <section className="bg-white rounded-3xl border border-gray-100 shadow-sm p-6" aria-live="polite">
        <h2 className="text-base font-bold text-gray-900">{selected.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}</h2>
        {events && chosen.length === 0 && <p className="text-sm text-gray-500 mt-2">Nothing planned.</p>}
        <ul className="divide-y divide-gray-100">
          {chosen.map((event) => <EventRow key={`${event.kind}-${event.id}`} event={event} onManage={onManage} readOnly={readOnly} />)}
        </ul>
      </section>
      {showFeed && <FeedDialog onClose={() => setShowFeed(false)} />}
    </div>
  );
};

export default Calendar;
