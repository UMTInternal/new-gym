// Google Gemini (generateContent REST API). The key stays on the server: set GEMINI_API_KEY in
// server/.env (get one at https://aistudio.google.com/apikey). GEMINI_MODEL picks the model.
const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";
const DEFAULT_MODEL = "gemini-3.5-flash";
const TIMEOUT_MS = 45000;

const fail = (status, message) => Object.assign(new Error(message), { status, expose: true });

const apiKey = () => (process.env.GEMINI_API_KEY || "").trim();
const model = () => (process.env.GEMINI_MODEL || "").trim() || DEFAULT_MODEL;
const isConfigured = () => Boolean(apiKey());

// system: instructions + data; messages: [{ role: "user" | "assistant", content }]
// -> the model's reply as text
async function chat({ system, messages, temperature = 0.4, maxOutputTokens = 4096 }) {
  if (!isConfigured()) {
    throw fail(503, "The AI assistant is not set up yet. Add GEMINI_API_KEY to server/.env and restart the API.");
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  let response;
  try {
    response = await fetch(`${ENDPOINT}/${encodeURIComponent(model())}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey() },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: messages.map((m) => ({
          role: m.role === "assistant" ? "model" : "user",
          parts: [{ text: m.content }],
        })),
        // low thinking: fast answers, and thinking tokens (which count against maxOutputTokens) stay small
        generationConfig: { temperature, maxOutputTokens, thinkingConfig: { thinkingLevel: "low" } },
      }),
      signal: ctrl.signal,
    });
  } catch (err) {
    throw fail(504, err.name === "AbortError" ? "The AI assistant took too long to answer. Please try again." : "Cannot reach the AI service. Check the server's internet connection.");
  } finally {
    clearTimeout(timer);
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = data?.error?.message || `HTTP ${response.status}`;
    console.error(`Gemini error (${model()}): ${detail}`);
    if (response.status === 429) throw fail(429, "The AI assistant is busy (rate limit reached). Please wait a minute and try again.");
    if (response.status === 400 && /api key/i.test(detail)) throw fail(503, "The Gemini API key is not valid. Check GEMINI_API_KEY in server/.env.");
    if (response.status === 403) throw fail(503, "The Gemini API key was refused. Check GEMINI_API_KEY in server/.env.");
    if (response.status === 404) throw fail(503, `The Gemini model "${model()}" was not found. Check GEMINI_MODEL in server/.env.`);
    throw fail(502, "The AI service returned an error. Please try again.");
  }

  const candidate = data?.candidates?.[0];
  // leave out the model's own reasoning, if it sends any
  const text = (candidate?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || "").join("").trim();
  if (!text) {
    if (data?.promptFeedback?.blockReason || candidate?.finishReason === "SAFETY") {
      throw fail(422, "The AI assistant can't answer that question. Please rephrase it.");
    }
    throw fail(502, "The AI assistant returned an empty answer. Please try again.");
  }
  return text;
}

module.exports = { chat, isConfigured, model };
