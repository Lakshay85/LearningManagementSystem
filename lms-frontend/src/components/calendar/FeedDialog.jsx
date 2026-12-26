import { useEffect, useState } from "react";
import Modal from "../common/Modal";
import liveApi from "../../utils/liveApi";

/** The address for Google Calendar, Apple Calendar or Outlook */
const FeedDialog = ({ onClose }) => {
  const [url, setUrl] = useState("");
  const [message, setMessage] = useState("");

  const load = (renew) =>
    liveApi
      .feedUrl(renew)
      .then((address) => {
        setUrl(address);
        if (renew) setMessage("This is your new address. The old one no longer works.");
      })
      .catch((err) => setMessage(err?.message || "The address could not be loaded."));

  useEffect(() => {
    load(false);
  }, []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setMessage("Copied.");
    } catch {
      setMessage("Select the address and copy it.");
    }
  };

  return (
    <Modal title="Use it in your own calendar" onClose={onClose}>
      <p className="text-sm text-slate-700">
        Add this address in your calendar app, for example under &ldquo;Other calendars, From URL&rdquo; in Google Calendar. Classes and due dates then appear there and stay up to date.
      </p>
      <div className="flex gap-2 mt-4">
        <input readOnly aria-label="Calendar address" value={url} onFocus={(event) => event.target.select()} className="input flex-1 min-w-0" />
        <button onClick={copy} disabled={!url} className="btn btn-primary">Copy</button>
      </div>
      {message && <p role="status" className="text-sm text-slate-700 mt-3">{message}</p>}
      <p className="text-xs text-slate-500 mt-5">
        Anyone who has this address can read your calendar, so do not share it.{" "}
        <button onClick={() => load(true)} className="font-semibold text-brand-700 hover:underline">Make a new address</button>
      </p>
    </Modal>
  );
};

export default FeedDialog;
