import { Fragment, useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import Axios from "axios";
import {
  Alert,
  Box,
  Chip,
  Fab,
  IconButton,
  Paper,
  Stack,
  TextField,
  Tooltip,
  Typography,
  Zoom,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import Iconify from "./Iconify";
import { api, can, errorMessage, getStoredUser, isMemberUser } from "../utils/api";

// AI assistant (Google Gemini, called through our API so the key stays on the server).
// Staff ask about the gym, members about their own membership and training.

const MAX_SENT = 20; // the server keeps the last 20 messages too
const storageKey = () => `assistant-chat-${getStoredUser()?.id || "anon"}`;

const loadChat = () => {
  try {
    return JSON.parse(sessionStorage.getItem(storageKey())) || [];
  } catch {
    return [];
  }
};

const suggestionsFor = () => {
  if (isMemberUser()) {
    return [
      "When does my membership end?",
      "How many times did I visit this month?",
      "Suggest a weekly workout for my goals",
      "What should I eat before training?",
    ];
  }
  return [
    can("reports.view") && "How is the gym doing this month?",
    can("members.view") && "Whose memberships expire soon?",
    can("payments.view") && "Who has pending dues?",
    "Which classes are on today?",
    "Compare our membership plans",
  ].filter(Boolean).slice(0, 4);
};

// Text with **bold** parts
Inline.propTypes = { text: PropTypes.string.isRequired };
function Inline({ text }) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") && part.length > 4 ? (
      <strong key={i}>{part.slice(2, -2)}</strong>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    )
  );
}

// Minimal, safe rendering of the model's markdown: paragraphs, "- " / "1. " lists, **bold**
Answer.propTypes = { text: PropTypes.string.isRequired };
function Answer({ text }) {
  const blocks = [];
  text.split("\n").forEach((rawLine) => {
    const line = rawLine.replace(/^#{1,6}\s+(.*)$/, "**$1**").trimEnd();
    const bullet = line.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)$/);
    const last = blocks[blocks.length - 1];
    if (bullet) {
      if (last?.type === "list") last.items.push(bullet[1]);
      else blocks.push({ type: "list", items: [bullet[1]] });
    } else if (line.trim()) {
      blocks.push({ type: "p", text: line });
    }
  });
  return blocks.map((b, i) =>
    b.type === "list" ? (
      <Box key={i} component="ul" sx={{ pl: 2.5, my: 0.5 }}>
        {b.items.map((item, j) => (
          <li key={j}>
            <Inline text={item} />
          </li>
        ))}
      </Box>
    ) : (
      <Typography key={i} variant="body2" sx={{ my: 0.5 }}>
        <Inline text={b.text} />
      </Typography>
    )
  );
}

Bubble.propTypes = {
  message: PropTypes.shape({ role: PropTypes.string, content: PropTypes.string }).isRequired,
};
function Bubble({ message }) {
  const mine = message.role === "user";
  return (
    <Stack direction="row" justifyContent={mine ? "flex-end" : "flex-start"}>
      <Box
        sx={{
          maxWidth: "85%",
          px: 1.5,
          py: 1,
          borderRadius: 2,
          typography: "body2",
          whiteSpace: mine ? "pre-wrap" : "normal",
          wordBreak: "break-word",
          ...(mine
            ? { bgcolor: "primary.main", color: "primary.contrastText", borderBottomRightRadius: 4 }
            : { bgcolor: "common.white", color: "text.primary", borderBottomLeftRadius: 4, boxShadow: (t) => t.customShadows?.z1 || t.shadows[1] }),
        }}
      >
        {mine ? message.content : <Answer text={message.content} />}
      </Box>
    </Stack>
  );
}

export default function AssistantChat() {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState(null); // { enabled, model } once checked
  const [messages, setMessages] = useState(loadChat);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const listRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    sessionStorage.setItem(storageKey(), JSON.stringify(messages));
  }, [messages]);

  useEffect(() => {
    if (!open) return;
    if (!status) {
      Axios.get(api("/api/assistant/status"))
        .then((r) => setStatus(r.data))
        .catch(() => setStatus({ enabled: false, unreachable: true }));
    }
    setTimeout(() => inputRef.current?.focus(), 150);
  }, [open, status]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, sending, error, open]);

  const send = async (text) => {
    const question = (text ?? input).trim();
    if (!question || sending) return;
    const next = [...messages, { role: "user", content: question }];
    setMessages(next);
    setInput("");
    setError("");
    setSending(true);
    try {
      const r = await Axios.post(api("/api/assistant/chat"), { messages: next.slice(-MAX_SENT) });
      setMessages((current) => [...current, { role: "assistant", content: r.data.reply }]);
    } catch (err) {
      setError(errorMessage(err, "The assistant could not answer"));
      // put the question back so it can be sent again
      setMessages((current) => current.slice(0, -1));
      setInput(question);
    } finally {
      setSending(false);
    }
  };

  const onKeyDown = (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      send();
    }
  };

  const newChat = () => {
    setMessages([]);
    setError("");
    inputRef.current?.focus();
  };

  const disabled = status && !status.enabled;

  return (
    <>
      <Zoom in={open}>
        <Paper
          elevation={12}
          role="dialog"
          aria-label="AI assistant"
          sx={{
            position: "fixed",
            zIndex: 1300,
            right: { xs: 12, sm: 24 },
            bottom: { xs: 84, sm: 96 },
            width: { xs: "calc(100vw - 24px)", sm: 400 },
            height: { xs: "calc(100vh - 160px)", sm: "min(600px, calc(100vh - 140px))" },
            display: "flex",
            flexDirection: "column",
            borderRadius: 2,
            overflow: "hidden",
          }}
        >
          {/* header */}
          <Stack
            direction="row"
            alignItems="center"
            spacing={1.5}
            sx={{ px: 2, py: 1.5, bgcolor: "primary.main", color: "primary.contrastText" }}
          >
            <Iconify icon="eva:message-circle-fill" width={24} height={24} />
            <Box sx={{ flexGrow: 1, minWidth: 0 }}>
              <Typography variant="subtitle1" noWrap>
                AI Assistant
              </Typography>
              <Typography variant="caption" sx={{ opacity: 0.8 }}>
                Powered by Google Gemini
              </Typography>
            </Box>
            <Tooltip title="New chat">
              <span>
                <IconButton color="inherit" size="small" onClick={newChat} disabled={!messages.length || sending} aria-label="New chat">
                  <Iconify icon="eva:refresh-fill" />
                </IconButton>
              </span>
            </Tooltip>
            <IconButton color="inherit" size="small" onClick={() => setOpen(false)} aria-label="Close assistant">
              <Iconify icon="eva:close-fill" />
            </IconButton>
          </Stack>

          {/* conversation */}
          <Stack ref={listRef} spacing={1.25} sx={{ flexGrow: 1, overflowY: "auto", p: 2, bgcolor: "background.default" }}>
            {disabled && (
              <Alert severity="info">
                {status.unreachable
                  ? "Cannot reach the server. Is the API running?"
                  : "The AI assistant is not set up yet. The gym owner needs to add a Gemini API key (GEMINI_API_KEY in server/.env) and restart the API."}
              </Alert>
            )}
            {!messages.length && !disabled && (
              <Box sx={{ textAlign: "center", pt: 2 }}>
                <Typography variant="subtitle1">Hi {getStoredUser()?.username || "there"}!</Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                  {isMemberUser()
                    ? "Ask about your membership, visits, the gym's classes, or training and nutrition."
                    : "Ask about members, memberships, attendance, classes and how the gym is doing."}
                </Typography>
                <Stack spacing={1} alignItems="center">
                  {suggestionsFor().map((s) => (
                    <Chip key={s} label={s} variant="outlined" color="primary" onClick={() => send(s)} sx={{ maxWidth: "100%" }} />
                  ))}
                </Stack>
              </Box>
            )}
            {messages.map((m, i) => (
              <Bubble key={i} message={m} />
            ))}
            {sending && (
              <Typography variant="body2" color="text.secondary" sx={{ fontStyle: "italic" }}>
                Thinking…
              </Typography>
            )}
            {error && (
              <Alert severity="error" onClose={() => setError("")}>
                {error}
              </Alert>
            )}
          </Stack>

          {/* input */}
          <Box sx={{ p: 1.5, borderTop: (t) => `1px solid ${t.palette.divider}` }}>
            <Stack direction="row" spacing={1} alignItems="flex-end">
              <TextField
                inputRef={inputRef}
                fullWidth
                multiline
                maxRows={4}
                size="small"
                placeholder={disabled ? "Assistant not available" : "Ask a question…"}
                value={input}
                onChange={(e) => setInput(e.target.value.slice(0, 2000))}
                onKeyDown={onKeyDown}
                disabled={Boolean(disabled)}
              />
              <IconButton
                color="primary"
                onClick={() => send()}
                disabled={!input.trim() || sending || Boolean(disabled)}
                aria-label="Send"
                sx={{ bgcolor: (t) => alpha(t.palette.primary.main, 0.08) }}
              >
                <Iconify icon="eva:paper-plane-fill" />
              </IconButton>
            </Stack>
            <Typography variant="caption" color="text.disabled" sx={{ display: "block", mt: 0.5 }}>
              AI answers can be wrong. Check important details in the app.
            </Typography>
          </Box>
        </Paper>
      </Zoom>

      <Tooltip title={open ? "Close assistant" : "AI assistant"} placement="left">
        <Fab
          color="primary"
          onClick={() => setOpen((o) => !o)}
          aria-label={open ? "Close AI assistant" : "Open AI assistant"}
          sx={{ position: "fixed", zIndex: 1300, right: { xs: 16, sm: 24 }, bottom: { xs: 16, sm: 24 } }}
        >
          <Iconify icon={open ? "eva:close-fill" : "eva:message-circle-fill"} width={26} height={26} />
        </Fab>
      </Tooltip>
    </>
  );
}
