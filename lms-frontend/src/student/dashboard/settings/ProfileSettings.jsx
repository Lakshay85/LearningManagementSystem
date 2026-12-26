import { useState } from "react";
import { Button, Card, Field, Notice } from "../../../components/ui";
import { useAuth } from "../../../hooks/useAuth";
import studentApi from "../../../utils/studentApi";

const ProfileSettings = () => {
  const { user, refreshUser } = useAuth();
  const [form, setForm] = useState({ firstName: user?.firstName || "", lastName: user?.lastName || "" });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);
  const set = (event) => {
    setForm({ ...form, [event.target.name]: event.target.value });
    setMessage(null);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    try {
      setSaving(true);
      setMessage(null);
      await studentApi.updateProfile({ firstName: form.firstName.trim(), lastName: form.lastName.trim() });
      await refreshUser({ quiet: true });
      setMessage({ kind: "success", text: "Your name was saved." });
    } catch (err) {
      setMessage({ kind: "error", text: err?.message || "Your name could not be saved. Please try again." });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card title="Profile" description="Your teachers and classmates see this name.">
      <form onSubmit={handleSubmit} className="space-y-4 max-w-lg">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field id="firstName" name="firstName" label="First name" autoComplete="given-name" required pattern=".*\S.*" value={form.firstName} onChange={set} />
          <Field id="lastName" name="lastName" label="Last name" autoComplete="family-name" required pattern=".*\S.*" value={form.lastName} onChange={set} />
        </div>
        <Field id="email" label="Email" hint="Ask an administrator if you need another address." disabled value={user?.email || ""} readOnly />
        {message && <Notice kind={message.kind}>{message.text}</Notice>}
        <Button type="submit" variant="primary" loading={saving}>Save</Button>
      </form>
    </Card>
  );
};

export default ProfileSettings;
