import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import AccountPage, { AccountNotice, PasswordInput } from "./AccountPage";
import { Button, Field } from "./ui";

const ROLES = [
  { id: "student", label: "Student", path: "/signup" },
  { id: "teacher", label: "Teacher", path: "/faculty/signup" },
  { id: "parent", label: "Parent", path: "/parent/signup" },
];

/** One form for everyone. `create` sends it and may answer with { pendingApproval, message }. */
const SignupForm = ({ role, intro, create, destination }) => {
  const navigate = useNavigate();
  const { refreshUser } = useAuth();
  const [form, setForm] = useState({ firstName: "", lastName: "", email: "", password: "" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState("");
  const set = (event) => {
    setForm({ ...form, [event.target.name]: event.target.value });
    setError("");
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    try {
      setSaving(true);
      setError("");
      const result = await create({ ...form, email: form.email.trim() });
      if (result?.pendingApproval) {
        setPending(result.message);
        return;
      }
      await refreshUser();
      navigate(destination);
    } catch (err) {
      setError(err?.message || "The account could not be created. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  if (pending) {
    return (
      <AccountPage title="Your request was sent">
        <AccountNotice>{pending}</AccountNotice>
      </AccountPage>
    );
  }

  return (
    <AccountPage title="Create your account" intro={intro} footer={<>Already have an account? <Link to="/login" className="link">Sign in</Link></>}>
      <nav aria-label="Kind of account" className="grid grid-cols-3 gap-1 p-1 mb-6 rounded-lg bg-slate-100">
        {ROLES.map((item) => (
          <Link key={item.id} to={item.path} replace aria-current={item.id === role ? "page" : undefined} className={`h-8 leading-8 rounded-md text-center text-sm ${item.id === role ? "bg-surface shadow-sm font-semibold text-slate-900" : "text-slate-600 hover:text-slate-900"}`}>
            {item.label}
          </Link>
        ))}
      </nav>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field id="firstName" label="First name"><input id="firstName" name="firstName" autoComplete="given-name" required value={form.firstName} onChange={set} className="input input-lg" /></Field>
          <Field id="lastName" label="Last name"><input id="lastName" name="lastName" autoComplete="family-name" required value={form.lastName} onChange={set} className="input input-lg" /></Field>
        </div>
        <Field id="email" label="Email"><input id="email" name="email" type="email" autoComplete="email" required value={form.email} onChange={set} className="input input-lg" /></Field>
        <Field id="password" label="Password" hint="At least 8 characters">
          <PasswordInput id="password" name="password" autoComplete="new-password" required minLength={8} value={form.password} onChange={set} />
        </Field>
        {error && <AccountNotice isError>{error}</AccountNotice>}
        <Button type="submit" variant="primary" size="lg" loading={saving} className="w-full">Create account</Button>
      </form>
    </AccountPage>
  );
};

export default SignupForm;
