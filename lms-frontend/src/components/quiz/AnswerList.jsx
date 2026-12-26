import { Check, X } from "lucide-react";

/** The answers of one attempt, right or wrong, with the correct one and why. For students and teachers. */
const AnswerList = ({ answers, answerLabel = "Your answer" }) => (
  <ol className="divide-y divide-line">
    {answers.map((answer, index) => (
      <li key={answer.questionId || index} className="flex gap-4 px-5 py-4">
        <span className={`grid place-items-center w-6 h-6 rounded-full shrink-0 ${answer.isCorrect ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>
          {answer.isCorrect ? <Check className="w-4 h-4" aria-label="Correct" /> : <X className="w-4 h-4" aria-label="Wrong" />}
        </span>
        <div className="flex-1 min-w-0 text-sm">
          <p className="font-medium text-slate-900">{index + 1}. {answer.questionText}</p>
          <p className="mt-1.5 text-slate-600">{answerLabel}: <span className="font-medium text-slate-900">{answer.selectedAnswer || "none"}</span></p>
          {!answer.isCorrect && <p className="mt-0.5 text-slate-600">Correct answer: <span className="font-medium text-emerald-700">{answer.correctAnswer}</span></p>}
          {answer.explanation && <p className="mt-2.5 text-slate-600 text-pretty">{answer.explanation}</p>}
        </div>
      </li>
    ))}
  </ol>
);

export default AnswerList;
