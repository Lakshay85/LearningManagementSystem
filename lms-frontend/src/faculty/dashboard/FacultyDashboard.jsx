import { useState } from "react";
import {
  BarChart3, BookOpen, CalendarDays, ClipboardCheck, FolderOpen, Home, MessageCircleQuestion, NotebookPen, Settings as SettingsIcon, Sparkles, Users,
  Wallet,
} from "lucide-react";
import AppShell from "../../components/layout/AppShell";
import VideoUpload from "./VideoUpload";
import DashboardOverview from "./DashboardOverview";
import MyCourses from "./MyCourses";
import CourseCreate from "./CourseCreate";
import Library from "./Library";
import MyStudents from "./students/MyStudents";
import Analytics from "./analytics/Analytics";
import Settings from "./settings/Settings";
import AssignmentManager from "./assignments/AssignmentManager";
import QuestionInbox from "./QuestionInbox";
import AiLessons from "./ai/AiLessons";
import Earnings from "./Earnings";
import TeacherCalendar from "./live/TeacherCalendar";
import QuizManager from "./quiz/QuizManager";
import QuizBuilder from "./quiz/QuizBuilder";
import QuizSubmissions from "./quiz/QuizSubmissions";

const NAV = [
  {
    items: [
      { id: "dashboard", label: "Home", icon: Home },
      { id: "calendar", label: "Calendar", icon: CalendarDays },
    ],
  },
  {
    label: "Teach",
    items: [
      { id: "courses", label: "Courses", icon: BookOpen },
      { id: "quizzes", label: "Quizzes", icon: ClipboardCheck },
      { id: "assignments", label: "Assignments", icon: NotebookPen },
      { id: "questions", label: "Questions", icon: MessageCircleQuestion },
      { id: "ai-study", label: "AI study tools", icon: Sparkles },
      { id: "videos", label: "Library", icon: FolderOpen },
    ],
  },
  {
    label: "Results",
    items: [
      { id: "students", label: "Students", icon: Users },
      { id: "analytics", label: "Analytics", icon: BarChart3 },
      { id: "earnings", label: "Earnings", icon: Wallet },
    ],
  },
  { label: "Account", items: [{ id: "settings", label: "Settings", icon: SettingsIcon }] },
];
// Pages without an entry of their own belong to one that has it
const NAV_OF = { upload: "videos", "course-create": "courses", "quiz-builder": "quizzes", "quiz-submissions": "quizzes" };

function FacultyDashboard() {
  const [activeTab, setActiveTab] = useState("dashboard");
  const [editingCourse, setEditingCourse] = useState(null);
  const [editingQuizId, setEditingQuizId] = useState(null);
  const [viewingQuizId, setViewingQuizId] = useState(null);

  const renderContent = () => {
    switch (activeTab) {
      case "upload":
        return <VideoUpload onDone={() => setActiveTab("videos")} />;
      case "videos":
        return <Library setActiveTab={setActiveTab} />;
      case "quizzes":
        return (
          <QuizManager
            setActiveTab={setActiveTab}
            setEditingQuizId={setEditingQuizId}
            setViewingQuizId={setViewingQuizId}
          />
        );
      case "assignments":
        return <AssignmentManager />;
      case "calendar":
        return <TeacherCalendar />;
      case "earnings":
        return <Earnings />;
      case "ai-study":
        return <AiLessons />;
      case "questions":
        return <QuestionInbox />;
      case "quiz-builder":
        return (
          <QuizBuilder
            quizId={editingQuizId}
            setActiveTab={setActiveTab}
            setViewingQuizId={setViewingQuizId}
          />
        );
      case "quiz-submissions":
        return (
          <QuizSubmissions
            quizId={viewingQuizId}
            setActiveTab={setActiveTab}
          />
        );
      case "courses":
        return (
          <MyCourses
            setActiveTab={setActiveTab}
            setEditingCourse={setEditingCourse}
          />
        );
      case "course-create":
        return (
          <CourseCreate
            setActiveTab={setActiveTab}
            editingCourse={editingCourse}
            setEditingCourse={setEditingCourse}
          />
        );
      case "students":
        return <MyStudents />;
      case "analytics":
        return <Analytics />;
      case "settings":
        return <Settings />;
      case "dashboard":
      default:
        return <DashboardOverview setActiveTab={setActiveTab} />;
    }
  };

  return (
    <AppShell area="Teacher" groups={NAV} active={NAV_OF[activeTab] || activeTab} onNavigate={setActiveTab}>
      {renderContent()}
    </AppShell>
  );
}

export default FacultyDashboard;
