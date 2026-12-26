import { useState } from "react";
import { Check, KeyRound, Trash2, UserCog, UserPlus, UserX } from "lucide-react";
import ConfirmationModal from "../../components/common/ConfirmationModal";
import CustomSelect from "../../components/common/CustomSelect";
import Modal from "../../components/common/Modal";
import { PasswordInput } from "../../components/AccountPage";
import { Avatar, Badge, Button, Field, Notice, PageHeader } from "../../components/ui";
import { RowMenu, Td } from "../../components/ui/DataTable";
import { toast } from "../../components/ui/toast";
import adminApi from "../../utils/adminApi";
import AdminList from "../AdminList";
import useAdminList from "../useAdminList";

const ROLE_OPTIONS = [{ value: "student", label: "Student" }, { value: "faculty", label: "Teacher" }, { value: "parent", label: "Parent" }, { value: "admin", label: "Administrator" }];
const STATUS_OPTIONS = [{ value: "", label: "Every status" }, { value: "active", label: "Active" }, { value: "inactive", label: "Inactive" }, { value: "pending", label: "Waiting for approval" }];
const EMPTY = { firstName: "", lastName: "", email: "", password: "", role: "student", department: "", phoneNumber: "" };

const useSubmit = (request, onDone) => {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const submit = async (event) => {
    event.preventDefault();
    try {
      setSaving(true);
      setError("");
      await request();
      onDone();
    } catch (err) {
      setError(err?.message || "That did not work. Please try again.");
      setSaving(false);
    }
  };
  return { saving, error, submit };
};

const NewUser = ({ onClose, onDone }) => {
  const [form, setForm] = useState(EMPTY);
  const set = (event) => setForm({ ...form, [event.target.name]: event.target.value });
  const { saving, error, submit } = useSubmit(() => adminApi.createUser(form), onDone);

  return (
    <Modal title="New user" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field id="new-first" name="firstName" label="First name" required value={form.firstName} onChange={set} />
          <Field id="new-last" name="lastName" label="Last name" required value={form.lastName} onChange={set} />
          <Field id="new-email" name="email" type="email" label="Email" required value={form.email} onChange={set} />
          <Field id="new-role" label="Role"><CustomSelect id="new-role" name="role" value={form.role} onChange={set} options={ROLE_OPTIONS} /></Field>
          <Field id="new-department" name="department" label="Department" optional value={form.department} onChange={set} />
          <Field id="new-phone" name="phoneNumber" label="Phone" optional value={form.phoneNumber} onChange={set} />
        </div>
        <Field id="new-password" label="First password" hint="At least 8 characters. Ask the person to change it after signing in."><PasswordInput id="new-password" name="password" autoComplete="new-password" required minLength={8} value={form.password} onChange={set} /></Field>
        {error && <Notice>{error}</Notice>}
        <div className="flex justify-end gap-2 pt-1"><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" loading={saving}>Create the user</Button></div>
      </form>
    </Modal>
  );
};

const NewPassword = ({ user, onClose, onDone }) => {
  const [password, setPassword] = useState("");
  const { saving, error, submit } = useSubmit(() => adminApi.resetUserPassword(user.id, password), onDone);

  return (
    <Modal title={`New password for ${user.firstName} ${user.lastName}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field id="reset-password" label="New password" hint="At least 8 characters"><PasswordInput id="reset-password" autoComplete="new-password" required minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} /></Field>
        {error && <Notice>{error}</Notice>}
        <div className="flex justify-end gap-2"><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" loading={saving}>Set the password</Button></div>
      </form>
    </Modal>
  );
};

const STATES = { pending: ["Waiting", "warning"], active: ["Active", "good"], inactive: ["Inactive", "neutral"] };
const limit = (value, word) => (value ? `${value} a ${word}` : null);

const UserManagement = ({ onSelectUser }) => {
  const list = useAdminList(adminApi.getUsers, { role: "", status: "" });
  const [creating, setCreating] = useState(false);
  const [resetting, setResetting] = useState(null);
  const [asking, setAsking] = useState(null); // { title, message, action, isDanger, run, done }

  const change = async ({ run, done }) => {
    setAsking(null);
    try {
      await run();
      toast.success(done);
    } catch (err) {
      toast.error(err?.message || "That did not work. Please try again.");
    }
    list.reload();
  };
  const setActive = (user, isActive) => {
    const name = `${user.firstName} ${user.lastName}`;
    const step = { run: () => adminApi.updateUserStatus(user.id, isActive), done: isActive ? `${name} can sign in now` : `${name} can no longer sign in` };
    if (isActive) return change(step);
    return setAsking({ ...step, title: `Deactivate ${name}?`, message: "They are signed out and cannot sign in until you activate the account again. Nothing is deleted.", action: "Deactivate", isDanger: true });
  };
  const setRole = (user, role) => {
    const name = `${user.firstName} ${user.lastName}`;
    const label = ROLE_OPTIONS.find((option) => option.value === role).label.toLowerCase();
    setAsking({ title: `Change the role of ${name}?`, message: `${name} becomes ${/^[aeiou]/.test(label) ? "an" : "a"} ${label}, and gets the pages and rights of that role.`, action: "Change the role", run: () => adminApi.updateUserRole(user.id, role), done: `${name} is ${/^[aeiou]/.test(label) ? "an" : "a"} ${label} now` });
  };

  return (
    <>
      <PageHeader title="Users" description="Accounts, roles and who may sign in."><Button variant="primary" icon={UserPlus} onClick={() => setCreating(true)}>New user</Button></PageHeader>
      <AdminList
        list={list}
        noun={["user", "users"]}
        search="Search by name or email"
        filters={
          <>
            <CustomSelect aria-label="Role" value={list.query.role} onChange={list.setFilter("role")} options={[{ value: "", label: "Every role" }, ...ROLE_OPTIONS]} className="w-40" />
            <CustomSelect aria-label="Status" value={list.query.status} onChange={list.setFilter("status")} options={STATUS_OPTIONS} className="w-48" />
          </>
        }
        columns={[{ title: "User" }, { title: "Role", hide: "sm" }, { title: "Status", hide: "sm" }, { title: "AI calls today", right: true, hide: "lg" }, { title: "AI limit", hide: "lg" }, { title: "Joined", right: true, hide: "md" }, { title: "" }]}
      >
        {(user) => {
          const [label, tone] = STATES[user.isActive ? "active" : user.status === "pending" ? "pending" : "inactive"];
          return (
            <tr key={user.id} className="hover:bg-slate-50 transition-colors">
              <Td>
                <button onClick={() => onSelectUser(user.id)} className="group flex items-center gap-3 text-left">
                  <Avatar user={user} size={34} />
                  <span className="min-w-0"><span className="block font-medium text-slate-900 group-hover:text-brand-600">{user.firstName} {user.lastName}</span><span className="block text-[0.8125rem] text-slate-500 break-all">{user.email}</span></span>
                </button>
              </Td>
              <Td hide="sm"><CustomSelect size="sm" aria-label={`Role of ${user.firstName} ${user.lastName}`} value={user.role} onChange={(event) => event.target.value !== user.role && setRole(user, event.target.value)} options={ROLE_OPTIONS} className="w-36" /></Td>
              <Td hide="sm"><Badge tone={tone}>{label}</Badge></Td>
              <Td right hide="lg">{user.todayLLMCalls || 0}</Td>
              <Td hide="lg" className="text-slate-600">{[limit(user.llmDailyLimit, "day"), limit(user.llmMonthlyLimit, "month")].filter(Boolean).join(", ") || "Default"}</Td>
              <Td right hide="md">{new Date(user.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}</Td>
              <Td right>
                <span className="inline-flex items-center gap-1">
                  {user.status === "pending" && !user.isActive && <Button size="sm" variant="primary" onClick={() => setActive(user, true)}>Approve</Button>}
                  <RowMenu
                    label={`Actions for ${user.firstName} ${user.lastName}`}
                    items={[
                      { label: "Open", icon: UserCog, onSelect: () => onSelectUser(user.id) },
                      { label: "New password", icon: KeyRound, onSelect: () => setResetting(user) },
                      user.isActive ? { label: "Deactivate", icon: UserX, onSelect: () => setActive(user, false) } : { label: "Activate", icon: Check, onSelect: () => setActive(user, true) },
                      {
                        label: "Delete",
                        icon: Trash2,
                        danger: true,
                        onSelect: () => setAsking({ title: `Delete ${user.firstName} ${user.lastName}?`, message: `${user.email} and everything that belongs to this account is deleted. This cannot be undone.`, action: "Delete", isDanger: true, run: () => adminApi.deleteUser(user.id), done: `${user.email} was deleted` }),
                      },
                    ]}
                  />
                </span>
              </Td>
            </tr>
          );
        }}
      </AdminList>
      {creating && (
        <NewUser
          onClose={() => setCreating(false)}
          onDone={() => {
            setCreating(false);
            toast.success("The user was created");
            list.reload();
          }}
        />
      )}
      {resetting && (
        <NewPassword
          user={resetting}
          onClose={() => setResetting(null)}
          onDone={() => {
            toast.success(`The password of ${resetting.email} was changed`);
            setResetting(null);
          }}
        />
      )}
      <ConfirmationModal isOpen={Boolean(asking)} onClose={() => setAsking(null)} onConfirm={() => change(asking)} title={asking?.title} message={asking?.message} confirmText={asking?.action} isDanger={asking?.isDanger} />
    </>
  );
};

export default UserManagement;
