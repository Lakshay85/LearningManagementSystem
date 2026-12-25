import { useState } from "react";
import { Loader2 } from "lucide-react";
import FileList, { FilePicker } from "../../../components/common/FileList";
import Modal from "../../../components/common/Modal";
import assignmentApi from "../../../utils/assignmentApi";
import { fromDateTimeInput, toDateTimeInput } from "../../../utils/formatTime";

const input = "w-full px-3.5 py-2 text-sm rounded-xl border border-gray-300 focus:outline-none focus:ring-2 focus:ring-emerald-500";

/** Create an assignment, or change one. `assignment` needs its files when editing. */
const AssignmentForm = ({ courseId, assignment, onClose, onSaved }) => {
  const [title, setTitle] = useState(assignment?.title || "");
  const [instructions, setInstructions] = useState(assignment?.instructions || "");
  const [dueAt, setDueAt] = useState(toDateTimeInput(assignment?.dueAt));
  const [allowLate, setAllowLate] = useState(assignment?.allowLate ?? true);
  const [maxPoints, setMaxPoints] = useState(String(assignment?.maxPoints ?? 100));
  const [files, setFiles] = useState(assignment?.files || []);
  const [saved, setSaved] = useState(assignment); // set once it exists, so a retry does not create it twice
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const save = async (publish) => {
    try {
      setSaving(true);
      setError("");
      const data = {
        title: title.trim(),
        instructions: instructions.trim() || null,
        dueAt: fromDateTimeInput(dueAt),
        allowLate,
        maxPoints: Number(maxPoints),
      };
      const current = saved
        ? await assignmentApi.update(saved.id, data)
        : await assignmentApi.create({ ...data, courseId });
      setSaved({ ...current, files: saved?.files || [] });

      const removed = (saved?.files || []).filter((file) => !files.includes(file));
      for (const file of removed) await assignmentApi.detach(file.id);
      const added = files.filter((file) => !file.id);
      if (added.length > 0) await assignmentApi.attach(current.id, added);
      if (publish) await assignmentApi.publish(current.id);
      onSaved();
    } catch (err) {
      setError(err?.message || "The assignment could not be saved.");
      setSaving(false);
    }
  };

  const isPublished = Boolean(assignment?.publishedAt);

  return (
    <Modal title={assignment ? "Edit assignment" : "New assignment"} onClose={onClose}>
      <form
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault();
          save(event.nativeEvent.submitter?.value === "publish");
        }}
      >
        <div>
          <label htmlFor="assignment-title" className="block text-sm font-semibold text-gray-800 mb-1">Title</label>
          <input id="assignment-title" required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} className={input} />
        </div>
        <div>
          <label htmlFor="assignment-instructions" className="block text-sm font-semibold text-gray-800 mb-1">Instructions</label>
          <textarea id="assignment-instructions" rows={6} maxLength={20000} value={instructions} onChange={(e) => setInstructions(e.target.value)} className={input} />
        </div>
        <div className="space-y-3">
          <FileList files={files} onRemove={(file) => setFiles(files.filter((item) => item !== file))} />
          <FilePicker id="assignment-files" label="Attach files" disabled={saving} onPick={(picked) => setFiles([...files, ...picked])} />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="assignment-due" className="block text-sm font-semibold text-gray-800 mb-1">Due (optional)</label>
            <input id="assignment-due" type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} className={input} />
          </div>
          <div>
            <label htmlFor="assignment-points" className="block text-sm font-semibold text-gray-800 mb-1">Points</label>
            <input id="assignment-points" type="number" required min={1} max={1000} value={maxPoints} onChange={(e) => setMaxPoints(e.target.value)} className={input} />
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input type="checkbox" checked={allowLate} onChange={() => setAllowLate(!allowLate)} className="size-4 accent-emerald-600" />
          Accept work after the due date, marked as late
        </label>
        {!allowLate && (
          <p className="text-sm text-gray-500 -mt-2">
            Students who miss the date cannot finish the course until you move the date or accept late work.
          </p>
        )}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="flex flex-wrap justify-end gap-3">
          <button type="submit" value="save" disabled={saving} className="px-5 py-2.5 rounded-xl text-sm font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 disabled:opacity-60">
            {isPublished ? "Save changes" : "Save as draft"}
          </button>
          {!isPublished && (
            <button type="submit" value="publish" disabled={saving} className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60">
              {saving && <Loader2 className="w-4 h-4 animate-spin" />} Publish
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
};

export default AssignmentForm;
