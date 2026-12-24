import { useEffect, useRef } from "react";
import { X } from "lucide-react";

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
      className={`m-auto w-[calc(100%-2rem)] ${wide ? "max-w-4xl" : "max-w-2xl"} max-h-[90vh] rounded-2xl bg-white p-0 shadow-xl backdrop:bg-black/50`}
    >
      <div className="flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-gray-200">
          <h2 className="text-lg font-bold text-gray-900 truncate">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="p-2 rounded-xl text-gray-500 hover:bg-gray-100">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="overflow-y-auto p-6">{children}</div>
      </div>
    </dialog>
  );
};

export default Modal;
