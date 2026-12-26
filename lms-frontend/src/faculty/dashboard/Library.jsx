import { useCallback, useEffect, useRef, useState } from "react";
import { EyeOff, FileText, FolderOpen, Globe, Pencil, Play, Search, SquareArrowOutUpRight, Trash2, Upload, Video } from "lucide-react";
import ConfirmationModal from "../../components/common/ConfirmationModal";
import CustomSelect from "../../components/common/CustomSelect";
import Modal from "../../components/common/Modal";
import { Badge, Button, EmptyState, Field, Notice, PageHeader, Spinner } from "../../components/ui";
import { DataTable, Pager, RowMenu, Td } from "../../components/ui/DataTable";
import { toast } from "../../components/ui/toast";
import facultyApi from "../../utils/facultyApi";
import { formatFileSize, formatTimestamp } from "../../utils/formatTime";

const TYPES = [["", "All files"], ["video", "Videos"], ["pdf", "PDF"], ["word", "Word"], ["excel", "Excel"], ["powerpoint", "PowerPoint"]];
const SHARING = [["", "Shared or not"], ["public", "Open to everyone"], ["private", "Only in courses"], ["unlisted", "With the link"]];
const ORDER = [["newest", "Newest first"], ["oldest", "Oldest first"], ["title", "By title"], ["size-desc", "Largest first"], ["popular", "Most watched"]];
const CATEGORIES = [["lecture", "Lecture"], ["tutorial", "Tutorial"], ["lab", "Lab session"], ["seminar", "Seminar"], ["workshop", "Workshop"], ["other", "Other"]];
const toOptions = (pairs) => pairs.map(([value, label]) => ({ value, label }));
const PAGE_SIZE = 12;

const Sharing = ({ item }) => {
  if (item.status === "processing") return <Badge tone="warning">Processing</Badge>;
  if (item.status === "failed") return <Badge tone="bad">Failed</Badge>;
  return <Badge tone={item.visibility === "public" ? "good" : "neutral"}>{(SHARING.find(([value]) => value === item.visibility) || SHARING[2])[1]}</Badge>;
};

const EditVideo = ({ video, onClose, onSaved }) => {
  const [form, setForm] = useState({ title: video.title, description: video.description || "", category: video.category || "other", visibility: video.visibility });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = (event) => setForm({ ...form, [event.target.name]: event.target.value });

  const handleSubmit = async (event) => {
    event.preventDefault();
    try {
      setSaving(true);
      setError("");
      await facultyApi.updateVideo(video.id, { ...form, title: form.title.trim() });
      onSaved();
    } catch (err) {
      setError(err?.message || "The changes could not be saved.");
      setSaving(false);
    }
  };

  return (
    <Modal title="Edit video" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <Field id="video-title" name="title" label="Title" required maxLength={200} pattern=".*\S.*" value={form.title} onChange={set} />
        <Field id="video-description" label="Description" optional><textarea id="video-description" name="description" rows={4} maxLength={2000} value={form.description} onChange={set} className="input" /></Field>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field id="video-category" label="Kind"><CustomSelect id="video-category" name="category" value={form.category} onChange={set} options={toOptions(CATEGORIES)} /></Field>
          <Field id="video-visibility" label="Who can see it"><CustomSelect id="video-visibility" name="visibility" value={form.visibility} onChange={set} options={toOptions(SHARING.slice(1))} /></Field>
        </div>
        {error && <Notice>{error}</Notice>}
        <div className="flex justify-end gap-2 pt-2"><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" loading={saving}>Save</Button></div>
      </form>
    </Modal>
  );
};

/** All videos and documents of a teacher in one list */
const Library = ({ setActiveTab }) => {
  const [filters, setFilters] = useState({ fileType: "", visibility: "", sortBy: "newest", search: "", page: 1 });
  const [typed, setTyped] = useState("");
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [playing, setPlaying] = useState(null);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const latest = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => setFilters((current) => (current.search === typed.trim() ? current : { ...current, search: typed.trim(), page: 1 })), 350);
    return () => clearTimeout(timer);
  }, [typed]);

  const load = useCallback(() => {
    const request = ++latest.current; // a slow answer to an old search must not replace a newer one
    const params = Object.fromEntries(Object.entries({ ...filters, limit: PAGE_SIZE }).filter(([, value]) => value !== ""));
    return facultyApi
      .getAllContent(params)
      .then((answer) => {
        if (request !== latest.current) return;
        setResult(answer);
        setError("");
      })
      .catch((err) => request === latest.current && setError(err?.message || "Your files could not be loaded."));
  }, [filters]);
  useEffect(() => {
    load();
  }, [load]);

  const choose = (name) => (event) => setFilters({ ...filters, [name]: event.target.value, page: 1 });
  const open = (item) => (item.type === "video" ? setPlaying(item) : window.open(facultyApi.getDocumentDownloadUrl(item.documentId), "_blank", "noopener"));

  const run = async (request, message) => {
    try {
      await request();
      toast.success(message);
    } catch (err) {
      toast.error(err?.message || "That did not work. Please try again.");
    }
    load();
  };
  const share = (item, visibility) =>
    run(
      () => (item.type === "video" ? facultyApi.updateVideoVisibility(item.id, visibility) : facultyApi.updateDocument(item.documentId, { visibility })),
      visibility === "public" ? `${item.title} is open to everyone` : `${item.title} is only in your courses now`
    );

  const files = result?.data || [];
  const filtered = filters.search || filters.fileType || filters.visibility;

  return (
    <>
      <PageHeader title="Library" description="Your videos and documents. Documents are added inside a course.">
        <Button variant="primary" icon={Upload} onClick={() => setActiveTab("upload")}>Upload a video</Button>
      </PageHeader>
      <div className="card overflow-hidden">
        <div className="flex flex-wrap gap-2.5 p-3.5 border-b border-line">
          <div className="relative flex-1 min-w-56">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" aria-hidden="true" />
            <input type="search" aria-label="Search your files" placeholder="Search your files" value={typed} onChange={(event) => setTyped(event.target.value)} className="input pl-9" />
          </div>
          <CustomSelect aria-label="Type" value={filters.fileType} onChange={choose("fileType")} options={toOptions(TYPES)} className="w-36" />
          <CustomSelect aria-label="Sharing" value={filters.visibility} onChange={choose("visibility")} options={toOptions(SHARING)} className="w-44" />
          <CustomSelect aria-label="Order" value={filters.sortBy} onChange={choose("sortBy")} options={toOptions(ORDER)} className="w-40" />
        </div>
        {error && <div className="p-5"><Notice action={<button onClick={load} className="font-semibold underline">Try again</button>}>{error}</Notice></div>}
        {!result && !error && <Spinner label="Loading your files" />}
        {result && files.length === 0 && (
          <EmptyState icon={FolderOpen} title={filtered ? "No file matches" : "No files yet"} description={filtered ? "Try another word or filter." : "Upload a video to start, or add documents to a course."}>
            {!filtered && <Button variant="primary" icon={Upload} onClick={() => setActiveTab("upload")}>Upload a video</Button>}
          </EmptyState>
        )}
        {files.length > 0 && (
          <>
            <DataTable label="Your files" columns={[{ title: "File" }, { title: "Sharing", hide: "sm" }, { title: "Views", right: true, hide: "md" }, { title: "Size", right: true, hide: "lg" }, { title: "Added", right: true, hide: "md" }, { title: "" }]}>
              {files.map((item) => {
                const isVideo = item.type === "video";
                const Icon = isVideo ? Video : FileText;
                return (
                  <tr key={item.id} className="hover:bg-slate-50 transition-colors">
                    <Td>
                      <button onClick={() => open(item)} className="group flex items-center gap-3.5 text-left">
                        <span className={`grid place-items-center w-10 h-10 rounded-lg shrink-0 ${isVideo ? "bg-ink text-white" : "bg-brand-50 text-brand-700"}`}><Icon className="w-4.5 h-4.5" aria-hidden="true" /></span>
                        <span className="min-w-0">
                          <span className="block font-medium text-slate-900 group-hover:text-brand-600">{item.title}</span>
                          <span className="block text-[0.8125rem] text-slate-500 break-all">{isVideo && item.duration ? `${formatTimestamp(item.duration)}, ` : ""}{item.originalFilename}</span>
                        </span>
                      </button>
                    </Td>
                    <Td hide="sm"><Sharing item={item} /></Td>
                    <Td right hide="md">{isVideo ? (item.viewCount || 0).toLocaleString() : ""}</Td>
                    <Td right hide="lg">{formatFileSize(item.fileSize)}</Td>
                    <Td right hide="md">{new Date(item.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}</Td>
                    <Td right>
                      <RowMenu
                        label={`Actions for ${item.title}`}
                        items={[
                          isVideo ? { label: "Play", icon: Play, onSelect: () => open(item) } : { label: "Open", icon: SquareArrowOutUpRight, onSelect: () => open(item) },
                          ...(isVideo ? [{ label: "Edit", icon: Pencil, onSelect: () => setEditing(item) }] : []),
                          item.visibility === "public"
                            ? { label: "Only in courses", icon: EyeOff, onSelect: () => share(item, "private") }
                            : { label: "Open to everyone", icon: Globe, onSelect: () => share(item, "public") },
                          ...(isVideo ? [{ label: "Delete", icon: Trash2, danger: true, onSelect: () => setDeleting(item) }] : []),
                        ]}
                      />
                    </Td>
                  </tr>
                );
              })}
            </DataTable>
            <Pager page={filters.page} pages={result.totalPages} total={result.total} noun={result.total === 1 ? "file" : "files"} onPage={(page) => setFilters({ ...filters, page })} />
          </>
        )}
      </div>

      {playing && <Modal title={playing.title} onClose={() => setPlaying(null)} wide><video src={facultyApi.getVideoStreamUrl(playing.id)} controls autoPlay className="w-full max-h-[70vh] rounded-lg bg-black" /></Modal>}
      {editing && (
        <EditVideo
          video={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            toast.success("The video was saved");
            load();
          }}
        />
      )}
      <ConfirmationModal
        isOpen={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          run(() => facultyApi.deleteVideo(deleting.id), `${deleting.title} was deleted`);
          setDeleting(null);
        }}
        title="Delete this video?"
        message={`${deleting?.title} is also removed from the lessons that use it. This cannot be undone.`}
        confirmText="Delete"
        isDanger
      />
    </>
  );
};

export default Library;
