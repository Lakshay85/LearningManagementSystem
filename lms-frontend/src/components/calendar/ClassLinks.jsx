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

  if (item.isCancelled) return <span className="text-xs font-semibold text-red-700">Cancelled</span>;
  if (item.recordingUrl) {
    return <a href={item.recordingUrl} target="_blank" rel="noreferrer" className="text-sm font-semibold text-brand-700 hover:underline">Watch the recording</a>;
  }
  if (isOver || !item.joinUrl) return null;
  return (
    <a
      href={item.joinUrl}
      target="_blank"
      rel="noreferrer"
      onClick={() => liveApi.join(item.id)}
      className={`btn btn-sm ${isOpen ? "btn-primary" : "btn-secondary"}`}
    >
      <Video aria-hidden="true" /> {isOpen ? "Join now" : "Meeting link"}
    </a>
  );
};

export default ClassLinks;
