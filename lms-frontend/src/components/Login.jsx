import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { authAPI } from "../utils/api";
import AccountPage, { AccountNotice, PasswordInput } from "./AccountPage";
import { Button, Field } from "./ui";

const DASHBOARDS = { teacher: "/faculty/dashboard", faculty: "/faculty/dashboard", admin: "/admin/dashboard", parent: "/parent/dashboard" };

const Login = () => {
  const navigate = useNavigate();
  const { refreshUser } = useAuth();
  const [form, setForm] = useState({ email: "", password: "" });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const set = (event) => {
    setForm({ ...form, [event.target.name]: event.target.value });
    setError("");
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    try {
      setLoading(true);
      setError("");
      const response = await authAPI.login(form);
      await refreshUser();
      navigate(DASHBOARDS[response.user.role] || "/dashboard");
    } catch (err) {
      setError(err?.message || "You could not be signed in. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AccountPage title="Sign in" footer={<>New here? <Link to="/signup" className="link">Create an account</Link></>}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <Field id="email" label="Email"><input id="email" name="email" type="email" autoComplete="email" required value={form.email} onChange={set} className="input input-lg" /></Field>
        <div>
          <div className="flex items-baseline justify-between">
            <label htmlFor="password" className="field-label">Password</label>
            <Link to="/forgot-password" className="link text-sm">Forgot it?</Link>
          </div>
          <PasswordInput id="password" name="password" autoComplete="current-password" required value={form.password} onChange={set} />
        </div>
        {error && <AccountNotice isError>{error}</AccountNotice>}
        <Button type="submit" variant="primary" size="lg" loading={loading} className="w-full">Sign in</Button>
      </form>
    </AccountPage>
  );
};

export default Login;
