import { useState } from "react";
import authApi from "../utils/authApi";
import AccountPage, { AccountNotice } from "./AccountPage";
import { Button, Field } from "./ui";

const ForgotPassword = () => {
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (event) => {
    event.preventDefault();
    try {
      setSending(true);
      setError("");
      await authApi.forgotPassword(email.trim());
      setSent(true);
    } catch (err) {
      setError(err?.message || "The request could not be sent. Please try again.");
    } finally {
      setSending(false);
    }
  };

  return (
    <AccountPage
      title="Forgot your password?"
      intro={sent ? null : "Enter the email address of your account, and we'll send you a link to choose a new one."}
    >
      {sent ? (
        <AccountNotice>
          If an account uses <strong>{email.trim()}</strong>, a link is on its way. It works for 1 hour. Check your spam
          folder if you don&apos;t see it.
        </AccountNotice>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <Field id="email" label="Email"><input id="email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} className="input input-lg" /></Field>
          {error && <AccountNotice isError>{error}</AccountNotice>}
          <Button type="submit" variant="primary" size="lg" loading={sending} className="w-full">Send the link</Button>
        </form>
      )}
    </AccountPage>
  );
};

export default ForgotPassword;
