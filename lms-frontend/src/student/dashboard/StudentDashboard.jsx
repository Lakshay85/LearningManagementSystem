import { useState, useEffect, useCallback } from "react";
import { BookOpen, CalendarDays, ClipboardCheck, Home, LibraryBig, Settings } from "lucide-react";
import { PageHeader } from "../../components/ui";
import AppShell from "../../components/layout/AppShell";
import StudentNav from "./StudentNav";
import MainSection from "./MainSection";
import AvailableCourses from "./AvailableCourses";
import CourseViewer from "./CourseViewer";
import Calendar from "../../components/calendar/Calendar";
import StudentSetting from "./StudentSetting";
import StudentQuizHub from "./StudentQuizHub";
import studentApi from "../../utils/studentApi";

const NAV = [
  {
    items: [
      { id: "dashboard", label: "Home", icon: Home },
      { id: "courses", label: "Course catalogue", icon: LibraryBig },
      { id: "quiz", label: "Quizzes", icon: ClipboardCheck },
      { id: "calendar", label: "Calendar", icon: CalendarDays },
      { id: "settings", label: "Settings", icon: Settings },
    ],
  },
];

function StudentDashboard() {
  const [activeView, setActiveView] = useState("dashboard");
  const [enrolledCourses, setEnrolledCourses] = useState([]);
  const [selectedEnrolledCourse, setSelectedEnrolledCourse] = useState(null);
  const [startContentId, setStartContentId] = useState(null);
  const [startAssignmentId, setStartAssignmentId] = useState(null);
  const [startView, setStartView] = useState(null);
  const [loadingEnrolled, setLoadingEnrolled] = useState(true);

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

  const handleViewChange = useCallback((view) => {
    setActiveView(view);
    setSelectedEnrolledCourse(null);
  }, []);

  // Handle back from course viewer
  const handleBackFromCourseViewer = useCallback(() => {
    setSelectedEnrolledCourse(null);
    setActiveView("courses");
  }, []);

  const catalogue = (
    <AvailableCourses enrolledIds={new Set(enrolledCourses.map((item) => item.courseId))} onEnrollSuccess={fetchEnrolledCourses} onOpenCourse={openCourse} />
  );

  const renderContent = () => {
    switch (activeView) {
      case "courses":
        return catalogue;
      case "settings":
        return <StudentSetting />;
      case "calendar":
        return (
          <>
            <PageHeader title="Calendar" description="Your live classes, and when assignments are due." />
            <Calendar />
          </>
        );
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
          catalogue
        );
      case "dashboard":
      default:
        return (
          <MainSection
            enrolledCourses={enrolledCourses}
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
    <AppShell
      area="Student"
      groups={NAV}
      active={activeView}
      onNavigate={handleViewChange}
      flush={activeView === "course-viewer"}
      search={enrolledCourses.map((item) => ({ key: item.id, label: item.course?.title || "Untitled course", group: "My course", icon: BookOpen, run: () => handleViewEnrolledCourse(item) }))}
      sidebar={
        <StudentNav
          courses={enrolledCourses}
          loading={loadingEnrolled}
          selectedId={selectedEnrolledCourse?.courseId}
          onOpen={handleViewEnrolledCourse}
          onBrowse={() => handleViewChange("courses")}
        />
      }
    >
      {renderContent()}
    </AppShell>
  );
}

export default StudentDashboard;
