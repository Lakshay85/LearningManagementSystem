import { useEffect, useState } from "react";
import { CheckCircle, Loader2 } from "lucide-react";
import ClassLinks from "../../components/calendar/ClassLinks";
import liveApi from "../../utils/liveApi";
import { formatClock, formatDateTime } from "../../utils/formatTime";

const Row = ({ item }) => (
  <li className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 flex flex-wrap items-center gap-4">
    <div className="flex-1 min-w-52">
      <p className={`font-semibold text-gray-900 ${item.isCancelled ? "line-through" : ""}`}>{item.title}</p>
      <p className="text-sm text-gray-500 mt-0.5">{formatDateTime(item.startsAt)} to {formatClock(item.endsAt)}</p>
      {item.description && <p className="text-sm text-gray-700 mt-2 whitespace-pre-wrap break-words">{item.description}</p>}
      {item.joined && <p className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 mt-2"><CheckCircle className="w-4 h-4" /> You joined</p>}
    </div>
    <ClassLinks item={item} />
  </li>
);

/** The live classes of one course */
const LiveClasses = ({ courseId }) => {
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    liveApi.forCourse(courseId).then(setItems).catch((err) => setError(err?.message || "The classes could not be loaded."));
  }, [courseId]);

  if (error) return <p role="alert" className="text-sm text-red-700 text-center py-12">{error}</p>;
  if (!items) return <Loader2 aria-label="Loading classes" className="w-8 h-8 text-indigo-600 animate-spin mx-auto my-16" />;
  const now = new Date();
  const coming = items.filter((item) => new Date(item.endsAt) >= now);
  const past = items.filter((item) => new Date(item.endsAt) < now);

  return (
    <div className="max-w-3xl mx-auto space-y-8">
      <section>
        <h2 className="text-lg font-bold text-gray-900 mb-4">Live classes</h2>
        {coming.length === 0 && <p className="text-sm text-gray-500">No class is planned right now.</p>}
        <ul className="space-y-3">{coming.map((item) => <Row key={item.id} item={item} />)}</ul>
      </section>
      {past.length > 0 && (
        <section>
          <h2 className="text-lg font-bold text-gray-900 mb-4">Past classes</h2>
          <ul className="space-y-3">{past.map((item) => <Row key={item.id} item={item} />)}</ul>
        </section>
      )}
    </div>
  );
};

export default LiveClasses;
