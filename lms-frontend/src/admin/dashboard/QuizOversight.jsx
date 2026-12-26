import { useState } from "react";
import ConfirmationModal from "../../components/common/ConfirmationModal";
import CustomSelect from "../../components/common/CustomSelect";
import { Badge, Button, PageHeader } from "../../components/ui";
import { Td } from "../../components/ui/DataTable";
import { toast } from "../../components/ui/toast";
import adminApi from "../../utils/adminApi";
import AdminList from "../AdminList";
import useAdminList from "../useAdminList";

const STATUS = { published: ["Published", "good"], draft: ["Draft", "neutral"], archived: ["Archived", "neutral"] };

const QuizOversight = () => {
  const list = useAdminList(adminApi.getQuizzes, { status: "" });
  const [asking, setAsking] = useState(null);

  const archive = async () => {
    const quiz = asking;
    setAsking(null);
    try {
      await adminApi.archiveQuiz(quiz.id);
      toast.success(`${quiz.title} is archived`);
    } catch (err) {
      toast.error(err?.message || "The quiz could not be archived.");
    }
    list.reload();
  };

  return (
    <>
      <PageHeader title="Quizzes" description="All quizzes of all courses." />
      <AdminList
        list={list}
        noun={["quiz", "quizzes"]}
        search="Search by quiz or course"
        filters={<CustomSelect aria-label="Status" value={list.query.status} onChange={list.setFilter("status")} options={[{ value: "", label: "Every status" }, ...Object.entries(STATUS).map(([value, [label]]) => ({ value, label }))]} className="w-44" />}
        columns={[{ title: "Quiz" }, { title: "Teacher", hide: "md" }, { title: "Status", hide: "sm" }, { title: "Questions", right: true, hide: "md" }, { title: "Attempts", right: true, hide: "md" }, { title: "" }]}
      >
        {(quiz) => {
          const [label, tone] = STATUS[quiz.status] || STATUS.draft;
          return (
            <tr key={quiz.id} className="hover:bg-slate-50 transition-colors">
              <Td><p className="font-medium text-slate-900">{quiz.title}</p><p className="text-[0.8125rem] text-slate-500">{quiz.courseTitle}</p></Td>
              <Td hide="md"><p className="text-slate-800">{quiz.creatorName}</p><p className="text-[0.8125rem] text-slate-500">{quiz.creatorEmail}</p></Td>
              <Td hide="sm"><Badge tone={tone}>{label}</Badge></Td>
              <Td right hide="md">{quiz.totalQuestions}</Td>
              <Td right hide="md">{quiz.submissionsCount}</Td>
              <Td right>{quiz.status !== "archived" && <Button size="sm" onClick={() => setAsking(quiz)}>Archive</Button>}</Td>
            </tr>
          );
        }}
      </AdminList>
      <ConfirmationModal isOpen={Boolean(asking)} onClose={() => setAsking(null)} onConfirm={archive} title={`Archive ${asking?.title}?`} message="Students can no longer take it. Results are kept." confirmText="Archive" isDanger />
    </>
  );
};

export default QuizOversight;
