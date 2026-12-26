import { useState } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import AnswerList from "../../../components/quiz/AnswerList";
import { Button, Card, EmptyState, Notice, PageHeader } from "../../../components/ui";

/** The quiz as students meet it. Nothing is saved. */
const QuizPreview = ({ quiz, onBack }) => {
  const questions = quiz?.questions || [];
  const [index, setIndex] = useState(0);
  const [chosen, setChosen] = useState({});
  const [finished, setFinished] = useState(false);
  const question = questions[index];
  const answers = questions.map((item) => ({ ...item, questionId: item.id, selectedAnswer: chosen[item.id], isCorrect: chosen[item.id] === item.correctAnswer }));
  const correct = answers.filter((answer) => answer.isCorrect).length;

  const restart = () => {
    setChosen({});
    setFinished(false);
    setIndex(0);
  };

  return (
    <div className="max-w-3xl mx-auto">
      <PageHeader title={quiz?.title} back={<button onClick={onBack} className="inline-flex items-center gap-1.5 mb-3 text-sm text-slate-600 hover:text-slate-900"><ArrowLeft className="w-4 h-4" aria-hidden="true" /> Back to editing</button>} />
      <Notice kind="info" className="mb-5">This is a preview. Your answers are not saved.</Notice>
      {questions.length === 0 && <div className="card"><EmptyState title="This quiz has no questions yet" /></div>}
      {question && !finished && (
        <div className="card p-5 sm:p-8">
          <p className="text-sm text-slate-500 tnum">Question {index + 1} of {questions.length}</p>
          <fieldset className="mt-2">
            <legend className="text-xl leading-snug font-semibold text-pretty">{question.questionText}</legend>
            <div className="mt-5 space-y-2.5">
              {question.options?.map((option) => (
                <label key={option} className={`flex items-center gap-3.5 px-4 py-3.5 rounded-xl border cursor-pointer transition-colors ${chosen[question.id] === option ? "border-brand-500 bg-brand-50" : "border-line hover:border-slate-300 hover:bg-slate-50"}`}>
                  <input type="radio" name={question.id} checked={chosen[question.id] === option} onChange={() => setChosen({ ...chosen, [question.id]: option })} className="size-4" />
                  <span className="text-[0.9375rem]">{option}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="flex items-center justify-between mt-8">
            <Button variant="ghost" icon={ChevronLeft} disabled={index === 0} onClick={() => setIndex(index - 1)}>Previous</Button>
            {index < questions.length - 1 ? (
              <button onClick={() => setIndex(index + 1)} className="btn btn-secondary">Next <ChevronRight aria-hidden="true" /></button>
            ) : (
              <Button variant="primary" onClick={() => setFinished(true)}>Finish</Button>
            )}
          </div>
        </div>
      )}
      {finished && (
        <Card title={`${correct} of ${questions.length} correct`} description={`${Math.round((correct / questions.length) * 100)}%, students pass at ${quiz.passingScore ?? 60}%`} action={<Button size="sm" onClick={restart}>Start over</Button>} flush>
          <AnswerList answers={answers} />
        </Card>
      )}
    </div>
  );
};

export default QuizPreview;
