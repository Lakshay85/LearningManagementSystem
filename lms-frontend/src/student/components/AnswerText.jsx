import { formatTimestamp } from "../../utils/formatTime";

const MARKS = /\s?\[(\d+(?:\s*,\s*\d+)*)\]/g;

/**
 * An answer of the AI tutor. The marks in the text, like [2], become links into the lessons.
 * While the answer is still being written its sources are unknown, so the marks are left out.
 */
const AnswerText = ({ text, sources = [], isStreaming, onOpenSource }) => {
  if (isStreaming) return <div className="message-content">{text.replace(MARKS, "")}</div>;
  if (sources.length === 0) return <div className="message-content">{text}</div>;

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
          <button key={`${match.index}-${n}`} onClick={() => onOpenSource(source)} title={label(source)} aria-label={`Source ${number}: ${label(source)}`} className="source-mark">
            {number}
          </button>
        ) : (
          <span key={`${match.index}-${n}`} title={label(source)} className="source-mark">{number}</span>
        )
      );
    }
  }
  parts.push(text.slice(end));

  return (
    <>
      <div className="message-content">{parts}</div>
      <ol className="source-list" aria-label="Sources">
        {order.map((source, index) => (
          <li key={source.n}>
            <span>{index + 1}</span>
            {source.contentId ? <button onClick={() => onOpenSource(source)}>{label(source)}</button> : label(source)}
          </li>
        ))}
      </ol>
    </>
  );
};

export default AnswerText;
