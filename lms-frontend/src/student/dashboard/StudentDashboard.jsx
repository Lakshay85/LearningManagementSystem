import { useState, useEffect, useCallback } from "react";
import { useAuth } from "../../hooks/useAuth";
import Sidebar from "./Sidebar";
import Topbar from "./Topbar";
import MainSection from "./MainSection";
import AvailableCourses from "./AvailableCourses";
import CourseViewer from "./CourseViewer";
import Calendar from "../../components/calendar/Calendar";
import StudentSetting from "./StudentSetting";
import StudentQuizHub from "./StudentQuizHub";
import NotificationSection from "../../components/NotificationSection";
import VerifyEmailBanner from "../../components/common/VerifyEmailBanner";
import studentApi from "../../utils/studentApi";

function StudentDashboard() {
  const { user, logout } = useAuth();
  const [activeView, setActiveView] = useState("dashboard");
  const [enrolledCourses, setEnrolledCourses] = useState([]);
  const [selectedEnrolledCourse, setSelectedEnrolledCourse] = useState(null);
  const [startContentId, setStartContentId] = useState(null);
  const [startAssignmentId, setStartAssignmentId] = useState(null);
  const [startView, setStartView] = useState(null);
  const [loadingEnrolled, setLoadingEnrolled] = useState(true);
  const [showNotifications, setShowNotifications] = useState(false);

  // Fetch enrolled courses
  const fetchEnrolledCourses = useCallback(async () => {
    try {
      setLoadingEnrolled(true);
      const courses = await studentApi.getMyEnrolledCourses();
      setEnrolledCourses(courses || []);
    } catch (error) {
      console.error("Failed to fetch enrolled courses:", error);
    } finally {
      setLoadingEnrolled(false);
    }
  }, []);

  useEffect(() => {
    fetchEnrolledCourses();
  }, [fetchEnrolledCourses]);

  // Handle enrollment success - refresh enrolled courses
  const handleEnrollSuccess = useCallback(() => {
    fetchEnrolledCourses();
  }, [fetchEnrolledCourses]);

  // Handle viewing enrolled course
  const handleViewEnrolledCourse = useCallback((enrollment, contentId = null, assignmentId = null, view = null) => {
    setSelectedEnrolledCourse(enrollment);
    setStartContentId(contentId);
    setStartAssignmentId(assignmentId);
    setStartView(view);
    setActiveView("course-viewer");
  }, []);

  const openCourse = useCallback(
    (courseId, contentId, assignmentId, view) => {
      const enrollment = enrolledCourses.find((item) => item.courseId === courseId);
      handleViewEnrolledCourse(enrollment || { courseId }, contentId, assignmentId, view);
    },
    [enrolledCourses, handleViewEnrolledCourse]
  );

  // Keep the sidebar in step while lessons are being completed
  const handleProgressChange = useCallback((state) => {
    setEnrolledCourses((courses) =>
      courses.map((item) =>
        item.courseId === state.courseId
          ? { ...item, progress: state.progress, status: state.status }
          : item
      )
    );
  }, []);

  // Handle view change from sidebar
  const handleViewChange = useCallback(
    (view, data) => {
      // Handle logout
      if (view === "logout") {
        logout();
        return;
      }

      if (view === "enrolled-course" && data) {
        handleViewEnrolledCourse(data);
      } else {
        setActiveView(view);
        setSelectedEnrolledCourse(null);
      }
    },
    [handleViewEnrolledCourse, logout]
  );

  // Handle back from course viewer
  const handleBackFromCourseViewer = useCallback(() => {
    setSelectedEnrolledCourse(null);
    setActiveView("courses");
  }, []);

  const renderContent = () => {
    switch (activeView) {
      case "courses":
        return <AvailableCourses onEnrollSuccess={handleEnrollSuccess} />;
      case "settings":
        return <StudentSetting />;
      case "calendar":
        return <Calendar />;
      case "quiz":
        return <StudentQuizHub onQuizSubmitted={fetchEnrolledCourses} />;
      case "course-viewer":
        return selectedEnrolledCourse ? (
          <CourseViewer
            course={selectedEnrolledCourse}
            initialContentId={startContentId}
            initialAssignmentId={startAssignmentId}
            initialView={startView}
            onBack={handleBackFromCourseViewer}
            onProgressChange={handleProgressChange}
          />
        ) : (
          <AvailableCourses onEnrollSuccess={handleEnrollSuccess} />
        );
      case "dashboard":
      default:
        return (
          <MainSection
            onToggleNotifications={() => setShowNotifications(true)}
            onContinue={openCourse}
            onOpenCourse={openCourse}
            onOpenAssignment={(courseId, assignmentId) => openCourse(courseId, null, assignmentId)}
            onOpenStudy={(courseId) => openCourse(courseId, null, null, "study")}
            onBrowseCourses={() => setActiveView("courses")}
          />
        );
    }
  };

  return (
    <div className="flex h-screen w-full overflow-hidden bg-[#f8fafc] text-[#1e293b] transition-colors duration-200 font-sans">
      <Sidebar
        activeView={activeView}
        onViewChange={handleViewChange}
        enrolledCourses={enrolledCourses}
        loadingEnrolled={loadingEnrolled}
        selectedCourseId={
          selectedEnrolledCourse?.courseId || selectedEnrolledCourse?.id
        }
        user={user}
      />
      <div className="flex-1 flex flex-col h-full overflow-hidden">
        <VerifyEmailBanner />
        {activeView !== "dashboard" && (
          <Topbar onViewChange={handleViewChange} user={user} />
        )}
        <main
          className={`flex-1 overflow-y-auto no-scrollbar ${activeView === "course-viewer" ? "" : "p-6 md:p-10"
            }`}
        >
          {renderContent()}
        </main>
      </div>

      <NotificationSection
        isOpen={showNotifications}
        onClose={() => setShowNotifications(false)}
      />
    </div>
  );
}

export default StudentDashboard;
