import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import ConfirmationModal from "../../../components/common/ConfirmationModal";
import familyApi from "../../../utils/familyApi";
import { formatDateTime } from "../../../utils/formatTime";

/** The student decides which parents can follow along */
const ParentSettings = () => {
  const [data, setData] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(
    () => familyApi.parents().then(setData).catch((err) => setError(err?.message || "This could not be loaded.")),
    []
  );
  useEffect(() => {
    load();
  }, [load]);

  const run = async (request) => {
    try {
      setError("");
      await request();
    } catch (err) {
      setError(err?.message || "That did not work. Please try again.");
    }
    load();
  };

  return (
    <section className="bg-white rounded-3xl p-8 shadow-sm border border-slate-100 max-w-2xl">
      <h2 className="text-xl font-bold text-slate-900">Parents</h2>
      <p className="text-sm text-slate-600 mt-1">
        A linked parent sees your courses, progress, learning time, grades with feedback, attendance and calendar. They cannot read your
        questions, your homework or your chats with the AI tutor.
      </p>
      {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
      {!data && !error && <Loader2 aria-label="Loading" className="w-6 h-6 text-slate-400 animate-spin mt-6" />}
      {data && (
        <>
          {data.parents.length > 0 && (
            <ul className="mt-6 divide-y divide-slate-100 border-y border-slate-100">
              {data.parents.map((parent) => (
                <li key={parent.id} className="py-3 flex items-center justify-between gap-4">
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-slate-900 truncate">{parent.name}</span>
                    <span className="block text-xs text-slate-500 truncate">{parent.email}, since {formatDateTime(parent.since)}</span>
                  </span>
                  <button onClick={() => setRemoving(parent)} className="text-sm font-semibold text-red-700 hover:underline shrink-0">Remove</button>
                </li>
              ))}
            </ul>
          )}
          {data.invite ? (
            <div className="mt-6 p-5 rounded-2xl bg-indigo-50">
              <p className="text-sm text-slate-700">Give this code to your parent. It works once, until {formatDateTime(data.invite.expiresAt)}.</p>
              <p className="text-3xl font-bold tracking-widest text-indigo-900 mt-2">{data.invite.code}</p>
              <p className="text-xs text-slate-600 mt-3">
                They create a parent account at <span className="font-semibold">{window.location.origin}/parent/signup</span> and enter it there.
              </p>
              <button onClick={() => run(familyApi.createCode)} className="text-sm font-semibold text-indigo-700 hover:underline mt-3">Make a new code</button>
            </div>
          ) : (
            <button onClick={() => run(familyApi.createCode)} className="mt-6 px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700">
              {data.parents.length ? "Add another parent" : "Add a parent"}
            </button>
          )}
        </>
      )}
      <ConfirmationModal
        isOpen={Boolean(removing)}
        onClose={() => setRemoving(null)}
        onConfirm={() => {
          run(() => familyApi.unlink(removing.id));
          setRemoving(null);
        }}
        title="Remove this parent?"
        message={`${removing?.name} can no longer see your progress, and is told about it.`}
        confirmText="Remove"
        isDanger
      />
    </section>
  );
};

export default ParentSettings;
