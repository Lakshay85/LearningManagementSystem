import { useCallback, useEffect, useState } from "react";
import ConfirmationModal from "../../../components/common/ConfirmationModal";
import { Button, Card, Notice, Spinner } from "../../../components/ui";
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
    <Card title="Parents" description="A linked parent sees your courses, progress, learning time, grades with feedback, attendance and calendar. They cannot read your questions, your homework or your chats with the AI tutor.">
      {error && <Notice className="mb-4">{error}</Notice>}
      {!data && !error && <Spinner />}
      {data && (
        <>
          {data.parents.length > 0 && (
            <ul className="mb-5 divide-y divide-line border-y border-line">
              {data.parents.map((parent) => (
                <li key={parent.id} className="py-3 flex items-center justify-between gap-4">
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-slate-900 truncate">{parent.name}</span>
                    <span className="block text-xs text-slate-500 truncate">{parent.email}, since {formatDateTime(parent.since)}</span>
                  </span>
                  <button onClick={() => setRemoving(parent)} className="btn btn-danger-quiet btn-sm shrink-0">Remove</button>
                </li>
              ))}
            </ul>
          )}
          {data.invite ? (
            <div className="p-5 rounded-xl border border-line bg-sunken">
              <p className="text-sm text-slate-700">Give this code to your parent. It works once, until {formatDateTime(data.invite.expiresAt)}.</p>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-[0.12em]">{data.invite.code}</p>
              <p className="text-sm text-slate-600 mt-3">
                They create a parent account at <span className="font-semibold">{window.location.origin}/parent/signup</span> and enter it there.
              </p>
              <Button size="sm" className="mt-4" onClick={() => run(familyApi.createCode)}>Make a new code</Button>
            </div>
          ) : (
            <Button variant="primary" onClick={() => run(familyApi.createCode)}>{data.parents.length ? "Add another parent" : "Add a parent"}</Button>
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
    </Card>
  );
};

export default ParentSettings;
