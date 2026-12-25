import { useEffect, useState } from "react";
import { Mail } from "lucide-react";
import adminApi from "../../utils/adminApi";

/** Whether email works, and a button to find out */
const EmailSettings = () => {
  const [status, setStatus] = useState(null);
  const [message, setMessage] = useState(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    adminApi.getEmailStatus().then(setStatus).catch((err) => setMessage({ isError: true, text: err?.message }));
  }, []);

  const sendTest = async () => {
    try {
      setSending(true);
      setMessage(null);
      const res = await adminApi.sendTestEmail();
      setMessage({ text: res.message });
    } catch (err) {
      setMessage({ isError: true, text: err?.message || "The test email could not be sent." });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6">
      <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
        <Mail className="w-4 h-4 text-indigo-600" /> Email
      </h3>
      <p className="text-sm text-slate-600 mt-2 max-w-2xl">
        {!status
          ? "Checking..."
          : status.configured
            ? `Emails are sent through ${status.host} from ${status.from || "an unknown address"}.`
            : "Email is not set up. Add the SMTP settings from .env.example to the backend's .env file and restart it. Until then, emails are only saved to the outbox folder."}
      </p>
      <div className="flex flex-wrap items-center gap-4 mt-4">
        <button
          onClick={sendTest}
          disabled={sending || !status}
          className="px-4 py-2 rounded-xl text-sm font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 disabled:opacity-60"
        >
          {sending ? "Sending..." : "Send a test email to me"}
        </button>
        {message && (
          <span role={message.isError ? "alert" : "status"} className={`text-sm ${message.isError ? "text-red-700" : "text-emerald-700"}`}>
            {message.text}
          </span>
        )}
      </div>
    </div>
  );
};

export default EmailSettings;
