import { useState } from "react";
import authApi from "../../utils/authApi";
import { PasswordInput } from "../AccountPage";
import { Button, Card, Field, Notice } from "../ui";

const EMPTY = { currentPassword: "", newPassword: "", confirmPassword: "" };

const PasswordSettings = () => {
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);
  const set = (event) => setForm({ ...form, [event.target.name]: event.target.value });

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (form.newPassword !== form.confirmPassword) {
      setMessage({ kind: "error", text: "The new passwords are different." });
      return;
    }
    try {
      setSaving(true);
      setMessage(null);
      await authApi.updatePassword({ currentPassword: form.currentPassword, newPassword: form.newPassword });
      setForm(EMPTY);
      setMessage({ kind: "success", text: "Your password was changed. Other devices were signed out." });
    } catch (err) {
      setMessage({ kind: "error", text: err?.message || "Your password could not be changed." });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card title="Password" description="Changing it signs you out on all other devices.">
      <form onSubmit={handleSubmit} className="space-y-4 max-w-md">
        <Field id="current-password" label="Current password"><PasswordInput id="current-password" name="currentPassword" autoComplete="current-password" required value={form.currentPassword} onChange={set} /></Field>
        <Field id="new-password" label="New password" hint="At least 8 characters"><PasswordInput id="new-password" name="newPassword" autoComplete="new-password" required minLength={8} value={form.newPassword} onChange={set} /></Field>
        <Field id="confirm-password" label="Repeat the new password"><PasswordInput id="confirm-password" name="confirmPassword" autoComplete="new-password" required value={form.confirmPassword} onChange={set} /></Field>
        {message && <Notice kind={message.kind}>{message.text}</Notice>}
        <Button type="submit" variant="primary" loading={saving}>Change password</Button>
      </form>
    </Card>
  );
};

export default PasswordSettings;
