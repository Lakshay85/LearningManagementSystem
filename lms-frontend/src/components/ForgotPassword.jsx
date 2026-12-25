import { useState } from "react";
import authApi from "../utils/authApi";
import AccountPage, { AccountNotice, accountButton, accountInput } from "./AccountPage";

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
          <div>
            <label htmlFor="email" className="block text-sm font-bold mb-2">Email address</label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className={accountInput}
            />
          </div>
          {error && <AccountNotice isError>{error}</AccountNotice>}
          <button type="submit" disabled={sending} className={accountButton}>
            {sending ? "Sending..." : "Send link"}
          </button>
        </form>
      )}
    </AccountPage>
  );
};

export default ForgotPassword;
