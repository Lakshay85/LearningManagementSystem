import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import discussionApi from "../../utils/discussionApi";
import QuestionThread, { PostForm } from "./QuestionThread";

/** Questions and answers about one lesson */
const LessonQuestions = ({ contentId }) => {
  const [data, setData] = useState(null);
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");

  const load = useCallback(
    () =>
      discussionApi
        .list(contentId)
        .then((result) => {
          setData(result);
          setPage(1);
          setError("");
        })
        .catch((err) => setError(err?.message || "The questions could not be loaded.")),
    [contentId]
  );

  useEffect(() => {
    load();
  }, [load]);

  const loadMore = async () => {
    try {
      const next = await discussionApi.list(contentId, page + 1);
      setData((current) => ({ ...next, questions: [...current.questions, ...next.questions] }));
      setPage(page + 1);
    } catch (err) {
      setError(err?.message || "More questions could not be loaded.");
    }
  };

  return (
    <div className="p-4 space-y-5">
      <PostForm
        label="Ask a question about this lesson"
        placeholder="Ask your teacher and classmates about this lesson"
        sendLabel="Ask"
        onSend={async (body) => {
          const question = await discussionApi.write(contentId, body);
          setData((current) => ({ ...current, questions: [question, ...(current?.questions || [])] }));
        }}
      />
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {!data && !error && <Loader2 aria-label="Loading questions" className="w-6 h-6 text-brand-600 animate-spin mx-auto" />}
      {data?.questions.length === 0 && <p className="text-sm text-slate-500">No questions yet.</p>}
      {data?.questions.map((question) => (
        <div key={question.id} className="border-t border-slate-100 pt-4">
          <QuestionThread
            question={question}
            contentId={contentId}
            onRefresh={load}
            onChange={(changed) =>
              setData((current) => ({
                ...current,
                questions: current.questions.map((item) => (item.id === changed.id ? changed : item)),
              }))
            }
          />
        </div>
      ))}
      {data?.hasMore && (
        <button onClick={loadMore} className="text-sm font-semibold text-brand-700 hover:underline">Show older questions</button>
      )}
    </div>
  );
};

export default LessonQuestions;
