import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import QuestionThread from "../../components/discussion/QuestionThread";
import { Tabs } from "../../components/ui";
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
    <div className="max-w-3xl">
      <h1 className="text-2xl font-bold text-slate-900">Questions</h1>
      <p className="text-sm text-slate-500 mt-1 mb-6">What students ask under your lessons.</p>
      <Tabs
        label="Questions"
        className="mb-6"
        value={tab}
        onChange={(id) => setUnanswered(id === "waiting")}
        tabs={[{ id: "waiting", label: "Waiting for you", count: data?.unanswered }, { id: "all", label: "All questions" }]}
      />

      {error && <p role="alert" className="text-sm text-red-700 mb-4">{error}</p>}
      {!data && !error && <Loader2 aria-label="Loading questions" className="w-8 h-8 text-brand-600 animate-spin mx-auto my-12" />}
      {data?.questions.length === 0 && (
        <p className="text-sm text-slate-500 text-center py-16">
          {unanswered ? "You have answered everything." : "No one has asked a question yet."}
        </p>
      )}
      <ul className="space-y-4">
        {data?.questions.map((question) => (
          <li key={question.id} className="card p-6">
            <p className="text-[0.8125rem] text-slate-500 mb-3">{question.courseTitle}, {question.lessonTitle}</p>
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
        <button onClick={loadMore} className="mt-6 text-sm font-semibold text-brand-800 hover:underline">Show older questions</button>
      )}
    </div>
  );
};

export default QuestionInbox;
