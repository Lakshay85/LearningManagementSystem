import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import QuestionThread from "../../components/discussion/QuestionThread";
import discussionApi from "../../utils/discussionApi";

/** Questions students asked in all of the teacher's courses */
const QuestionInbox = () => {
  const [unanswered, setUnanswered] = useState(true);
  // Kept per tab, so a slow answer for one tab never shows up under the other
  const [lists, setLists] = useState({});
  const tab = unanswered ? "waiting" : "all";
  const data = lists[tab];
  const [error, setError] = useState("");

  const load = useCallback(
    () =>
      discussionApi
        .inbox({ unanswered })
        .then((result) => {
          setLists((current) => ({ ...current, [tab]: { ...result, page: 1 } }));
          setError("");
        })
        .catch((err) => setError(err?.message || "The questions could not be loaded.")),
    [unanswered, tab]
  );

  useEffect(() => {
    load();
  }, [load]);

  const loadMore = async () => {
    try {
      const page = data.page + 1;
      const next = await discussionApi.inbox({ unanswered, page });
      setLists((current) => ({ ...current, [tab]: { ...next, page, questions: [...current[tab].questions, ...next.questions] } }));
    } catch (err) {
      setError(err?.message || "More questions could not be loaded.");
    }
  };

  // The question stays in the list after answering, so the teacher can still read or change the reply
  const update = (changed) =>
    setLists((current) => {
      const list = current[tab];
      const isAnswered = (question) => question.replies.some((reply) => reply.isOwn);
      const before = list.questions.find((item) => item.id === changed.id);
      return {
        ...current,
        [tab]: {
          ...list,
          unanswered: list.unanswered - Number(isAnswered(changed)) + Number(isAnswered(before)),
          questions: list.questions.map((item) => (item.id === changed.id ? changed : item)),
        },
      };
    });

  return (
    <div className="max-w-3xl mx-auto">
      <h1 className="text-2xl font-bold text-gray-900">Questions</h1>
      <p className="text-sm text-gray-500 mt-1 mb-6">What students ask under your lessons.</p>
      <div className="inline-flex p-1 rounded-xl bg-gray-200/70 mb-6">
        {[
          { value: true, label: data ? `Waiting for you (${data.unanswered})` : "Waiting for you" },
          { value: false, label: "All questions" },
        ].map((option) => (
          <button
            key={String(option.value)}
            onClick={() => setUnanswered(option.value)}
            aria-pressed={unanswered === option.value}
            className={`px-4 py-1.5 rounded-lg text-sm font-semibold ${unanswered === option.value ? "bg-white text-gray-900 shadow-sm" : "text-gray-600"}`}
          >
            {option.label}
          </button>
        ))}
      </div>

      {error && <p role="alert" className="text-sm text-red-700 mb-4">{error}</p>}
      {!data && !error && <Loader2 aria-label="Loading questions" className="w-8 h-8 text-emerald-600 animate-spin mx-auto my-12" />}
      {data?.questions.length === 0 && (
        <p className="text-sm text-gray-500 text-center py-16">
          {unanswered ? "You have answered everything." : "No one has asked a question yet."}
        </p>
      )}
      <ul className="space-y-4">
        {data?.questions.map((question) => (
          <li key={question.id} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
            <p className="text-xs font-semibold text-emerald-800 mb-3">{question.courseTitle} › {question.lessonTitle}</p>
            <QuestionThread
              question={question}
              contentId={question.contentId}
              onRefresh={load}
              onChange={update}
            />
          </li>
        ))}
      </ul>
      {data?.hasMore && (
        <button onClick={loadMore} className="mt-6 text-sm font-semibold text-emerald-800 hover:underline">Show older questions</button>
      )}
    </div>
  );
};

export default QuestionInbox;
