import { useState } from "react";
import discussionApi from "../../utils/discussionApi";
import { formatDateTime } from "../../utils/formatTime";

const input = "w-full px-3 py-2 text-sm rounded-xl border border-gray-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500";

/** A box to write in, for questions, replies and changes. onSend may throw; the text is kept then. */
export const PostForm = ({ label, placeholder, sendLabel, initial = "", onSend, onCancel, autoFocus }) => {
  const [text, setText] = useState(initial);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (event) => {
    event.preventDefault();
    try {
      setSending(true);
      setError("");
      await onSend(text.trim());
      setText("");
    } catch (err) {
      setError(err?.message || "It could not be sent. Please try again.");
    } finally {
      setSending(false);
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      <textarea
        aria-label={label}
        placeholder={placeholder}
        rows={3}
        maxLength={5000}
        value={text}
        autoFocus={autoFocus}
        onChange={(event) => setText(event.target.value)}
        className={input}
      />
      {error && <p role="alert" className="text-xs text-red-700 mt-1">{error}</p>}
      <div className="flex gap-3 mt-2">
        <button type="submit" disabled={sending || !text.trim()} className="px-4 py-1.5 rounded-lg text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50">
          {sending ? "Sending..." : sendLabel}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className="text-sm font-medium text-gray-600 hover:text-gray-900">Cancel</button>
        )}
      </div>
    </form>
  );
};

const Post = ({ post, isQuestion, onEdited, onDeleted }) => {
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");

  const remove = async () => {
    try {
      await discussionApi.remove(post.id);
      onDeleted();
    } catch (err) {
      setConfirming(false);
      setError(err?.message || "It could not be deleted.");
    }
  };

  if (!post.author) return <p className="text-sm text-gray-500 italic">This question was deleted by its author.</p>;

  return (
    <div>
      <p className="text-xs text-gray-500">
        <span className="font-semibold text-gray-900">{post.author}</span>
        {post.isTeacher && <span className="ml-1.5 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 font-semibold">Teacher</span>}
        <span className="ml-1.5">{formatDateTime(post.createdAt)}{post.editedAt && ", edited"}</span>
      </p>
      {editing ? (
        <div className="mt-2">
          <PostForm
            label="Change your post" sendLabel="Save" initial={post.body} autoFocus
            onCancel={() => setEditing(false)}
            onSend={async (body) => {
              onEdited(await discussionApi.edit(post.id, body));
              setEditing(false);
            }}
          />
        </div>
      ) : (
        <p className={`text-sm mt-1 whitespace-pre-wrap break-words ${isQuestion ? "text-gray-900" : "text-gray-700"}`}>{post.body}</p>
      )}
      {!editing && (post.isOwn || post.canDelete) && (
        <div className="flex gap-3 mt-1 text-xs font-medium text-gray-500">
          {confirming ? (
            <>
              <span>Delete{isQuestion && !post.isOwn ? " with all replies" : ""}?</span>
              <button onClick={remove} className="text-red-700 hover:underline">Yes, delete</button>
              <button onClick={() => setConfirming(false)} className="hover:underline">No</button>
            </>
          ) : (
            <>
              {post.isOwn && <button onClick={() => setEditing(true)} className="hover:underline">Edit</button>}
              {post.canDelete && <button onClick={() => setConfirming(true)} className="hover:underline">Delete</button>}
            </>
          )}
        </div>
      )}
      {error && <p role="alert" className="text-xs text-red-700 mt-1">{error}</p>}
    </div>
  );
};

/** One question with its replies. onChange gets the changed question; onRefresh is called after deleting. */
const QuestionThread = ({ question, contentId, onChange, onRefresh }) => {
  const [replying, setReplying] = useState(false);

  return (
    <article className="space-y-3">
      <Post
        post={question}
        isQuestion
        onEdited={(changed) => onChange({ ...question, ...changed })}
        onDeleted={onRefresh}
      />
      {question.replies.length > 0 && (
        <div className="pl-4 border-l-2 border-gray-200 space-y-3">
          {question.replies.map((reply) => (
            <Post
              key={reply.id}
              post={reply}
              onEdited={(changed) =>
                onChange({ ...question, replies: question.replies.map((item) => (item.id === changed.id ? changed : item)) })
              }
              onDeleted={onRefresh}
            />
          ))}
        </div>
      )}
      {question.author &&
        (replying ? (
          <PostForm
            label="Your reply" placeholder="Write a reply" sendLabel="Reply" autoFocus
            onCancel={() => setReplying(false)}
            onSend={async (body) => {
              const changed = await discussionApi.write(contentId, body, question.id);
              setReplying(false);
              onChange({ ...question, ...changed });
            }}
          />
        ) : (
          <button onClick={() => setReplying(true)} className="text-xs font-semibold text-indigo-700 hover:underline">Reply</button>
        ))}
    </article>
  );
};

export default QuestionThread;
