import { useState, useEffect, useRef } from "react";
import "./RideChatBox.css";

const RIDER_PRESETS = [
  "I'm at the main gate",
  "Please call when here",
  "Arriving in 2 mins",
  "Look for me near entrance"
];

const DRIVER_PRESETS = [
  "Arriving in 2 mins",
  "I'm at pickup point",
  "Light traffic ahead",
  "Wait at main gate"
];

export default function RideChatBox({
  messages = [],
  currentRole = "rider", // "rider" | "driver"
  peerName = "Captain",
  onSendMessage
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [lastSeenCount, setLastSeenCount] = useState(messages.length);
  const scrollRef = useRef(null);

  const presets = currentRole === "driver" ? DRIVER_PRESETS : RIDER_PRESETS;
  const unreadCount = open ? 0 : Math.max(messages.length - lastSeenCount, 0);

  useEffect(() => {
    if (open && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [open, messages.length]);

  const handleToggle = () => {
    setOpen((prev) => {
      const next = !prev;
      if (next) {
        setLastSeenCount(messages.length);
      }
      return next;
    });
  };

  const submitText = (textToSend) => {
    const clean = String(textToSend || "").trim();
    if (!clean) return;
    onSendMessage?.(clean);
    setDraft("");
    setLastSeenCount(messages.length + 1);
  };

  return (
    <div className={`ride-chat-box ${open ? "is-open" : ""}`}>
      <button type="button" className="ride-chat-header" onClick={handleToggle}>
        <span className="chat-title-cluster">
          <span>💬</span>
          <span>Chat with {peerName}</span>
          <span className="chat-privacy-tag">🔒 Number Masked</span>
        </span>
        <span className="chat-header-right">
          {unreadCount > 0 && <span className="chat-unread-pill">{unreadCount} new</span>}
          <span className="chat-caret">{open ? "⌄" : "⌃"}</span>
        </span>
      </button>

      {open && (
        <div className="ride-chat-body">
          <div className="chat-messages-list" ref={scrollRef}>
            {messages.length === 0 ? (
              <div className="chat-empty-hint">
                Send a quick message below without sharing your phone number.
              </div>
            ) : (
              messages.map((msg, idx) => {
                const isSelf = msg.senderRole === currentRole;
                return (
                  <div
                    key={msg.id || `${idx}-${msg.timestamp}`}
                    className={`chat-bubble ${isSelf ? "self" : "peer"}`}
                  >
                    <p>{msg.text}</p>
                  </div>
                );
              })
            )}
          </div>

          <div className="chat-presets-row">
            {presets.map((chip) => (
              <button
                key={chip}
                type="button"
                className="chat-preset-chip"
                onClick={() => submitText(chip)}
              >
                {chip}
              </button>
            ))}
          </div>

          <form
            className="chat-input-row"
            onSubmit={(e) => {
              e.preventDefault();
              submitText(draft);
            }}
          >
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Type a message..."
              maxLength={240}
            />
            <button type="submit" disabled={!draft.trim()}>
              Send
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
