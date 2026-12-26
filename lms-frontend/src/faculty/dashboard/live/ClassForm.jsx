import { useState } from "react";
import Modal from "../../../components/common/Modal";
import liveApi from "../../../utils/liveApi";
import { toDateTimeInput } from "../../../utils/formatTime";

const input = "w-full px-3.5 py-2 text-sm rounded-xl border border-gray-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500";
const label = "block text-sm font-semibold text-gray-800 mb-1";

/** Weekly dates at the same time of day, also when the clocks change in between */
const weekly = (start, weeks) =>
  Array.from({ length: weeks }, (_, index) => {
    const date = new Date(start);
    date.setDate(date.getDate() + 7 * index);
    return date.toISOString();
  });

/**
 * Plan a live class, or with `item` change one.
 * @param {Array} courses - to choose from for a new class
 */
const ClassForm = ({ courses, item, onSaved, onClose }) => {
  const [form, setForm] = useState(() => ({
    courseId: courses?.[0]?.id,
    title: item?.title || "",
    description: item?.description || "",
    start: item ? toDateTimeInput(item.startsAt) : "",
    minutes: item ? Math.round((new Date(item.endsAt) - new Date(item.startsAt)) / 60000) : 60,
    joinUrl: item?.joinUrl || "",
    recordingUrl: item?.recordingUrl || "",
  }));
  const [weeks, setWeeks] = useState(1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = (name) => (event) => setForm({ ...form, [name]: event.target.value });

  const handleSubmit = async (event) => {
    event.preventDefault();
    const about = {
      title: form.title.trim(), description: form.description.trim() || null, joinUrl: form.joinUrl.trim(), durationMinutes: Number(form.minutes),
    };
    try {
      setSaving(true);
      setError("");
      if (item) {
        const moved = form.start !== toDateTimeInput(item.startsAt);
        await liveApi.update(item.id, {
          ...about, recordingUrl: form.recordingUrl.trim() || null, ...(moved && { startsAt: new Date(form.start).toISOString() }),
        });
      } else {
        await liveApi.create(form.courseId, { ...about, starts: weekly(form.start, Number(weeks)) });
      }
      onSaved();
    } catch (err) {
      setError(err?.message || "The class could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={item ? "Change the class" : "Plan a live class"} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-5">
        {!item && (
          <div>
            <label htmlFor="class-course" className={label}>Course</label>
            <select id="class-course" value={form.courseId} onChange={set("courseId")} className={input}>
              {courses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}
            </select>
          </div>
        )}
        <div>
          <label htmlFor="class-title" className={label}>Title</label>
          <input id="class-title" required maxLength={200} value={form.title} onChange={set("title")} className={input} />
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="class-start" className={label}>Starts</label>
            <input id="class-start" type="datetime-local" required value={form.start} onChange={set("start")} className={input} />
          </div>
          <div>
            <label htmlFor="class-minutes" className={label}>Length in minutes</label>
            <input id="class-minutes" type="number" required min={5} max={600} step={5} value={form.minutes} onChange={set("minutes")} className={input} />
          </div>
        </div>
        {!item && (
          <div>
            <label htmlFor="class-weeks" className={label}>Repeat</label>
            <select id="class-weeks" value={weeks} onChange={(event) => setWeeks(event.target.value)} className={input}>
              <option value={1}>Only once</option>
              {[2, 4, 6, 8, 10, 12, 16, 20, 30].map((count) => <option key={count} value={count}>Every week, {count} times</option>)}
            </select>
          </div>
        )}
        <div>
          <label htmlFor="class-link" className={label}>Meeting link</label>
          <input id="class-link" type="url" required maxLength={1000} placeholder="https://meet.google.com/... or https://zoom.us/j/..." value={form.joinUrl} onChange={set("joinUrl")} className={input} />
          <p className="text-xs text-gray-500 mt-1">Create the meeting in Zoom, Google Meet or Teams, and paste its link here.</p>
        </div>
        <div>
          <label htmlFor="class-description" className={label}>Description (optional)</label>
          <textarea id="class-description" rows={3} maxLength={5000} value={form.description} onChange={set("description")} className={input} />
        </div>
        {item && (
          <div>
            <label htmlFor="class-recording" className={label}>Link to the recording (optional)</label>
            <input id="class-recording" type="url" maxLength={1000} placeholder="https://" value={form.recordingUrl} onChange={set("recordingUrl")} className={input} />
          </div>
        )}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-3">
          <button type="button" onClick={onClose} className="px-5 py-2.5 rounded-xl text-sm font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200">Close</button>
          <button type="submit" disabled={saving} className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60">
            {saving ? "Saving..." : item ? "Save changes" : "Plan the class"}
          </button>
        </div>
      </form>
    </Modal>
  );
};

export default ClassForm;
