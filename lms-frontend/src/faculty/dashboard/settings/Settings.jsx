import { Bell, Lock, SunMoon, Trash2, User } from "lucide-react";
import AppearanceSettings from "../../../components/settings/AppearanceSettings";
import NotificationPreferences from "../../../components/settings/NotificationPreferences";
import DeleteAccount from "../../../components/settings/DeleteAccount";
import PasswordSettings from "../../../components/settings/PasswordSettings";
import SettingsPage from "../../../components/settings/SettingsPage";
import ProfileSettings from "./ProfileSettings";

const Settings = () => (
  <SettingsPage
    sections={[
      { id: "profile", label: "Profile", icon: User, content: <ProfileSettings /> },
      { id: "security", label: "Password", icon: Lock, content: <PasswordSettings /> },
      { id: "notifications", label: "Notifications", icon: Bell, content: <NotificationPreferences /> },
      { id: "appearance", label: "Appearance", icon: SunMoon, content: <AppearanceSettings /> },
      { id: "delete", label: "Delete account", icon: Trash2, content: <DeleteAccount consequences="Your courses, videos and documents are deleted, also for your students." /> },
    ]}
  />
);

export default Settings;
