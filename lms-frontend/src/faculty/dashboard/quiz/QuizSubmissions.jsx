import { useState, useEffect } from "react";
import { ArrowLeft, Users } from "lucide-react";
import Modal from "../../../components/common/Modal";
import AnswerList from "../../../components/quiz/AnswerList";
import { Avatar, Badge, Button, Card, EmptyState, Notice, PageHeader, Spinner, StatStrip } from "../../../components/ui";
import { DataTable, Td } from "../../../components/ui/DataTable";
import facultyApi from "../../../utils/facultyApi";
import { formatDateTime, formatLearningTime } from "../../../utils/formatTime";

export default function QuizSubmissions({ quizId, setActiveTab }) {
  const [quiz, setQuiz] = useState(null);
  const [submissions, setSubmissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedSubmission, setSelectedSubmission] = useState(null);

  useEffect(() => {
    if (!quizId) return;

    const fetchData = async () => {
      try {
        setLoading(true);
        setError("");
        const [quizRes, subRes] = await Promise.all([
          facultyApi.getQuiz(quizId),
          facultyApi.getQuizSubmissions(quizId),
        ]);
        setQuiz(quizRes?.data || quizRes);
        setSubmissions(subRes?.data || subRes || []);
      } catch (err) {
        console.error("Error loading submissions:", err);
        setError("The results could not be loaded. Please try again.");
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [quizId]);

  if (loading) return <Spinner label="Loading the results" />;

  // Statistics use each student's best attempt, so retakes do not drag the average down
  const bestByStudent = new Map();
  submissions.forEach((submission) => {
    const best = bestByStudent.get(submission.studentId);
    if (!best || submission.score > best.score) bestByStudent.set(submission.studentId, submission);
  });
  const best = [...bestByStudent.values()];
  const average = (values) => (values.length ? Math.round(values.reduce((sum, v) => sum + v, 0) / values.length) : 0);
  const totalSubmissions = submissions.length;
  const avgScore = average(best.map((submission) => submission.score));
  const passRate = average(best.map((submission) => (submission.passed ? 100 : 0)));
  const passingScore = quiz?.passingScore ?? 60;

  return (
    <div className="space-y-6">
      <PageHeader
        title={quiz?.title || "Results"}
        description="Results of your students. The numbers count the best attempt of each."
        back={<button onClick={() => setActiveTab("quizzes")} className="inline-flex items-center gap-1.5 mb-3 text-sm text-slate-600 hover:text-slate-900"><ArrowLeft className="w-4 h-4" aria-hidden="true" /> Quizzes</button>}
      />
      {error && <Notice>{error}</Notice>}
      <StatStrip
        items={[
          { label: "Students", value: best.length, detail: `${totalSubmissions} ${totalSubmissions === 1 ? "attempt" : "attempts"}` },
          { label: "Average score", value: best.length ? `${avgScore}%` : "None yet" },
          { label: "Passed", value: best.length ? `${passRate}%` : "None yet", detail: `Pass at ${passingScore}%` },
        ]}
      />
      <Card title="Attempts" flush>
        {submissions.length === 0 ? (
          <EmptyState icon={Users} title="No one has taken this quiz yet" description="Results appear here as soon as a student hands in." />
        ) : (
          <DataTable label="Attempts" columns={[{ title: "Student" }, { title: "Attempt", right: true, hide: "md" }, { title: "Score", right: true }, { title: "Result", hide: "sm" }, { title: "Time", right: true, hide: "lg" }, { title: "Handed in", right: true, hide: "md" }, { title: "" }]}>
            {submissions.map((sub) => (
              <tr key={sub.id} className="hover:bg-slate-50 transition-colors">
                <Td>
                  <div className="flex items-center gap-3">
                    <Avatar user={{ name: sub.studentName }} size={32} />
                    <div className="min-w-0"><p className="font-medium text-slate-900">{sub.studentName}</p><p className="text-[0.8125rem] text-slate-500 break-all">{sub.studentEmail}</p></div>
                  </div>
                </Td>
                <Td right hide="md">{sub.attemptNumber}</Td>
                <Td right><span className="font-semibold text-slate-900">{Math.round(sub.score)}%</span><span className="block text-[0.8125rem] text-slate-500">{sub.totalCorrect} of {sub.totalQuestions}</span></Td>
                <Td hide="sm"><Badge tone={sub.passed ? "good" : "bad"}>{sub.passed ? "Passed" : "Not passed"}</Badge></Td>
                <Td right hide="lg">{sub.secondsTaken === null ? "" : formatLearningTime(sub.secondsTaken)}</Td>
                <Td right hide="md">{sub.submittedAt ? formatDateTime(sub.submittedAt) : ""}</Td>
                <Td right><Button size="sm" onClick={() => setSelectedSubmission(sub)}>Answers</Button></Td>
              </tr>
            ))}
          </DataTable>
        )}
      </Card>
      {selectedSubmission && (
        <Modal title={`${selectedSubmission.studentName}, ${Math.round(selectedSubmission.score)}%`} onClose={() => setSelectedSubmission(null)} wide>
          {selectedSubmission.answers?.length ? <div className="-m-6"><AnswerList answers={selectedSubmission.answers} answerLabel="Answer" /></div> : <p className="text-sm text-slate-500">The answers of this attempt were not kept.</p>}
        </Modal>
      )}
    </div>
  );
}
