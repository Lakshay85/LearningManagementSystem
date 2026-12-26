import { useState, useEffect } from "react";
import { Sparkles } from "lucide-react";
import Modal from "../../../components/common/Modal";
import { Button, Field, Notice } from "../../../components/ui";
import facultyApi from "../../../utils/facultyApi";
import CustomSelect from "../../../components/common/CustomSelect";

export default function QuizAIGenerator({ isOpen, onClose, onSuccess, initialCourseId = null, courses = [] }) {
  const [selectedCourseId, setSelectedCourseId] = useState(initialCourseId || "");
  const [title, setTitle] = useState("");
  const [topic, setTopic] = useState("");
  const [numQuestions, setNumQuestions] = useState(10);
  const [difficulty, setDifficulty] = useState("medium");
  const [documents, setDocuments] = useState([]);
  const [selectedDocIds, setSelectedDocIds] = useState([]);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");

  // Update selected course if initialCourseId changes
  useEffect(() => {
    if (initialCourseId) {
      setSelectedCourseId(initialCourseId);
    } else if (courses.length > 0 && !selectedCourseId) {
      setSelectedCourseId(courses[0].id);
    }
  }, [initialCourseId, courses]);

  // Set default title based on selected course
  useEffect(() => {
    if (selectedCourseId && !title) {
      const c = courses.find((x) => x.id === selectedCourseId);
      if (c) {
        setTitle(`${c.title}: quiz`);
      }
    }
  }, [selectedCourseId, courses]);

  // Fetch available documents
  useEffect(() => {
    if (!isOpen) return;
    const fetchDocs = async () => {
      try {
        setLoadingDocs(true);
        const res = await facultyApi.getMyDocuments();
        const docsList = res?.data || res || [];
        setDocuments(docsList);
      } catch (err) {
        console.error("Error fetching documents:", err);
      } finally {
        setLoadingDocs(false);
      }
    };
    fetchDocs();
  }, [isOpen]);

  if (!isOpen) return null;

  const handleDocToggle = (docId) => {
    setSelectedDocIds((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId]
    );
  };

  const handleSelectAllDocs = () => {
    if (selectedDocIds.length === documents.length) {
      setSelectedDocIds([]);
    } else {
      setSelectedDocIds(documents.map((d) => d.id));
    }
  };

  const handleGenerate = async (e) => {
    e.preventDefault();
    setError("");

    if (!selectedCourseId) {
      setError("Choose a course first.");
      return;
    }

    if (!title.trim()) {
      setError("Give the quiz a title.");
      return;
    }

    try {
      setGenerating(true);
      const payload = {
        courseId: selectedCourseId,
        title: title.trim(),
        numberOfQuestions: Number(numQuestions),
        difficulty,
        topic: topic.trim() || null,
        documentIds: selectedDocIds.length > 0 ? selectedDocIds : null,
      };

      const res = await facultyApi.generateQuizWithAI(payload);
      const createdQuiz = res?.data || res;
      onSuccess(createdQuiz);
      onClose();
    } catch (err) {
      console.error("AI Generation error:", err);
      setError(
        err?.response?.data?.detail ||
          err?.message ||
          "The quiz could not be written. Please try again."
      );
    } finally {
      setGenerating(false);
    }
  };

  return (
    <Modal title="Draft a quiz with AI" onClose={generating ? () => {} : onClose}>
      <form onSubmit={handleGenerate} className="space-y-5">
        {courses.length > 1 && <Field id="ai-quiz-course" label="Course"><CustomSelect id="ai-quiz-course" value={selectedCourseId} onChange={(e) => setSelectedCourseId(e.target.value)} disabled={generating} options={courses.map((c) => ({ value: c.id, label: c.title }))} /></Field>}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field id="ai-quiz-title" label="Title" required disabled={generating} value={title} onChange={(e) => setTitle(e.target.value)} />
          <Field id="ai-quiz-topic" label="Topic" optional disabled={generating} placeholder="For example: kinds of friction" value={topic} onChange={(e) => setTopic(e.target.value)} />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field id="ai-quiz-count" label={`Questions: ${numQuestions}`}><input id="ai-quiz-count" type="range" min={5} max={25} disabled={generating} value={numQuestions} onChange={(e) => setNumQuestions(e.target.value)} className="w-full h-10 accent-brand-600" /></Field>
          <fieldset>
            <legend className="field-label">Difficulty</legend>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-100">
              {[["easy", "Easy"], ["medium", "Medium"], ["hard", "Hard"]].map(([id, label]) => (
                <label key={id} className={`h-8 leading-8 rounded-md text-center text-sm cursor-pointer focus-within:outline-2 focus-within:outline-brand-500 ${difficulty === id ? "bg-surface shadow-sm font-semibold text-slate-900" : "text-slate-600"}`}>
                  <input type="radio" name="difficulty" value={id} checked={difficulty === id} disabled={generating} onChange={() => setDifficulty(id)} className="sr-only" /> {label}
                </label>
              ))}
            </div>
          </fieldset>
        </div>
        <fieldset>
          <div className="flex items-baseline justify-between">
            <legend className="field-label">Documents to draw from</legend>
            {documents.length > 1 && <button type="button" onClick={handleSelectAllDocs} className="link text-sm">{selectedDocIds.length === documents.length ? "Choose none" : "Choose all"}</button>}
          </div>
          {loadingDocs && <p className="text-sm text-slate-500">Loading your documents</p>}
          {!loadingDocs && documents.length === 0 && <p className="text-sm text-slate-500">You have no documents yet. The questions are then written from the topic alone.</p>}
          {documents.length > 0 && (
            <ul className="max-h-44 overflow-y-auto rounded-lg border border-line divide-y divide-line">
              {documents.map((doc) => (
                <li key={doc.id}>
                  <label className="flex items-center gap-3 px-3.5 py-2.5 text-sm cursor-pointer hover:bg-slate-50">
                    <input type="checkbox" checked={selectedDocIds.includes(doc.id)} disabled={generating} onChange={() => handleDocToggle(doc.id)} className="size-4" />
                    <span className="truncate">{doc.title || doc.originalFilename}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </fieldset>
        <p className="text-sm text-slate-500">The result is a draft. Check every question before you publish it, because AI makes mistakes.</p>
        {error && <Notice>{error}</Notice>}
        <div className="flex justify-end gap-2"><Button onClick={onClose} disabled={generating}>Cancel</Button><Button type="submit" variant="primary" icon={Sparkles} loading={generating}>{generating ? "Writing questions" : "Write the draft"}</Button></div>
      </form>
    </Modal>
  );
}
