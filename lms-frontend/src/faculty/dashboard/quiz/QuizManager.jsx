import { useState, useEffect } from "react";
import ConfirmationModal from "../../../components/common/ConfirmationModal";
import { Archive, ClipboardCheck, Globe, Pencil, Plus, Search, Sparkles, Trash2 } from "lucide-react";
import Modal from "../../../components/common/Modal";
import { Badge, Button, EmptyState, Field, Notice, PageHeader, Spinner, Tabs } from "../../../components/ui";
import { DataTable, RowMenu, Td } from "../../../components/ui/DataTable";
import facultyApi from "../../../utils/facultyApi";
import CustomSelect from "../../../components/common/CustomSelect";
import QuizAIGenerator from "./QuizAIGenerator";
import { toast } from "../../../components/ui/toast";

const STATUS = { draft: ["Draft", "neutral"], published: ["Published", "good"], archived: ["Archived", "neutral"] };

export default function QuizManager({ setActiveTab, setEditingQuizId, setViewingQuizId }) {
  const [courses, setCourses] = useState([]);
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [quizzes, setQuizzes] = useState([]);
  const [loadingCourses, setLoadingCourses] = useState(true);
  const [loadingQuizzes, setLoadingQuizzes] = useState(false);
  const [error, setError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  // Modals & Menu
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [newQuizTitle, setNewQuizTitle] = useState("");
  const [newQuizDesc, setNewQuizDesc] = useState("");
  const [creatingBlank, setCreatingBlank] = useState(false);
  const [confirmAction, setConfirmAction] = useState(null);

  // 1. Fetch faculty courses
  useEffect(() => {
    const fetchCourses = async () => {
      try {
        setLoadingCourses(true);
        const res = await facultyApi.getMyCourses();
        const courseList = res?.data || res || [];
        setCourses(courseList);
        if (courseList.length > 0) {
          setSelectedCourseId(courseList[0].id);
        }
      } catch (err) {
        console.error("Failed to load courses:", err);
        setError("Failed to load courses.");
      } finally {
        setLoadingCourses(false);
      }
    };
    fetchCourses();
  }, []);

  // 2. Fetch quizzes when selected course changes
  const fetchQuizzes = async (courseId) => {
    if (!courseId) return;
    try {
      setLoadingQuizzes(true);
      setError("");
      const res = await facultyApi.getCourseQuizzes(courseId);
      setQuizzes(res?.data || res || []);
    } catch (err) {
      console.error("Failed to load quizzes:", err);
      setError("Failed to load quizzes for this course.");
    } finally {
      setLoadingQuizzes(false);
    }
  };

  useEffect(() => {
    if (selectedCourseId) {
      fetchQuizzes(selectedCourseId);
    }
  }, [selectedCourseId]);

  // Handle Create Blank Quiz
  const handleCreateBlankQuiz = async (e) => {
    e.preventDefault();
    if (!newQuizTitle.trim()) return;

    try {
      setCreatingBlank(true);
      const res = await facultyApi.createQuiz({
        courseId: selectedCourseId,
        title: newQuizTitle.trim(),
        description: newQuizDesc.trim() || null,
        passingScore: 60,
      });
      const created = res?.data || res;
      setIsCreateModalOpen(false);
      setNewQuizTitle("");
      setNewQuizDesc("");
      if (setEditingQuizId) setEditingQuizId(created.id);
      setActiveTab("quiz-builder");
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Failed to create quiz");
    } finally {
      setCreatingBlank(false);
    }
  };

  // Handle Publish / Archive / Delete
  const handlePublishQuiz = async (quizId) => {
    try {
      await facultyApi.publishQuiz(quizId);
      fetchQuizzes(selectedCourseId);
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Failed to publish quiz");
    }
  };

  const handleArchiveQuiz = (quizId) => {
    setConfirmAction({
      type: "archive",
      quizId,
      title: "Archive quiz",
      message: "Archive this quiz? It will no longer accept student submissions.",
      confirmText: "Archive",
      isDanger: false
    });
  };

  const handleDeleteQuiz = (quizId) => {
    setConfirmAction({
      type: "delete",
      quizId,
      title: "Delete quiz",
      message: "Are you sure you want to delete this quiz? This action cannot be undone.",
      confirmText: "Delete",
      isDanger: true
    });
  };

  const executeConfirmAction = async () => {
    if (!confirmAction) return;
    try {
      if (confirmAction.type === "delete") {
        await facultyApi.deleteQuiz(confirmAction.quizId);
      } else if (confirmAction.type === "archive") {
        await facultyApi.archiveQuiz(confirmAction.quizId);
      }
      fetchQuizzes(selectedCourseId);
    } catch (err) {
      toast.error(err?.response?.data?.detail || `Failed to ${confirmAction.type} quiz`);
    } finally {
      setConfirmAction(null);
    }
  };

  // Filter quizzes
  const filteredQuizzes = quizzes.filter((q) => {
    const matchesSearch =
      q.title?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      q.description?.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesStatus = statusFilter === "all" || q.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const countOf = (status) => quizzes.filter((q) => q.status === status).length;
  const openQuiz = (quiz, tab) => {
    if (tab === "quiz-builder") setEditingQuizId?.(quiz.id);
    else setViewingQuizId?.(quiz.id);
    setActiveTab(tab);
  };

  return (
    <div>
      <PageHeader title="Quizzes" description="Write questions yourself, or let the AI draft them from your course documents and check them.">
        <Button icon={Plus} disabled={!selectedCourseId} onClick={() => setIsCreateModalOpen(true)}>Empty quiz</Button>
        <Button variant="primary" icon={Sparkles} disabled={!selectedCourseId} onClick={() => setIsAiModalOpen(true)}>Draft with AI</Button>
      </PageHeader>

      {error && <Notice className="mb-5">{error}</Notice>}
      {!loadingCourses && courses.length === 0 && <div className="card"><EmptyState icon={ClipboardCheck} title="Create a course first" description="Every quiz belongs to a course." /></div>}

      {courses.length > 0 && (
        <div className="card overflow-hidden">
          <div className="flex flex-wrap gap-2.5 p-3.5">
            <CustomSelect aria-label="Course" value={selectedCourseId} onChange={(e) => setSelectedCourseId(e.target.value)} options={courses.map((c) => ({ value: c.id, label: c.title }))} className="w-full sm:w-72" />
            <div className="relative flex-1 min-w-56">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" aria-hidden="true" />
              <input type="search" aria-label="Search quizzes" placeholder="Search quizzes" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="input pl-9" />
            </div>
          </div>
          <Tabs
            label="Status"
            className="px-5"
            value={statusFilter}
            onChange={setStatusFilter}
            tabs={[
              { id: "all", label: "All", count: quizzes.length },
              { id: "published", label: "Published", count: countOf("published") },
              { id: "draft", label: "Drafts", count: countOf("draft") },
              { id: "archived", label: "Archived", count: countOf("archived") },
            ]}
          />
          {loadingQuizzes ? (
            <Spinner label="Loading the quizzes" />
          ) : filteredQuizzes.length === 0 ? (
            <EmptyState icon={ClipboardCheck} title={quizzes.length ? "No quiz matches" : "No quizzes in this course yet"} description={quizzes.length ? "Try another word or status." : "Draft one with AI, or start with an empty quiz."} />
          ) : (
            <DataTable label="Quizzes" columns={[{ title: "Quiz" }, { title: "Status", hide: "sm" }, { title: "Questions", right: true, hide: "md" }, { title: "Pass at", right: true, hide: "md" }, { title: "" }]}>
              {filteredQuizzes.map((q) => {
                const [label, tone] = STATUS[q.status] || STATUS.draft;
                return (
                  <tr key={q.id} className="hover:bg-slate-50 transition-colors">
                    <Td>
                      <button onClick={() => openQuiz(q, "quiz-builder")} className="group text-left">
                        <span className="block font-semibold text-slate-900 group-hover:text-brand-600">{q.title}</span>
                        {q.description && <span className="block mt-0.5 text-[0.8125rem] text-slate-500 line-clamp-1">{q.description}</span>}
                      </button>
                    </Td>
                    <Td hide="sm"><Badge tone={tone}>{label}</Badge></Td>
                    <Td right hide="md">{q.totalQuestions || q.questions?.length || 0}</Td>
                    <Td right hide="md">{q.passingScore || 60}%</Td>
                    <Td right>
                      <span className="inline-flex items-center gap-1">
                        {q.status !== "draft" && <Button size="sm" onClick={() => openQuiz(q, "quiz-submissions")}>Results</Button>}
                        <RowMenu
                          label={`Actions for ${q.title}`}
                          items={[
                            { label: "Edit", icon: Pencil, onSelect: () => openQuiz(q, "quiz-builder") },
                            ...(q.status === "draft" ? [{ label: "Publish", icon: Globe, onSelect: () => handlePublishQuiz(q.id) }] : []),
                            ...(q.status === "published" ? [{ label: "Archive", icon: Archive, onSelect: () => handleArchiveQuiz(q.id) }] : []),
                            { label: "Delete", icon: Trash2, danger: true, onSelect: () => handleDeleteQuiz(q.id) },
                          ]}
                        />
                      </span>
                    </Td>
                  </tr>
                );
              })}
            </DataTable>
          )}
        </div>
      )}

      {/* AI Modal */}
      <QuizAIGenerator
        isOpen={isAiModalOpen}
        onClose={() => setIsAiModalOpen(false)}
        onSuccess={(newQuiz) => {
          fetchQuizzes(selectedCourseId);
          if (setEditingQuizId) setEditingQuizId(newQuiz.id);
          setActiveTab("quiz-builder");
        }}
        initialCourseId={selectedCourseId}
        courses={courses}
      />

      {isCreateModalOpen && (
        <Modal title="Empty quiz" onClose={() => setIsCreateModalOpen(false)}>
          <form onSubmit={handleCreateBlankQuiz} className="space-y-4">
            <Field id="new-quiz-title" label="Title" required autoFocus value={newQuizTitle} onChange={(e) => setNewQuizTitle(e.target.value)} />
            <Field id="new-quiz-text" label="Instructions" optional><textarea id="new-quiz-text" rows={3} value={newQuizDesc} onChange={(e) => setNewQuizDesc(e.target.value)} className="input" /></Field>
            <div className="flex justify-end gap-2 pt-2">
              <Button onClick={() => setIsCreateModalOpen(false)}>Cancel</Button>
              <Button type="submit" variant="primary" loading={creatingBlank}>Create and edit</Button>
            </div>
          </form>
        </Modal>
      )}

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
