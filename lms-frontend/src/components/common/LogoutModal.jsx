import ConfirmationModal from "./ConfirmationModal";

const LogoutModal = ({ isOpen, onClose, onConfirm }) => (
  <ConfirmationModal isOpen={isOpen} onClose={onClose} onConfirm={onConfirm} title="Sign out?" message="You will need your password to come back." confirmText="Sign out" />
);

export default LogoutModal;
