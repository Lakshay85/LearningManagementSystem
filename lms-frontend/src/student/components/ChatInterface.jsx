import { useState, useEffect, useRef } from "react";
import ConfirmationModal from "../../components/common/ConfirmationModal";
import {
  queryRagStream,
  getChatSessions,
  getChatSession,
  createChatSession,
  deleteChatSession,
} from "../../utils/rag";
import AnswerText from "./AnswerText";
import { ArrowUp, History, Loader2, Square, SquarePen, Trash2, X } from "lucide-react";
import { EmptyState, IconButton, Notice } from "../../components/ui";

const STARTERS = ["What are the main ideas of this course?", "Explain a difficult idea with an everyday example"];

/**
 * Chat interface component for RAG-based Q&A
 * @param {Object} props
 * @param {string} [props.courseId] - Optional course ID for course-specific context
 * @param {string} [props.courseName] - Optional course name for display
 * @param {boolean} [props.isOpen] - Whether the chat panel is open
 * @param {Function} [props.onClose] - Callback when chat is closed
 * @param {Function} [props.onOpenSource] - Opens the lesson an answer refers to
 */
export default function ChatInterface({
  courseId,
  courseName,
  isOpen = true,
  onClose,
  onOpenSource,
}) {
  const [sessions, setSessions] = useState([]);
  const [activeSession, setActiveSession] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [streamingStatus, setStreamingStatus] = useState("");
  const [error, setError] = useState(null);
  const [showSessions, setShowSessions] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [sessionToDelete, setSessionToDelete] = useState(null);
  const messagesEndRef = useRef(null);
  const abortControllerRef = useRef(null);

  // Load sessions on mount
  useEffect(() => {
    loadSessions();
  }, [courseId]);

  // Scroll to bottom when messages change
  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  const loadSessions = async () => {
    try {
      const response = await getChatSessions(courseId);
      setSessions(response.data || []);
    } catch (err) {
      console.error("Failed to load sessions:", err);
      setError("Your earlier chats could not be loaded.");
    }
  };

  const loadSession = async (sessionId) => {
    try {
      setIsLoading(true);
      const response = await getChatSession(sessionId);
      setActiveSession(response.data.session);
      // Map DB messages to ensure consistent format for rendering
      const dbMessages = (response.data.messages || []).map((msg) => ({
        ...msg,
        id: msg.id || msg._id || Date.now().toString(),
        role: msg.role,
        content: msg.content,
        createdAt: msg.createdAt || msg.created_at,
        isStreaming: false,
      }));
      setMessages(dbMessages);
      setShowSessions(false);
    } catch (err) {
      console.error("Failed to load session:", err);
      setError("This chat could not be loaded.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleNewChat = () => {
    // Lazy creation: only reset local state, session is created on first message send
    setActiveSession(null);
    setMessages([]);
    setShowSessions(false);
    setError(null);
  };

  const handleDeleteSession = (sessionId, e) => {
    e.stopPropagation();
    setSessionToDelete(sessionId);
    setDeleteModalOpen(true);
  };

  const confirmDeleteSession = async () => {
    if (!sessionToDelete) return;

    try {
      await deleteChatSession(sessionToDelete);
      setSessions(sessions.filter((s) => s.id !== sessionToDelete));
      if (activeSession?.id === sessionToDelete) {
        setActiveSession(null);
        setMessages([]);
        setShowSessions(true);
      }
    } catch (err) {
      console.error("Failed to delete session:", err);
      setError("The chat could not be deleted.");
    } finally {
      setDeleteModalOpen(false);
      setSessionToDelete(null);
    }
  };

  const handleStop = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current();
      abortControllerRef.current = null;
      setIsLoading(false);
      setStreamingStatus("");

      // Update the last message to stop showing as streaming
      setMessages((prev) => {
        if (prev.length === 0) return prev;
        const newMessages = [...prev];
        const lastMsg = newMessages[newMessages.length - 1];
        if (lastMsg.role === 'assistant') {
          lastMsg.isStreaming = false;
        }
        return newMessages;
      });
    }
  };

  const handleSendMessage = (event) => {
    event.preventDefault();
    ask(input.trim());
  };

  const ask = async (userMessage) => {
    if (!userMessage || isLoading) return;
    setInput("");

    // Add user message to UI immediately
    const userMsg = {
      id: Date.now().toString(),
      role: "user",
      content: userMessage,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setIsLoading(true);
    setError(null);
    setStreamingStatus("");

    // Create placeholder for assistant message
    const assistantId = (Date.now() + 1).toString();
    setMessages((prev) => [
      ...prev,
      {
        id: assistantId,
        role: "assistant",
        content: "",
        createdAt: new Date().toISOString(),
        isStreaming: true,
      },
    ]);

    try {
      // If no active session, create one
      let sessionId = activeSession?.id;
      if (!sessionId) {
        const sessionResponse = await createChatSession({
          courseId,
          title: userMessage.substring(0, 50),
        });
        setActiveSession(sessionResponse.data);
        sessionId = sessionResponse.data.id;
        await loadSessions();
      }

      // Send streaming query to RAG
      // Store the abort function
      abortControllerRef.current = queryRagStream({
        query: userMessage,
        sessionId,
        topK: 5,
        filters: courseId ? { courseId } : undefined,
        onStatus: (status) => {
          setStreamingStatus(status);
        },
        onChunk: (text) => {
          setMessages((prev) =>
            prev.map((msg) =>
              msg.id === assistantId
                ? { ...msg, content: msg.content + text }
                : msg
            )
          );
        },
        onSources: (sources) => {
          setMessages((prev) => prev.map((msg) => (msg.id === assistantId ? { ...msg, sources } : msg)));
        },
        onError: (err) => {
          console.error("Streaming error:", err);
          setError(err.message || "The tutor could not answer. Please try again.");
          // Remove the empty assistant message on error
          setMessages((prev) => prev.filter((m) => m.id !== assistantId));
          setMessages((prev) => prev.filter((m) => m.id !== userMsg.id));
          setInput(userMessage);
          setIsLoading(false);
          setStreamingStatus("");
          abortControllerRef.current = null;
        },
        onDone: () => {
          // Mark message as complete
          setMessages((prev) =>
            prev.map((msg) =>
              msg.id === assistantId
                ? { ...msg, isStreaming: false }
                : msg
            )
          );
          setIsLoading(false);
          setStreamingStatus("");
          abortControllerRef.current = null;
        },
      });
    } catch (err) {
      console.error("Failed to get response:", err);
      setError(err.message || "The tutor could not answer. Please try again.");
      // Remove user message on error
      setMessages((prev) => prev.filter((m) => m.id !== userMsg.id));
      setMessages((prev) => prev.filter((m) => m.id !== assistantId));
      setInput(userMessage);
      setIsLoading(false);
      setStreamingStatus("");
    }
  };

  const handleBackToSessions = () => {
    setActiveSession(null);
    setMessages([]);
    setShowSessions(true);
    loadSessions(); // Reload to get accurate session list (only sessions with messages)
  };

  if (!isOpen) return null;

  return (
    <section aria-label="AI tutor" className="h-full flex flex-col">
      <header className="flex items-center gap-1 h-12 pl-4 pr-2 shrink-0 border-b border-line">
        <h2 className="flex-1 min-w-0 text-sm font-semibold truncate">{showSessions ? "Earlier chats" : activeSession?.title || "AI tutor"}</h2>
        {!showSessions && <IconButton label="Earlier chats" icon={History} onClick={handleBackToSessions} />}
        {(showSessions || messages.length > 0) && <IconButton label="New chat" icon={SquarePen} onClick={handleNewChat} disabled={isLoading} />}
        {onClose && <IconButton label="Close the tutor" icon={X} onClick={onClose} />}
      </header>

      {showSessions ? (
        <div className="flex-1 overflow-y-auto p-2">
          {sessions.length === 0 && <EmptyState icon={History} title="No earlier chats" description="Your questions about this course are kept here." />}
          <ul>
            {sessions.map((session) => (
              <li key={session.id} className="group flex items-center rounded-lg hover:bg-slate-50">
                <button onClick={() => loadSession(session.id)} className="flex-1 min-w-0 px-3 py-2.5 text-left">
                  <span className="block text-sm font-medium text-slate-900 truncate">{session.title}</span>
                  <span className="block text-xs text-slate-500">{new Date(session.lastActivityAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}</span>
                </button>
                <IconButton label={`Delete the chat ${session.title}`} icon={Trash2} onClick={(event) => handleDeleteSession(session.id, event)} className="mr-1.5" />
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <>
          <div className="flex-1 overflow-y-auto px-4 py-5">
            {messages.length === 0 && !isLoading && (
              <div className="min-h-full flex flex-col justify-end">
                <p className="text-lg font-semibold">What would you like to understand?</p>
                <p className="mt-1.5 text-sm text-slate-600 text-pretty">I answer from the lessons of {courseName || "your courses"} and show you where I found it. You can ask follow-up questions too.</p>
                <ul className="mt-5 space-y-2">
                  {STARTERS.map((question) => (
                    <li key={question}><button onClick={() => ask(question)} className="w-full px-3.5 py-2.5 rounded-lg border border-line text-left text-sm text-slate-700 hover:border-slate-300 hover:bg-slate-50 transition-colors">{question}</button></li>
                  ))}
                </ul>
              </div>
            )}
            <div className="space-y-5" aria-live="polite">
              {messages.map((msg) =>
                msg.role === "assistant" ? (
                  <AnswerText key={msg.id} text={msg.content} sources={msg.sources} isStreaming={msg.isStreaming} onOpenSource={onOpenSource} />
                ) : (
                  <p key={msg.id} className="ml-auto w-fit max-w-[88%] px-3.5 py-2 rounded-2xl rounded-br-md bg-[#224bd4] text-white text-[0.9375rem] whitespace-pre-wrap break-words">{msg.content}</p>
                )
              )}
              {isLoading && <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="w-4 h-4 animate-spin text-brand-600" aria-hidden="true" /> {streamingStatus || "Thinking"}</p>}
            </div>
            <div ref={messagesEndRef} />
          </div>
          <div className="shrink-0 p-3 border-t border-line">
            {error && <Notice className="mb-3">{error}</Notice>}
            <form onSubmit={handleSendMessage} className="flex items-end gap-2">
              <textarea
                rows={1}
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) handleSendMessage(event);
                }}
                aria-label="Your question"
                placeholder="Ask about this course"
                className="input flex-1 min-h-10 max-h-36 resize-none field-sizing-content"
              />
              {isLoading ? (
                <button type="button" onClick={handleStop} aria-label="Stop the answer" title="Stop" className="btn btn-secondary btn-icon h-10! w-10!"><Square className="fill-current" /></button>
              ) : (
                <button type="submit" disabled={!input.trim()} aria-label="Send" title="Send" className="btn btn-primary btn-icon h-10! w-10!"><ArrowUp /></button>
              )}
            </form>
          </div>
        </>
      )}
      <ConfirmationModal
        isOpen={deleteModalOpen}
        onClose={() => setDeleteModalOpen(false)}
        onConfirm={confirmDeleteSession}
        title="Delete this chat?"
        message="Its questions and answers are removed for good."
        confirmText="Delete"
        isDanger
      />
    </section>
  );
}
