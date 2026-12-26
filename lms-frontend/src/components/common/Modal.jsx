import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { IconButton } from "../ui";

/** A dialog that closes with Escape or the button, and keeps keyboard focus inside */
const Modal = ({ title, onClose, wide = false, children }) => {
  const dialogRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      aria-label={title}
      className={`m-auto w-[calc(100%-2rem)] ${wide ? "max-w-4xl" : "max-w-2xl"} max-h-[90dvh] p-0 rounded-2xl border border-line bg-surface text-slate-900 shadow-2xl backdrop:bg-slate-950/45`}
    >
      <div className="flex flex-col max-h-[90dvh]">
        <div className="flex items-center justify-between gap-4 pl-6 pr-4 h-15 shrink-0 border-b border-line">
          <h2 className="text-base font-semibold truncate">{title}</h2>
          <IconButton label="Close" icon={X} onClick={onClose} />
        </div>
        <div className="overflow-y-auto p-6">{children}</div>
      </div>
    </dialog>
  );
};

export default Modal;
