import { useState } from "react";
import { useAuth } from "../../hooks/useAuth";
import authApi from "../../utils/authApi";
import { Button, Card, Field, Notice } from "../ui";

const DeleteAccount = ({ consequences }) => {
  const { logout } = useAuth();
  const [typed, setTyped] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (typed !== "DELETE") return;
    try {
      setDeleting(true);
      setError("");
      await authApi.deleteAccount();
      await logout();
    } catch (err) {
      setError(err?.message || "Your account could not be deleted. Please try again.");
      setDeleting(false);
    }
  };

  return (
    <Card title="Delete your account" description={`${consequences} This cannot be undone.`}>
      <form onSubmit={handleSubmit} className="space-y-4 max-w-md">
        <Field id="delete-confirmation" label="Type DELETE to confirm" autoComplete="off" value={typed} onChange={(event) => setTyped(event.target.value)} />
        {error && <Notice>{error}</Notice>}
        <Button type="submit" variant="danger" loading={deleting} disabled={typed !== "DELETE"}>Delete my account</Button>
      </form>
    </Card>
  );
};

export default DeleteAccount;
