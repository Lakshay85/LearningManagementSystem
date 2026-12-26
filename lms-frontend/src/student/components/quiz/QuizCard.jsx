import { Badge, Button } from "../../../components/ui";
import { describeAttempts, describeTimeLimit, quizAction, quizBadge } from "./quizStatus";

/** A quiz in a list, with the student's standing and the next step */
const QuizCard = ({ quiz, onOpen }) => {
  const badge = quizBadge(quiz);
  const action = quizAction(quiz);

  return (
    <li className="flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-4">
      <div className="flex-1 min-w-60">
        <h3 className="flex flex-wrap items-center gap-x-3 gap-y-1.5 font-semibold text-slate-900">{quiz.title} <Badge tone={badge.tone}>{badge.label}</Badge></h3>
        {quiz.description && <p className="mt-0.5 text-sm text-slate-600 line-clamp-2">{quiz.description}</p>}
        <p className="mt-1.5 text-[0.8125rem] text-slate-500">
          {[`${quiz.totalQuestions} ${quiz.totalQuestions === 1 ? "question" : "questions"}`, describeTimeLimit(quiz.timeLimitMinutes).toLowerCase(), describeAttempts(quiz).toLowerCase(), `pass at ${quiz.passingScore}%`].join(", ")}
        </p>
      </div>
      <Button variant={action.primary ? "primary" : "secondary"} onClick={() => onOpen(quiz.id)}>{action.label}</Button>
    </li>
  );
};

export default QuizCard;
