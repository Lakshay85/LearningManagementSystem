import { useState, useEffect } from "react";
import { Archive, ArrowDown, ArrowLeft, ArrowUp, Check, ClipboardCheck, Eye, Pencil, Plus, Sparkles, Trash2, Users } from "lucide-react";
import { Badge, Button, Card, EmptyState, Field, IconButton, Notice, PageHeader, Spinner } from "../../../components/ui";
import { RowMenu } from "../../../components/ui/DataTable";
import facultyApi from "../../../utils/facultyApi";
import QuestionEditor from "./QuestionEditor";
import QuizAIGenerator from "./QuizAIGenerator";
import QuizPreview from "./QuizPreview";
import ConfirmationModal from "../../../components/common/ConfirmationModal";
import { toast } from "../../../components/ui/toast";

const STATUS = { draft: ["Draft", "neutral"], published: ["Published", "good"], archived: ["Archived", "neutral"] };

export default function QuizBuilder({ quizId, setActiveTab, setViewingQuizId }) {
  const [quiz, setQuiz] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Metadata form
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [passingScore, setPassingScore] = useState(60);
  const [timeLimit, setTimeLimit] = useState("");
  const [maxAttempts, setMaxAttempts] = useState("1");
  const [shuffleQuestions, setShuffleQuestions] = useState(false);
  const [savingMeta, setSavingMeta] = useState(false);

  // Sub-views & modals
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState(null);
  const [isQuestionEditorOpen, setIsQuestionEditorOpen] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [confirmAction, setConfirmAction] = useState(null);

  // Fetch quiz details
  const fetchQuiz = async () => {
    try {
      setLoading(true);
      setError("");
      const res = await facultyApi.getQuiz(quizId);
      const data = res?.data || res;
      setQuiz(data);
      setTitle(data.title || "");
      setDescription(data.description || "");
      setPassingScore(data.passingScore ?? 60);
      setTimeLimit(data.timeLimitMinutes ? String(data.timeLimitMinutes) : "");
      setMaxAttempts(data.maxAttempts ? String(data.maxAttempts) : "");
      setShuffleQuestions(Boolean(data.shuffleQuestions));
    } catch (err) {
      console.error("Error fetching quiz:", err);
      setError("Failed to load quiz. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (quizId) {
      fetchQuiz();
    }
  }, [quizId]);

  if (loading) return <Spinner label="Loading the quiz" />;

  if (error && !quiz) {
    return (
      <div className="card p-8 max-w-xl mx-auto text-center">
        <AlertCircle className="w-12 h-12 text-red-500 mx-auto mb-3" />
        <h3 className="text-base font-bold text-slate-900">{error}</h3>
        <button
          onClick={() => setActiveTab("quizzes")}
          className="btn btn-secondary mt-4"
        >
          Back to quizzes
        </button>
      </div>
    );
  }

  // Switch to preview mode if requested
  if (isPreviewOpen) {
    return <QuizPreview quiz={quiz} onBack={() => setIsPreviewOpen(false)} />;
  }

  // Handle Metadata save
  const handleSaveMetadata = async () => {
    try {
      setSavingMeta(true);
      setError("");
      await facultyApi.updateQuiz(quizId, {
        title: title.trim(),
        description: description.trim() || null,
        passingScore: passingScore === "" ? null : Number(passingScore),
        timeLimitMinutes: timeLimit === "" ? null : Number(timeLimit),
        maxAttempts: maxAttempts === "" ? null : Number(maxAttempts),
        shuffleQuestions,
      });
      toast.success("The settings are saved");
      fetchQuiz();
    } catch (err) {
      setError(err?.message || "Failed to save the quiz settings.");
    } finally {
      setSavingMeta(false);
    }
  };

  // Handle Question Add/Edit
  const handleSaveQuestion = async (questionData) => {
    if (editingQuestion) {
      await facultyApi.updateQuestion(editingQuestion.id, questionData);
    } else {
      await facultyApi.addQuestion(quizId, questionData);
    }
    setEditingQuestion(null);
    setIsQuestionEditorOpen(false);
    fetchQuiz();
  };

  // Handle Question Delete
  const handleDeleteQuestion = (questionId) => {
    setConfirmAction({
      type: "deleteQuestion",
      id: questionId,
      title: "Delete question",
      message: "Are you sure you want to delete this question?",
      confirmText: "Delete",
      isDanger: true
    });
  };

  // Handle Question Reordering (Move Up / Down)
  const handleMoveQuestion = async (index, direction) => {
    const questions = [...(quiz.questions || [])];
    const targetIndex = direction === "up" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= questions.length) return;

    const currentQ = questions[index];
    const targetQ = questions[targetIndex];

    try {
      await Promise.all([
        facultyApi.updateQuestion(currentQ.id, { order: targetIndex }),
        facultyApi.updateQuestion(targetQ.id, { order: index }),
      ]);
      fetchQuiz();
    } catch (err) {
      console.error("Failed to reorder questions:", err);
    }
  };

  // Handle Publish
  const handlePublish = () => {
    if (!quiz.questions || quiz.questions.length === 0) {
      toast.error("Please add at least one question before publishing.");
      return;
    }
    setConfirmAction({
      type: "publish",
      title: "Publish quiz",
      message: "Publish this quiz? Enrolled students will immediately be able to view and take it.",
      confirmText: "Publish",
      isDanger: false
    });
  };

  // Handle Archive
  const handleArchive = () => {
    setConfirmAction({
      type: "archive",
      title: "Archive quiz",
      message: "Archive this quiz? It will no longer accept student submissions.",
      confirmText: "Archive",
      isDanger: false
    });
  };

  const executeConfirmAction = async () => {
    if (!confirmAction) return;
    try {
      if (confirmAction.type === "deleteQuestion") {
        await facultyApi.deleteQuestion(confirmAction.id);
        fetchQuiz();
      } else if (confirmAction.type === "publish") {
        setActionLoading(true);
        await facultyApi.publishQuiz(quizId);
        toast.success("The quiz is published. Students can take it now.");
        fetchQuiz();
      } else if (confirmAction.type === "archive") {
        setActionLoading(true);
        await facultyApi.archiveQuiz(quizId);
        fetchQuiz();
      }
    } catch (err) {
      toast.error(err?.message || `Failed to ${confirmAction.type}`);
    } finally {
      setActionLoading(false);
      setConfirmAction(null);
    }
  };

  const questions = quiz?.questions || [];
  const [statusLabel, statusTone] = STATUS[quiz?.status] || STATUS.draft;
  const editQuestion = (question) => {
    setEditingQuestion(question);
    setIsQuestionEditorOpen(true);
  };

  return (
    <div>
      <PageHeader
        title={<>{quiz?.title} <Badge tone={statusTone} className="ml-1.5 align-[3px]">{statusLabel}</Badge></>}
        description={quiz?.course?.title}
        back={<button onClick={() => setActiveTab("quizzes")} className="inline-flex items-center gap-1.5 mb-3 text-sm text-slate-600 hover:text-slate-900"><ArrowLeft className="w-4 h-4" aria-hidden="true" /> Quizzes</button>}
      >
        <Button icon={Eye} onClick={() => setIsPreviewOpen(true)}>Preview</Button>
        {quiz?.status === "published" && (
          <>
            <Button
              icon={Users}
              onClick={() => {
                setViewingQuizId?.(quizId);
                setActiveTab("quiz-submissions");
              }}
            >
              Results
            </Button>
            <Button icon={Archive} onClick={handleArchive} disabled={actionLoading}>Archive</Button>
          </>
        )}
        {quiz?.status === "draft" && <Button variant="primary" onClick={handlePublish} loading={actionLoading} disabled={questions.length === 0} title={questions.length ? undefined : "Add a question first"}>Publish</Button>}
      </PageHeader>
      {error && <Notice className="mb-5">{error}</Notice>}

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_20rem] gap-6 items-start">
        <Card title={`Questions${questions.length ? ` (${questions.length})` : ""}`} flush action={<div className="flex gap-2"><Button size="sm" icon={Sparkles} onClick={() => setIsAiModalOpen(true)}>Draft with AI</Button><Button size="sm" variant="primary" icon={Plus} onClick={() => editQuestion(null)}>Add</Button></div>}>
          {questions.length === 0 ? (
            <EmptyState icon={ClipboardCheck} title="No questions yet" description="Write the first one, or let the AI draft some from your documents." />
          ) : (
            <ol className="divide-y divide-line">
              {questions.map((q, idx) => (
                <li key={q.id} className="flex gap-3 px-5 py-4">
                  <span className="w-6 pt-px text-sm font-semibold text-slate-500 tnum">{idx + 1}.</span>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-slate-900 text-pretty">{q.questionText}</p>
                    <ul className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-sm">
                      {q.options?.map((option) => (
                        <li key={option} className={`flex items-start gap-2 ${option === q.correctAnswer ? "font-medium text-emerald-700" : "text-slate-600"}`}>
                          {option === q.correctAnswer ? <Check className="w-4 h-4 mt-0.5 shrink-0" aria-label="Correct" /> : <span className="w-4 h-4 mt-0.5 grid place-items-center shrink-0" aria-hidden="true"><span className="w-1.5 h-1.5 rounded-full bg-slate-300" /></span>}
                          {option}
                        </li>
                      ))}
                    </ul>
                    {q.explanation && <p className="mt-2.5 text-[0.8125rem] text-slate-500 text-pretty">{q.explanation}</p>}
                  </div>
                  <div className="flex flex-col sm:flex-row items-start gap-0.5 shrink-0">
                    <IconButton label={`Move question ${idx + 1} up`} icon={ArrowUp} disabled={idx === 0} onClick={() => handleMoveQuestion(idx, "up")} />
                    <IconButton label={`Move question ${idx + 1} down`} icon={ArrowDown} disabled={idx === questions.length - 1} onClick={() => handleMoveQuestion(idx, "down")} />
                    <RowMenu label={`Actions for question ${idx + 1}`} items={[{ label: "Edit", icon: Pencil, onSelect: () => editQuestion(q) }, { label: "Delete", icon: Trash2, danger: true, onSelect: () => handleDeleteQuestion(q.id) }]} />
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Card>

        <Card title="Settings">
          <div className="space-y-4">
            <Field id="quiz-title" label="Title" value={title} onChange={(e) => setTitle(e.target.value)} />
            <Field id="quiz-text" label="Instructions" optional><textarea id="quiz-text" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} className="input" /></Field>
            <Field id="quiz-pass" label="Pass at (%)" type="number" min={0} max={100} value={passingScore} onChange={(e) => setPassingScore(e.target.value)} />
            <Field id="quiz-time-limit" label="Time limit in minutes" type="number" min={1} max={600} placeholder="No limit" value={timeLimit} onChange={(e) => setTimeLimit(e.target.value)} />
            <Field id="quiz-attempts" label="Attempts per student" type="number" min={1} max={20} placeholder="Unlimited" value={maxAttempts} onChange={(e) => setMaxAttempts(e.target.value)} hint="Students can try again until they pass. The correct answers appear only then, or when no attempts are left." />
            <label className="flex items-center gap-2.5 text-sm text-slate-700"><input type="checkbox" checked={shuffleQuestions} onChange={(e) => setShuffleQuestions(e.target.checked)} className="size-4" /> Shuffle questions and answers</label>
            <Button className="w-full" loading={savingMeta} onClick={handleSaveMetadata}>Save settings</Button>
          </div>
        </Card>
      </div>

      {/* Question Editor Modal */}
      <QuestionEditor
        isOpen={isQuestionEditorOpen}
        onClose={() => {
          setIsQuestionEditorOpen(false);
          setEditingQuestion(null);
        }}
        onSave={handleSaveQuestion}
        question={editingQuestion}
        totalQuestions={questions.length}
      />

      {/* AI Generator Modal */}
      <QuizAIGenerator
        isOpen={isAiModalOpen}
        onClose={() => setIsAiModalOpen(false)}
        onSuccess={() => {
          fetchQuiz();
          toast.success("The new questions are added");
        }}
        initialCourseId={quiz?.courseId}
        courses={quiz?.course ? [quiz.course] : []}
      />

      <ConfirmationModal
        isOpen={!!confirmAction}
        onClose={() => setConfirmAction(null)}
        onConfirm={executeConfirmAction}
        title={confirmAction?.title || "Confirm"}
        message={confirmAction?.message || "Are you sure?"}
        confirmText={confirmAction?.confirmText || "Confirm"}
        cancelText="Cancel"
        isDanger={confirmAction?.isDanger || false}
      />
    </div>
  );
}
