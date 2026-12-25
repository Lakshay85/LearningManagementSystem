import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import authApi from "../../../utils/authApi";

const EMPTY = { currentPassword: "", newPassword: "", confirmPassword: "" };

// Defined outside the form: a component created while rendering is a new one every time, and the
// input would lose its focus after each character
const PasswordField = ({ id, label, value, onChange, autoComplete, minLength }) => {
  const [visible, setVisible] = useState(false);
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="text-sm font-semibold text-slate-700 ml-1">{label}</label>
      <div className="relative">
        <input
          id={id}
          type={visible ? "text" : "password"}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoComplete={autoComplete}
          minLength={minLength}
          required
          className="w-full px-4 py-3 pr-12 rounded-xl bg-slate-50 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:bg-white transition outline-none"
        />
        <button
          type="button"
          onClick={() => setVisible(!visible)}
          aria-label={visible ? "Hide password" : "Show password"}
          className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-700"
        >
          {visible ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
        </button>
      </div>
    </div>
  );
};

const PasswordSettings = () => {
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);

  const set = (field) => (value) => setForm((current) => ({ ...current, [field]: value }));

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (form.newPassword !== form.confirmPassword) {
      setMessage({ isError: true, text: "The new passwords are different." });
      return;
    }
    try {
      setSaving(true);
      setMessage(null);
      await authApi.updatePassword({ currentPassword: form.currentPassword, newPassword: form.newPassword });
      setForm(EMPTY);
      setMessage({ text: "Your password was changed. Other devices were signed out." });
    } catch (err) {
      setMessage({ isError: true, text: err?.message || "Your password could not be changed." });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white rounded-[2.5rem] p-8 shadow-sm border border-slate-100">
      <h3 className="text-xl font-bold text-slate-900">Password</h3>
      <p className="text-sm text-slate-500 mt-1 mb-8">Use at least 8 characters.</p>
      <form onSubmit={handleSubmit} className="space-y-6 max-w-xl">
        <PasswordField
          id="current-password" label="Current password" autoComplete="current-password"
          value={form.currentPassword} onChange={set("currentPassword")}
        />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <PasswordField
            id="new-password" label="New password" autoComplete="new-password" minLength={8}
            value={form.newPassword} onChange={set("newPassword")}
          />
          <PasswordField
            id="confirm-password" label="Repeat new password" autoComplete="new-password"
            value={form.confirmPassword} onChange={set("confirmPassword")}
          />
        </div>
        {message && (
          <p role={message.isError ? "alert" : "status"} className={`text-sm ${message.isError ? "text-red-700" : "text-emerald-700"}`}>
            {message.text}
          </p>
        )}
        <button
          type="submit"
          disabled={saving}
          className="px-8 py-3 bg-indigo-600 text-white font-bold rounded-xl hover:bg-indigo-700 transition-colors disabled:opacity-60"
        >
          {saving ? "Saving..." : "Change password"}
        </button>
      </form>
    </div>
  );
};

export default PasswordSettings;
