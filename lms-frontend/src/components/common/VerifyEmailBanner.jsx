import { useState } from "react";
import { Mail } from "lucide-react";
import { useAuth } from "../../hooks/useAuth";
import authApi from "../../utils/authApi";

/** Shown on every dashboard until the address is confirmed, but only when the platform can send email */
const VerifyEmailBanner = () => {
  const { user } = useAuth();
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);

  if (!user?.shouldConfirmEmail) return null;

  const resend = async () => {
    try {
      setSending(true);
      await authApi.resendVerification();
      setMessage(`We sent a new link to ${user.email}.`);
    } catch (err) {
      setMessage(err?.message || "The link could not be sent. Please try again later.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-6 py-3 bg-amber-50 border-b border-amber-200 text-sm text-amber-900">
      <Mail className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span role="status">{message || `Confirm ${user.email} to get notifications by email.`}</span>
      {!message && (
        <button onClick={resend} disabled={sending} className="font-semibold underline hover:no-underline disabled:opacity-60">
          {sending ? "Sending..." : "Send the link again"}
        </button>
      )}
    </div>
  );
};

export default VerifyEmailBanner;
