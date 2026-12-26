import { useEffect, useRef } from "react";
import { Button } from "../ui";

const Dialog = ({ title, message, confirmText, cancelText, isDanger, onClose, onConfirm }) => {
  const ref = useRef(null);

  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby="confirm-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => event.target === ref.current && onClose()}
      className="m-auto w-[calc(100%-2rem)] max-w-md p-0 rounded-2xl border border-line bg-surface text-slate-900 shadow-2xl backdrop:bg-slate-950/45"
    >
      <div className="p-6">
        <h2 id="confirm-title" className="text-lg font-semibold">{title}</h2>
        <div className="mt-2 text-sm text-slate-600 text-pretty">{message}</div>
        <div className="mt-6 flex justify-end gap-2">
          <Button onClick={onClose}>{cancelText}</Button>
          <Button variant={isDanger ? "danger" : "primary"} onClick={onConfirm}>{confirmText}</Button>
        </div>
      </div>
    </dialog>
  );
};

const ConfirmationModal = ({
  isOpen,
  onClose,
  onConfirm,
  title = "Please confirm",
  message = "Do you want to go on?",
  confirmText = "Confirm",
  cancelText = "Cancel",
  isDanger = false,
}) => isOpen && <Dialog {...{ title, message, confirmText, cancelText, isDanger, onClose, onConfirm }} />;

export default ConfirmationModal;
