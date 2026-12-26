import { useState, useEffect } from "react";
import Modal from "../../../components/common/Modal";
import { Button, Field, Notice } from "../../../components/ui";

export default function QuestionEditor({ isOpen, onClose, onSave, question = null, totalQuestions = 0 }) {
  const [questionText, setQuestionText] = useState("");
  const [options, setOptions] = useState(["", "", "", ""]);
  const [correctAnswerIndex, setCorrectAnswerIndex] = useState(0);
  const [explanation, setExplanation] = useState("");
  const [points, setPoints] = useState(1);
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (question) {
      setQuestionText(question.questionText || "");
      const opts = question.options && question.options.length >= 2 
        ? [...question.options] 
        : ["", "", "", ""];
      while (opts.length < 4) opts.push("");
      setOptions(opts);

      const idx = opts.findIndex(o => o === question.correctAnswer);
      setCorrectAnswerIndex(idx >= 0 ? idx : 0);
      setExplanation(question.explanation || "");
      setPoints(question.points || 1);
    } else {
      setQuestionText("");
      setOptions(["", "", "", ""]);
      setCorrectAnswerIndex(0);
      setExplanation("");
      setPoints(1);
    }
    setError("");
  }, [question, isOpen]);

  if (!isOpen) return null;

  const handleOptionChange = (index, value) => {
    const updated = [...options];
    updated[index] = value;
    setOptions(updated);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setError("");

    if (!questionText.trim()) {
      setError("Write the question first.");
      return;
    }

    const cleanedOptions = options.map(o => o.trim());
    if (cleanedOptions.some(o => !o)) {
      setError("Fill in all four answers.");
      return;
    }

    const uniqueOptions = new Set(cleanedOptions);
    if (uniqueOptions.size !== cleanedOptions.length) {
      setError("Every answer must be different.");
      return;
    }

    const correctAnswer = cleanedOptions[correctAnswerIndex];

    try {
      setIsSaving(true);
      await onSave({
        questionText: questionText.trim(),
        options: cleanedOptions,
        correctAnswer,
        explanation: explanation.trim() || null,
        points: Number(points) || 1,
        order: question ? question.order : totalQuestions
      });
      onClose();
    } catch (err) {
      setError(err?.response?.data?.detail || err.message || "The question could not be saved.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal title={question ? "Edit question" : "New question"} onClose={onClose}>
      <form onSubmit={handleSave} className="space-y-5">
        <Field id="question-text" label="Question"><textarea id="question-text" rows={3} required autoFocus value={questionText} onChange={(e) => setQuestionText(e.target.value)} className="input" /></Field>
        <fieldset>
          <legend className="field-label">Answers</legend>
          <p className="field-hint mt-0 mb-2.5">Mark the correct one.</p>
          <div className="space-y-2">
            {options.map((opt, idx) => (
              <div key={idx} className={`flex items-center gap-3 pl-3.5 pr-1.5 py-1.5 rounded-lg border transition-colors ${correctAnswerIndex === idx ? "border-emerald-500 bg-emerald-50" : "border-line"}`}>
                <input type="radio" name="correct-answer" checked={correctAnswerIndex === idx} onChange={() => setCorrectAnswerIndex(idx)} aria-label={`Answer ${idx + 1} is correct`} className="size-4 accent-emerald-600!" />
                <input type="text" required aria-label={`Answer ${idx + 1}`} placeholder={`Answer ${idx + 1}`} value={opt} onChange={(e) => handleOptionChange(idx, e.target.value)} className="flex-1 min-w-0 h-8 px-1.5 rounded bg-transparent text-sm" />
              </div>
            ))}
          </div>
        </fieldset>
        <Field id="question-explanation" label="Explanation" optional hint="Shown to students together with the correct answer"><textarea id="question-explanation" rows={2} value={explanation} onChange={(e) => setExplanation(e.target.value)} className="input" /></Field>
        <Field id="question-points" label="Points" type="number" min={1} max={10} value={points} onChange={(e) => setPoints(e.target.value)} className="w-28" />
        {error && <Notice>{error}</Notice>}
        <div className="flex justify-end gap-2 pt-1"><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" loading={isSaving}>Save</Button></div>
      </form>
    </Modal>
  );
}
