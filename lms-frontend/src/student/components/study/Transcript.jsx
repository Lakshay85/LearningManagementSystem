import { useEffect, useMemo, useRef, useState } from "react";
import { formatTimestamp } from "../../../utils/formatTime";

/**
 * What is said in the video. The current line is marked, and a click jumps there.
 * @param {object} playbackRef - kept up to date by the video player
 */
const Transcript = ({ segments, playbackRef, onSeek }) => {
  const [position, setPosition] = useState(0);
  const [search, setSearch] = useState("");
  const currentRef = useRef(null);

  useEffect(() => {
    const timer = setInterval(() => setPosition(playbackRef.current.position ?? 0), 500);
    return () => clearInterval(timer);
  }, [playbackRef]);

  const words = search.trim().toLowerCase();
  const lines = useMemo(
    () => (words ? segments.filter((line) => line.text.toLowerCase().includes(words)) : segments),
    [segments, words]
  );
  const current = segments.findLast((line) => line.start <= position + 0.2);

  useEffect(() => {
    if (!words && playbackRef.current.playing) currentRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [current, words, playbackRef]);

  return (
    <div>
      <div className="sticky top-0 bg-white p-4 pb-3 border-b border-gray-100">
        <input
          type="search"
          aria-label="Search in the transcript"
          placeholder="Search in the transcript"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="w-full px-3 py-2 text-sm rounded-xl border border-gray-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
      </div>
      {lines.length === 0 && <p className="p-4 text-sm text-gray-500">Nothing found.</p>}
      <ol className="p-2">
        {lines.map((line) => (
          <li key={line.start} ref={line === current ? currentRef : undefined}>
            <button
              onClick={() => onSeek(line.start)}
              aria-current={line === current ? "true" : undefined}
              className={`w-full text-left px-3 py-2 rounded-lg flex gap-3 text-sm ${line === current ? "bg-indigo-50 text-gray-900" : "text-gray-700 hover:bg-gray-50"}`}
            >
              <span className="text-xs font-semibold text-indigo-700 tabular-nums pt-0.5 shrink-0">{formatTimestamp(line.start)}</span>
              <span>{line.text}</span>
            </button>
          </li>
        ))}
      </ol>
      <p className="px-5 pb-4 text-xs text-gray-500">Written by AI. It can contain mistakes.</p>
    </div>
  );
};

export default Transcript;
