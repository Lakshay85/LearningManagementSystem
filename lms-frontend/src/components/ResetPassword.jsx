import { useState } from "react";
import { Link } from "react-router-dom";
import authApi from "../utils/authApi";
import useLinkToken from "../hooks/useLinkToken";
import AccountPage, { AccountNotice, PasswordInput } from "./AccountPage";
import { Button, Field } from "./ui";

const ResetPassword = () => {
  const token = useLinkToken();
  const [password, setPassword] = useState("");
  const [repeated, setRepeated] = useState("");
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
          Open the link from the email again, or <Link to="/forgot-password" className="font-semibold underline">ask for a new one</Link>.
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
        <Field id="new-password" label="New password"><PasswordInput id="new-password" autoComplete="new-password" required minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} /></Field>
        <Field id="repeat-password" label="Repeat it"><PasswordInput id="repeat-password" autoComplete="new-password" required value={repeated} onChange={(event) => setRepeated(event.target.value)} /></Field>
        {error && <AccountNotice isError>{error}</AccountNotice>}
        <Button type="submit" variant="primary" size="lg" loading={saving} className="w-full">Change password</Button>
      </form>
    </AccountPage>
  );
};

export default ResetPassword;
