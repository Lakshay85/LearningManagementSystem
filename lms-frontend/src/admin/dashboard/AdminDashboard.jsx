import { useState } from "react";
import { BookOpen, ClipboardCheck, Cpu, FolderOpen, History, Home, MessageSquareWarning, Settings, Users, Wallet } from "lucide-react";
import AppShell from "../../components/layout/AppShell";
import AdminOverview from "./AdminOverview";
import UserManagement from "./UserManagement";
import UserDetail from "./UserDetail";
import CourseOversight from "./CourseOversight";
import ContentOversight from "./ContentOversight";
import Moderation from "./Moderation";
import Finance from "./Finance";
import QuizOversight from "./QuizOversight";
import LLMUsageDashboard from "./LLMUsageDashboard";
import AuditLogViewer from "./AuditLogViewer";
import SystemSettings from "./SystemSettings";

const NAV = [
  { items: [{ id: "dashboard", label: "Overview", icon: Home }, { id: "users", label: "Users", icon: Users }] },
  {
    label: "Learning",
    items: [
      { id: "courses", label: "Courses", icon: BookOpen },
      { id: "content", label: "Content", icon: FolderOpen },
      { id: "quizzes", label: "Quizzes", icon: ClipboardCheck },
      { id: "moderation", label: "Comments and reviews", icon: MessageSquareWarning },
    ],
  },
  {
    label: "Platform",
    items: [
      { id: "finance", label: "Finance", icon: Wallet },
      { id: "llm-usage", label: "AI usage", icon: Cpu },
      { id: "audit-logs", label: "Audit log", icon: History },
      { id: "settings", label: "Settings", icon: Settings },
    ],
  },
];

function AdminDashboard() {
  const [activeTab, setActiveTab] = useState("dashboard");
  const [selectedUserId, setSelectedUserId] = useState(null);

  const handleSelectUser = (id) => {
    setSelectedUserId(id);
    setActiveTab("user-detail");
  };

  const renderContent = () => {
    switch (activeTab) {
      case "users":
        return <UserManagement onSelectUser={handleSelectUser} />;
      case "user-detail":
        return (
          <UserDetail
            userId={selectedUserId}
            onBack={() => setActiveTab("users")}
          />
        );
      case "courses":
        return <CourseOversight />;
      case "content":
        return <ContentOversight />;
      case "quizzes":
        return <QuizOversight />;
      case "finance":
        return <Finance />;
      case "moderation":
        return <Moderation />;
      case "llm-usage":
        return <LLMUsageDashboard onSelectUser={handleSelectUser} />;
      case "audit-logs":
        return <AuditLogViewer />;
      case "settings":
        return <SystemSettings />;
      case "dashboard":
      default:
        return (
          <AdminOverview setActiveTab={setActiveTab} />
        );
    }
  };

  return (
    <AppShell area="Administrator" groups={NAV} active={activeTab === "user-detail" ? "users" : activeTab} onNavigate={setActiveTab}>
      {renderContent()}
    </AppShell>
  );
}

export default AdminDashboard;
