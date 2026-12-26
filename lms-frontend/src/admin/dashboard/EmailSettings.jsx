import { useEffect, useState } from "react";
import { Button, Card, Notice } from "../../components/ui";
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
    <Card title="Email" action={<Button size="sm" loading={sending} disabled={!status} onClick={sendTest}>Send me a test</Button>}>
      <p className="text-sm text-slate-600 text-pretty">
        {!status
          ? "Checking"
          : status.configured
            ? `Emails are sent through ${status.host} from ${status.from || "an unknown address"}.`
            : "Email is not set up. Add the SMTP settings from .env.example to the backend's .env file and restart it. Until then, emails are only saved to the outbox folder."}
      </p>
      {message && <Notice kind={message.isError ? "error" : "success"} className="mt-4">{message.text}</Notice>}
    </Card>
  );
};

export default EmailSettings;
