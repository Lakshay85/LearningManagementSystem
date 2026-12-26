import { useEffect, useState } from "react";
import Modal from "../../../components/common/Modal";
import liveApi from "../../../utils/liveApi";
import { formatClock, formatDateTime } from "../../../utils/formatTime";

const button = "px-4 py-2 rounded-xl text-sm font-semibold";

const People = ({ title, people }) => (
  <div>
    <h3 className="text-sm font-semibold text-slate-900 mb-2">{title} ({people.length})</h3>
    <ul className="text-sm text-slate-700 space-y-1">
      {people.map((person) => <li key={person.id}>{person.name}{person.joinedAt && <span className="text-slate-500"> at {formatClock(person.joinedAt)}</span>}</li>)}
    </ul>
  </div>
);

/** One class for its teacher: open, change or cancel it, and who came */
const ClassDetails = ({ item, onEdit, onChanged, onClose }) => {
  const [attendance, setAttendance] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const [now] = useState(() => new Date());
  const hasStarted = new Date(item.startsAt) <= now;
  const isOver = new Date(item.endsAt) < now;

  useEffect(() => {
    if (hasStarted && !item.isCancelled) liveApi.attendance(item.id).then(setAttendance).catch(() => {});
  }, [item, hasStarted]);

  const cancel = async (following) => {
    try {
      await liveApi.cancel(item.id, following);
      onChanged();
    } catch (err) {
      setConfirming(false);
      setError(err?.message || "The class could not be cancelled.");
    }
  };

  return (
    <Modal title={item.title} onClose={onClose}>
      <p className="text-sm text-slate-600">{formatDateTime(item.startsAt)} to {formatClock(item.endsAt)}, {item.courseTitle}</p>
      {item.description && <p className="text-sm text-slate-800 mt-3 whitespace-pre-wrap break-words">{item.description}</p>}
      {error && <p role="alert" className="text-sm text-red-700 mt-3">{error}</p>}
      {item.isCancelled ? (
        <p className="text-sm font-semibold text-red-700 mt-4">This class was cancelled.</p>
      ) : (
        <div className="flex flex-wrap items-center gap-3 mt-5">
          {!isOver && <a href={item.joinUrl} target="_blank" rel="noreferrer" className={`${button} text-white bg-brand-700 hover:bg-brand-800`}>Open the meeting</a>}
          <button onClick={onEdit} className={`${button} text-brand-800 bg-brand-50 hover:bg-brand-100`}>{isOver && !item.recordingUrl ? "Add the recording" : "Change"}</button>
          {!isOver && !confirming && <button onClick={() => setConfirming(true)} className={`${button} text-red-700 hover:bg-red-50`}>Cancel the class</button>}
        </div>
      )}
      {confirming && (
        <div className="mt-4 p-4 rounded-2xl bg-red-50 text-sm text-red-900">
          <p>Students are told that the class is cancelled. This cannot be undone.</p>
          <div className="flex flex-wrap gap-3 mt-3">
            <button onClick={() => cancel(false)} className={`${button} text-white bg-red-700 hover:bg-red-800`}>{item.isSeries ? "Cancel only this one" : "Yes, cancel it"}</button>
            {item.isSeries && <button onClick={() => cancel(true)} className={`${button} text-white bg-red-700 hover:bg-red-800`}>This and all later ones</button>}
            <button onClick={() => setConfirming(false)} className={`${button} text-slate-800 bg-surface`}>Keep it</button>
          </div>
        </div>
      )}
      {attendance && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 mt-6 pt-6 border-t border-slate-100">
          <People title="Joined" people={attendance.joined} />
          <People title="Not joined" people={attendance.missing} />
          <p className="sm:col-span-2 text-[0.8125rem] text-slate-500">Counts students who opened the meeting from here. Whoever used the link directly is not included.</p>
        </div>
      )}
    </Modal>
  );
};

export default ClassDetails;
