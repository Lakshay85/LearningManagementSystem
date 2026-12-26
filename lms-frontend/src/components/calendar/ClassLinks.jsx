import { useEffect, useState } from "react";
import { Video } from "lucide-react";
import liveApi from "../../utils/liveApi";

const OPEN_BEFORE_MS = 15 * 60 * 1000;

/** What a student can do with a live class: join it, or watch the recording */
const ClassLinks = ({ item }) => {
  const [now, setNow] = useState(() => Date.now());
  // "Join now" appears by itself when the class is about to start
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  const isOver = new Date(item.endsAt).getTime() < now;
  const isOpen = !isOver && new Date(item.startsAt).getTime() - OPEN_BEFORE_MS <= now;

  if (item.isCancelled) return <span className="text-xs font-semibold text-rose-700">Cancelled</span>;
  if (item.recordingUrl) {
    return <a href={item.recordingUrl} target="_blank" rel="noreferrer" className="text-sm font-semibold text-indigo-700 hover:underline">Watch the recording</a>;
  }
  if (isOver || !item.joinUrl) return null;
  return (
    <a
      href={item.joinUrl}
      target="_blank"
      rel="noreferrer"
      onClick={() => liveApi.join(item.id)}
      className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold ${
        isOpen ? "text-white bg-emerald-700 hover:bg-emerald-800" : "text-indigo-700 bg-indigo-50 hover:bg-indigo-100"
      }`}
    >
      <Video className="w-4 h-4" /> {isOpen ? "Join now" : "Open the meeting link"}
    </a>
  );
};

export default ClassLinks;
