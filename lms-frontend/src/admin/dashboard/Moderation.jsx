import { useCallback, useEffect, useState } from "react";
import { Loader2, MessageSquareWarning, Star, Trash2 } from "lucide-react";
import ConfirmationModal from "../../components/common/ConfirmationModal";
import adminApi from "../../utils/adminApi";
import { formatDateTime } from "../../utils/formatTime";

const KINDS = [
  { id: "posts", label: "Questions and replies" },
  { id: "reviews", label: "Reviews" },
];

/** What students and teachers wrote, newest first, to look through and remove */
const Moderation = () => {
  const [kind, setKind] = useState("posts");
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  // Kept per list, so a slow answer for one never shows up under another
  const [lists, setLists] = useState({});
  const view = `${kind}/${page}/${search}`;
  const data = lists[view];
  const [removing, setRemoving] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(
    () =>
      adminApi
        .getModeration(kind, { search, page })
        .then((result) => {
          setLists((current) => ({ ...current, [view]: result }));
          setError("");
          // The last item of the last page was removed
          if (result.items.length === 0 && page > 1) setPage(page - 1);
        })
        .catch((err) => setError(err?.message || "The list could not be loaded.")),
    [kind, search, page, view]
  );

  useEffect(() => {
    load();
  }, [load]);

  const remove = async () => {
    try {
      await adminApi.removeModerated(kind, removing.id);
    } catch (err) {
      setError(err?.message || "It could not be removed.");
    }
    setRemoving(null);
    load();
  };

  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
          <MessageSquareWarning className="w-5 h-5 text-indigo-600" /> Comments & Reviews
        </h2>
        <p className="text-sm text-slate-500 mt-1">Removals are recorded in the audit log.</p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex p-1 rounded-xl bg-slate-200/70">
          {KINDS.map((item) => (
            <button
              key={item.id}
              onClick={() => {
                setPage(1);
                setKind(item.id);
              }}
              aria-pressed={kind === item.id}
              className={`px-4 py-1.5 rounded-lg text-sm font-semibold ${kind === item.id ? "bg-white text-indigo-700 shadow-sm" : "text-slate-600"}`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            setPage(1);
            setSearch(typed.trim());
          }}
        >
          <input
            type="search"
            aria-label="Search text, email or course"
            placeholder="Search text, email or course"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            className="w-72 px-4 py-2 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </form>
      </div>

      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {!data && !error && <Loader2 aria-label="Loading" className="w-8 h-8 text-indigo-600 animate-spin mx-auto my-12" />}
      {data?.items.length === 0 && <p className="text-sm text-slate-500 text-center py-16">Nothing found.</p>}
      {data?.items.length > 0 && (
        <ul className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
          {data.items.map((item) => (
            <li key={item.id} className="p-5 flex items-start gap-4">
              <div className="flex-1 min-w-0">
                <p className="text-xs text-slate-500">
                  <span className="font-semibold text-slate-900">{item.authorName}</span> ({item.authorEmail}) in {item.courseTitle},{" "}
                  {formatDateTime(item.createdAt)}
                  {item.isReply && ", reply"}
                </p>
                {item.rating && (
                  <p className="flex items-center gap-1 text-sm font-semibold text-slate-800 mt-1">
                    <Star className="w-4 h-4 text-amber-500 fill-current" aria-hidden="true" /> {item.rating} of 5
                  </p>
                )}
                <p className="text-sm text-slate-800 mt-1 whitespace-pre-wrap break-words">{item.text}</p>
              </div>
              <button onClick={() => setRemoving(item)} aria-label={`Remove what ${item.authorName} wrote`} className="p-2 rounded-lg text-red-600 hover:bg-red-50">
                <Trash2 className="w-4 h-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {pages > 1 && (
        <div className="flex items-center justify-center gap-4 text-sm text-slate-600">
          <button onClick={() => setPage(page - 1)} disabled={page === 1} className="font-semibold hover:underline disabled:opacity-40">Newer</button>
          Page {page} of {pages}
          <button onClick={() => setPage(page + 1)} disabled={page === pages} className="font-semibold hover:underline disabled:opacity-40">Older</button>
        </div>
      )}

      <ConfirmationModal
        isOpen={Boolean(removing)}
        onClose={() => setRemoving(null)}
        onConfirm={remove}
        title={kind === "reviews" ? "Remove this review?" : "Remove this post?"}
        message={
          kind === "reviews"
            ? "The comment and its stars are removed, and the course rating changes. This cannot be undone."
            : removing?.isReply
              ? "The reply is removed. This cannot be undone."
              : "The question is removed together with its replies. This cannot be undone."
        }
        confirmText="Remove"
        isDanger
      />
    </div>
  );
};

export default Moderation;
