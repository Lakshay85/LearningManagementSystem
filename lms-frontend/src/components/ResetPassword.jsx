import { useState } from "react";
import { Link } from "react-router-dom";
import authApi from "../utils/authApi";
import useLinkToken from "../hooks/useLinkToken";
import AccountPage, { AccountNotice, accountButton, accountInput } from "./AccountPage";

const ResetPassword = () => {
  const token = useLinkToken();
  const [password, setPassword] = useState("");
  const [repeated, setRepeated] = useState("");
  const [visible, setVisible] = useState(false);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (password !== repeated) {
      setError("The two passwords are different.");
      return;
    }
    try {
      setSaving(true);
      setError("");
      await authApi.resetPassword(token, password);
      setDone(true);
    } catch (err) {
      setError(err?.message || "Your password could not be changed. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  if (!token) {
    return (
      <AccountPage title="This link is not complete">
        <AccountNotice isError>
          Open the link from the email again, or <Link to="/forgot-password" className="font-bold underline">ask for a new one</Link>.
        </AccountNotice>
      </AccountPage>
    );
  }

  if (done) {
    return (
      <AccountPage title="Your password was changed">
        <AccountNotice>You were signed out on all devices. Sign in with your new password.</AccountNotice>
      </AccountPage>
    );
  }

  return (
    <AccountPage title="Choose a new password" intro="Use at least 8 characters.">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="new-password" className="block text-sm font-bold mb-2">New password</label>
          <input
            id="new-password"
            type={visible ? "text" : "password"}
            autoComplete="new-password"
            required
            minLength={8}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className={accountInput}
          />
        </div>
        <div>
          <label htmlFor="repeat-password" className="block text-sm font-bold mb-2">Repeat it</label>
          <input
            id="repeat-password"
            type={visible ? "text" : "password"}
            autoComplete="new-password"
            required
            value={repeated}
            onChange={(event) => setRepeated(event.target.value)}
            className={accountInput}
          />
        </div>
        <label className="flex items-center gap-2 text-sm text-text-sub">
          <input type="checkbox" checked={visible} onChange={() => setVisible(!visible)} className="size-4 accent-indigo-600" />
          Show password
        </label>
        {error && <AccountNotice isError>{error}</AccountNotice>}
        <button type="submit" disabled={saving} className={accountButton}>
          {saving ? "Saving..." : "Change password"}
        </button>
      </form>
    </AccountPage>
  );
};

export default ResetPassword;
