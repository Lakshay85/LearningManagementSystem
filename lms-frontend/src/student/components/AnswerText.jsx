import { formatTimestamp } from "../../utils/formatTime";

const BODY = "text-[0.9375rem] leading-relaxed text-slate-800 whitespace-pre-wrap break-words";
const MARK = "inline-grid place-items-center min-w-4.5 h-4.5 px-1 mx-0.5 rounded bg-brand-100 text-brand-800 text-[0.6875rem] font-semibold align-[1px] hover:bg-brand-200";
const MARKS = /\s?\[(\d+(?:\s*,\s*\d+)*)\]/g;

/**
 * An answer of the AI tutor. The marks in the text, like [2], become links into the lessons.
 * While the answer is still being written its sources are unknown, so the marks are left out.
 */
const AnswerText = ({ text, sources = [], isStreaming, onOpenSource }) => {
  if (isStreaming) return <div className={BODY}>{text.replace(MARKS, "")}</div>;
  if (sources.length === 0) return <div className={BODY}>{text}</div>;

  const label = (source) =>
    `${source.title}${source.startSeconds != null ? `, ${formatTimestamp(source.startSeconds)}` : ""}`;
  // Numbered again in the order of the answer: the AI had more passages than it used
  const order = [];
  const parts = [];
  let end = 0;
  for (const match of text.matchAll(MARKS)) {
    parts.push(text.slice(end, match.index));
    end = match.index + match[0].length;
    for (const n of match[1].split(",").map(Number)) {
      const source = sources.find((item) => item.n === n);
      if (!source) continue;
      if (!order.includes(source)) order.push(source);
      const number = order.indexOf(source) + 1;
      parts.push(
        source.contentId ? (
          <button key={`${match.index}-${n}`} onClick={() => onOpenSource(source)} title={label(source)} aria-label={`Source ${number}: ${label(source)}`} className={MARK}>
            {number}
          </button>
        ) : (
          <span key={`${match.index}-${n}`} title={label(source)} className={MARK}>{number}</span>
        )
      );
    }
  }
  parts.push(text.slice(end));

  return (
    <>
      <div className={BODY}>{parts}</div>
      <ol className="flex flex-wrap gap-1.5 mt-3 empty:hidden" aria-label="Sources">
        {order.map((source, index) => {
          const look = "inline-flex items-center gap-1.5 max-w-full h-7 px-2 rounded-md bg-slate-100 text-[0.8125rem] text-slate-700";
          const inside = <><span className="font-semibold text-brand-700">{index + 1}</span> <span className="truncate">{label(source)}</span></>;
          return <li key={source.n} className="max-w-full">{source.contentId ? <button onClick={() => onOpenSource(source)} className={`${look} hover:bg-slate-200`}>{inside}</button> : <span className={look}>{inside}</span>}</li>;
        })}
      </ol>
    </>
  );
};

export default AnswerText;
