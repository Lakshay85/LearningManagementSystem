import { useCallback, useEffect, useState } from "react";
import { FileText, Loader2, Type, Video } from "lucide-react";
import ConfirmationModal from "../../../components/common/ConfirmationModal";
import facultyApi from "../../../utils/facultyApi";
import studyApi from "../../../utils/studyApi";
import { formatTimestamp } from "../../../utils/formatTime";
import MaterialEditor from "./MaterialEditor";

const POLL_MS = 4000;
const ICONS = { video: Video, document: FileText, text: Type };
const isActive = (job) => Boolean(job) && job.state !== "failed";
const link = "text-sm font-semibold text-emerald-800 hover:underline disabled:opacity-50";

/** How far a background job is, in words */
const JobState = ({ job, doing }) => {
  if (job.state === "failed") return <span className="text-sm text-red-700">{job.message}</span>;
  const time = job.resumesAt && new Date(job.resumesAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return (
    <span className="text-sm text-gray-600">
      <span className="inline-flex items-center gap-2">
        {job.state !== "waiting" && <Loader2 className="w-4 h-4 animate-spin text-emerald-700" aria-hidden="true" />}
        {job.state === "queued" && "Starts in a moment"}
        {job.state === "running" && `${doing}${job.progress > 0 ? ` ${job.progress}%` : "..."}`}
        {job.state === "waiting" && `Paused at ${job.progress}%, goes on at ${time}`}
      </span>
      {job.state === "waiting" && job.message && <span className="block text-xs text-gray-500 mt-0.5">{job.message}</span>}
    </span>
  );
};

const LessonRow = ({ lesson, busy, onRead, onMake, onReview }) => {
  const Icon = ICONS[lesson.type];
  const isVideo = lesson.type === "video";
  const { reading, making, material } = lesson;

  return (
    <li className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 grid md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)] gap-4 items-start">
      <div className="flex gap-3 min-w-0">
        <Icon className="w-5 h-5 text-gray-400 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="min-w-0">
          <p className="font-semibold text-gray-900 truncate">{lesson.title}</p>
          <p className="text-xs text-gray-500 mt-0.5">
            {lesson.section}
            {lesson.durationSeconds ? `, ${formatTimestamp(lesson.durationSeconds)}` : ""}
          </p>
        </div>
      </div>

      <div className="space-y-1">
        <p className="text-xs font-semibold text-gray-500">{isVideo ? "Transcript" : "AI tutor"}</p>
        {reading && <div><JobState job={reading} doing={isVideo && !lesson.isRead ? "Listening" : "Reading"} /></div>}
        {!reading && <p className="text-sm text-gray-800">{lesson.isRead ? (isVideo ? "Ready" : "Knows this lesson") : lesson.canRead ? "Not yet" : "The file was removed"}</p>}
        {lesson.canRead && !isActive(reading) && (
          <button onClick={() => onRead(lesson)} disabled={busy} className={link}>
            {reading ? "Try again" : isVideo ? (lesson.isRead ? "Create again" : "Create transcript") : lesson.isRead ? "Read again" : "Read this lesson"}
          </button>
        )}
      </div>

      <div className="space-y-1">
        <p className="text-xs font-semibold text-gray-500">Summary and flashcards</p>
        {making && <div><JobState job={making} doing="Writing" /></div>}
        {!making && <p className="text-sm text-gray-800">{material ? `${material.isPublished ? "Published" : "Draft"}, ${material.cards} cards` : "None"}</p>}
        <div className="flex flex-wrap gap-x-4">
          {material && !isActive(making) && <button onClick={() => onReview(lesson)} className={link}>{material.isPublished ? "Edit" : "Check and publish"}</button>}
          {lesson.isRead && !isActive(making) && (
            <button onClick={() => onMake(lesson)} disabled={busy} className={link}>{material ? "Write again" : making ? "Try again" : "Write with AI"}</button>
          )}
        </div>
      </div>
    </li>
  );
};

/** Which lessons the AI knows, and their transcripts, summaries and flashcards, one course at a time */
const AiLessons = () => {
  const [courses, setCourses] = useState(null);
  const [courseId, setCourseId] = useState("");
  const [lists, setLists] = useState({}); // per course, so a slow answer never shows up under another one
  const [editing, setEditing] = useState(null);
  const [asking, setAsking] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lessons = lists[courseId];

  useEffect(() => {
    facultyApi
      .getMyCourses()
      .then((list) => {
        setCourses(list);
        if (list.length > 0) setCourseId(list[0].id);
      })
      .catch((err) => setError(err?.message || "Your courses could not be loaded."));
  }, []);

  const load = useCallback(() => {
    if (!courseId) return Promise.resolve();
    return studyApi
      .aiLessons(courseId)
      .then((list) => setLists((current) => ({ ...current, [courseId]: list })))
      .catch((err) => setError(err?.message || "The lessons could not be loaded."));
  }, [courseId]);

  useEffect(() => {
    load();
  }, [load]);

  const isWorking = Boolean(lessons?.some((lesson) => isActive(lesson.reading) || isActive(lesson.making)));
  useEffect(() => {
    if (!isWorking || editing) return undefined;
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [isWorking, editing, load]);

  const run = async (request) => {
    try {
      setBusy(true);
      setError("");
      await request();
    } catch (err) {
      setError(err?.message || "That did not work. Please try again.");
    } finally {
      setBusy(false);
      load();
    }
  };

  if (editing) {
    return (
      <MaterialEditor
        lesson={editing}
        onBack={() => {
          setEditing(null);
          load();
        }}
      />
    );
  }

  const read = (lesson) => {
    if (lesson.type === "video" && lesson.isRead && !lesson.reading) {
      setAsking({
        title: "Create the transcript again?",
        message: `The transcript of ${lesson.title} is removed, and the video is transcribed once more.`,
        run: () => studyApi.read(lesson.contentId, true),
      });
    } else run(() => studyApi.read(lesson.contentId));
  };
  const make = (lesson) => {
    if (lesson.material) {
      setAsking({
        title: "Write new study material?",
        message: `The summary and cards of ${lesson.title} are replaced by a new draft. Students lose their progress on these cards.`,
        run: () => studyApi.makeMaterial(lesson.contentId),
      });
    } else run(() => studyApi.makeMaterial(lesson.contentId));
  };

  return (
    <div className="max-w-5xl mx-auto">
      <h1 className="text-2xl font-bold text-gray-900">AI Study Tools</h1>
      <p className="text-sm text-gray-500 mt-1 mb-6">
        New lessons are read by the AI tutor on their own. Summaries and flashcards are written when you ask for them, and students see them once you publish them.
      </p>
      {courses?.length === 0 && <p className="text-sm text-gray-500 text-center py-16">Create a course first.</p>}
      {courses?.length > 0 && (
        <div className="mb-6">
          <label htmlFor="ai-course" className="text-sm font-semibold text-gray-700 mr-3">Course</label>
          <select id="ai-course" value={courseId} onChange={(event) => setCourseId(event.target.value)} className="px-3.5 py-2 text-sm rounded-xl border border-gray-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
            {courses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}
          </select>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-red-700 mb-4">{error}</p>}
      {courseId && !lessons && !error && <Loader2 aria-label="Loading" className="w-8 h-8 text-emerald-600 animate-spin mx-auto my-16" />}
      {lessons?.length === 0 && <p className="text-sm text-gray-500 text-center py-16">This course has no videos, documents or texts yet.</p>}
      <ul className="space-y-3">
        {(lessons || []).map((lesson) => (
          <LessonRow key={lesson.contentId} lesson={lesson} busy={busy} onRead={read} onMake={make} onReview={setEditing} />
        ))}
      </ul>
      <ConfirmationModal
        isOpen={Boolean(asking)}
        onClose={() => setAsking(null)}
        onConfirm={() => {
          run(asking.run);
          setAsking(null);
        }}
        title={asking?.title}
        message={asking?.message}
        confirmText="Yes, replace"
        isDanger
      />
    </div>
  );
};

export default AiLessons;
