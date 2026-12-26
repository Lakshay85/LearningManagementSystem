import { useState } from "react";
import { useNavigate } from "react-router-dom";
import AccountPage, { AccountNotice, accountButton, accountInput } from "../components/AccountPage";
import { useAuth } from "../hooks/useAuth";
import familyApi from "../utils/familyApi";

const ParentSignup = () => {
  const navigate = useNavigate();
  const { refreshUser } = useAuth();
  const [form, setForm] = useState({ firstName: "", lastName: "", email: "", password: "" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = (event) => setForm({ ...form, [event.target.name]: event.target.value });

  const handleSubmit = async (event) => {
    event.preventDefault();
    try {
      setSaving(true);
      setError("");
      await familyApi.signup(form);
      await refreshUser();
      navigate("/parent/dashboard");
    } catch (err) {
      setError(err?.message || "The account could not be created. Please try again.");
      setSaving(false);
    }
  };

  return (
    <AccountPage title="Create a parent account" intro="Follow what your child learns. After this you enter the code that your child gets under Settings, Parents.">
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <AccountNotice isError>{error}</AccountNotice>}
        <div className="grid grid-cols-2 gap-3">
          <input name="firstName" aria-label="First name" placeholder="First name" autoComplete="given-name" required value={form.firstName} onChange={set} className={accountInput} />
          <input name="lastName" aria-label="Last name" placeholder="Last name" autoComplete="family-name" required value={form.lastName} onChange={set} className={accountInput} />
        </div>
        <input name="email" type="email" aria-label="Email" placeholder="Email" autoComplete="email" required value={form.email} onChange={set} className={accountInput} />
        <input name="password" type="password" aria-label="Password" placeholder="Password, at least 8 characters" autoComplete="new-password" required minLength={8} value={form.password} onChange={set} className={accountInput} />
        <button type="submit" disabled={saving} className={accountButton}>{saving ? "Creating..." : "Create account"}</button>
      </form>
    </AccountPage>
  );
};

export default ParentSignup;
