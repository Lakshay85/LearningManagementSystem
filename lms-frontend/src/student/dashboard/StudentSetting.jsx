import { Bell, Lock, SunMoon, Trash2, User, Users } from "lucide-react";
import AppearanceSettings from "../../components/settings/AppearanceSettings";
import NotificationPreferences from "../../components/settings/NotificationPreferences";
import DeleteAccount from "../../components/settings/DeleteAccount";
import PasswordSettings from "../../components/settings/PasswordSettings";
import SettingsPage from "../../components/settings/SettingsPage";
import { useAuth } from "../../hooks/useAuth";
import ParentSettings from "./settings/ParentSettings";
import ProfileSettings from "./settings/ProfileSettings";

const StudentSetting = () => {
  const { user } = useAuth();

  return (
    <SettingsPage
      sections={[
        { id: "profile", label: "Profile", icon: User, content: <ProfileSettings /> },
        { id: "password", label: "Password", icon: Lock, content: <PasswordSettings /> },
        { id: "notifications", label: "Notifications", icon: Bell, content: <NotificationPreferences /> },
        { id: "appearance", label: "Appearance", icon: SunMoon, content: <AppearanceSettings /> },
        ...(user?.role === "student" ? [{ id: "parents", label: "Parents", icon: Users, content: <ParentSettings /> }] : []),
        { id: "delete", label: "Delete account", icon: Trash2, content: <DeleteAccount consequences="Your progress, results and messages are deleted." /> },
      ]}
    />
  );
};

export default StudentSetting;
