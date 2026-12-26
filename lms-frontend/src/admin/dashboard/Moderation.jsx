import { useCallback, useEffect, useState } from "react";
import { Search, Star, Trash2 } from "lucide-react";
import ConfirmationModal from "../../components/common/ConfirmationModal";
import { Avatar, Badge, EmptyState, IconButton, Notice, PageHeader, Spinner, Tabs } from "../../components/ui";
import { Pager } from "../../components/ui/DataTable";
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

  useEffect(() => {
    const timer = setTimeout(() => {
      if (typed.trim() === search) return;
      setPage(1);
      setSearch(typed.trim());
    }, 350);
    return () => clearTimeout(timer);
  }, [typed, search]);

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
    <>
      <PageHeader title="Comments and reviews" description="What students and teachers wrote, newest first. Removals are recorded in the audit log." />
      <Tabs
        label="Kind"
        className="mb-5"
        tabs={KINDS}
        value={kind}
        onChange={(id) => {
          setPage(1);
          setKind(id);
        }}
      />
      <div className="card overflow-hidden">
        <div className="p-3.5 border-b border-line">
          <div className="relative max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" aria-hidden="true" />
            <input type="search" aria-label="Search text, email or course" placeholder="Search text, email or course" value={typed} onChange={(event) => setTyped(event.target.value)} className="input pl-9" />
          </div>
        </div>
        {error && <div className="p-5"><Notice>{error}</Notice></div>}
        {!data && !error && <Spinner />}
        {data?.items.length === 0 && <EmptyState title="Nothing found" description={search ? "Try another word." : "Nobody has written anything yet."} />}
        {data?.items.length > 0 && (
          <>
            <ul className="divide-y divide-line">
              {data.items.map((item) => (
                <li key={item.id} className="flex items-start gap-3.5 px-5 py-4">
                  <Avatar user={{ name: item.authorName }} size={34} />
                  <div className="flex-1 min-w-0 text-sm">
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="font-semibold text-slate-900">{item.authorName}</span>{item.isReply && <Badge>Reply</Badge>}{item.rating && <span className="inline-flex items-center gap-1 font-medium"><Star className="w-4 h-4 text-amber-500 fill-current" aria-hidden="true" /> {item.rating} of 5</span>}</p>
                    <p className="text-[0.8125rem] text-slate-500">{item.authorEmail}, {item.courseTitle}, {formatDateTime(item.createdAt)}</p>
                    <p className="mt-2 text-slate-800 whitespace-pre-wrap break-words">{item.text || "Stars only, without a comment"}</p>
                  </div>
                  <IconButton label={`Remove what ${item.authorName} wrote`} icon={Trash2} onClick={() => setRemoving(item)} />
                </li>
              ))}
            </ul>
            <Pager page={page} pages={pages} total={data.total} noun={data.total === 1 ? "entry" : "entries"} onPage={setPage} />
          </>
        )}
      </div>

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
    </>
  );
};

export default Moderation;
