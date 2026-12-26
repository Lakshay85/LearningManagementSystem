import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
} from "react-router-dom";
import { AuthProvider, useAuth } from "./hooks/useAuth";
import Login from "./components/Login";
import Signup from "./components/Signup";
import FacultySignup from "./components/FacultySignup";
import LandingPage from "./components/LandingPage";
import StudentDashboard from "./student/dashboard/StudentDashboard";
import FacultyDashboard from "./faculty/dashboard/FacultyDashboard";
import AdminDashboard from "./admin/dashboard/AdminDashboard";
import ParentDashboard from "./parent/ParentDashboard";
import ParentSignup from "./parent/ParentSignup";
import ForgotPassword from "./components/ForgotPassword";
import ResetPassword from "./components/ResetPassword";
import VerifyEmail from "./components/VerifyEmail";
import LmsLogo from "./components/common/LmsLogo";
import { Toaster } from "./components/ui/toast";

/**
 * Loading component shown during auth check
 */
const LoadingScreen = () => (
  <div role="status" aria-label="Loading" className="min-h-dvh grid place-items-center bg-canvas">
    <LmsLogo size={44} className="animate-pulse" />
  </div>
);

/**
 * Protected route: anyone with another role is sent to their own dashboard
 */
const RoleRoute = ({ roles, children }) => {
  const { isAuthenticated, isLoading, user, getDashboardPath } = useAuth();

  if (isLoading) {
    return <LoadingScreen />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" />;
  }

  return roles.includes(user?.role) ? children : <Navigate to={getDashboardPath()} />;
};

/**
 * Public route that redirects authenticated users to dashboard
 */
const PublicRoute = ({ children }) => {
  const { isAuthenticated, isLoading, getDashboardPath } = useAuth();

  if (isLoading) {
    return <LoadingScreen />;
  }

  if (isAuthenticated) {
    return <Navigate to={getDashboardPath()} />;
  }

  return children;
};

/**
 * Main app routes wrapped with AuthProvider
 */
const AppRoutes = () => {
  return (
    <Routes>
      <Route
        path="/"
        element={
          <PublicRoute>
            <LandingPage />
          </PublicRoute>
        }
      />
      <Route
        path="/login"
        element={
          <PublicRoute>
            <Login />
          </PublicRoute>
        }
      />
      <Route
        path="/signup"
        element={
          <PublicRoute>
            <Signup />
          </PublicRoute>
        }
      />
      <Route
        path="/faculty/signup"
        element={
          <PublicRoute>
            <FacultySignup />
          </PublicRoute>
        }
      />
      <Route
        path="/parent/signup"
        element={
          <PublicRoute>
            <ParentSignup />
          </PublicRoute>
        }
      />
      {/* Links from emails work whether or not someone is signed in */}
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/verify-email" element={<VerifyEmail />} />
      <Route
        path="/dashboard"
        element={
          <RoleRoute roles={["student"]}>
            <StudentDashboard />
          </RoleRoute>
        }
      />
      <Route
        path="/faculty/dashboard"
        element={
          <RoleRoute roles={["teacher", "faculty"]}>
            <FacultyDashboard />
          </RoleRoute>
        }
      />
      <Route
        path="/admin/dashboard"
        element={
          <RoleRoute roles={["admin"]}>
            <AdminDashboard />
          </RoleRoute>
        }
      />
      <Route
        path="/parent/dashboard"
        element={
          <RoleRoute roles={["parent"]}>
            <ParentDashboard />
          </RoleRoute>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
};

function App() {
  return (
    <Router>
      <AuthProvider>
        <AppRoutes />
        <Toaster />
      </AuthProvider>
    </Router>
  );
}

export default App;
