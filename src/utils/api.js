import Axios from "axios";

// Base URL of the backend API (set REACT_APP_API_URL in .env)
export const API_URL = process.env.REACT_APP_API_URL;
export const api = (path) => `${API_URL}${path}`;

// The logged-in user saved by the login form ({ id, username, email, roles, accessToken })
export function getStoredUser() {
  try {
    return JSON.parse(localStorage.getItem("user"));
  } catch {
    return null;
  }
}

// The gym owner or the platform super admin
export function isAdmin(user = getStoredUser()) {
  return !!user?.roles?.some((r) => r === "ROLE_ADMIN" || r === "ROLE_SUPER_ADMIN");
}

// A member app login: sees only the member portal
export function isMemberUser(user = getStoredUser()) {
  return !!user?.roles?.length && user.roles.every((r) => r === "ROLE_MEMBER");
}

// Does the logged-in user's role allow this? (permissions come from sign-in / /api/auth/me;
// the server checks them again on every request)
export function can(permission, user = getStoredUser()) {
  return !!user?.permissions?.includes(permission);
}

export const roleLabel = (user = getStoredUser()) => user?.roleLabels?.[0] || (isMemberUser(user) ? "Member" : "Staff");

// Gym settings (currency, tax...), loaded once per session
let settings = { currency: "INR" };
export const getSettings = () => settings;
export const currency = () => settings.currency || "";
export const setSettings = (value) => {
  settings = { ...settings, ...value };
};

// Refresh the stored user's permissions and load the gym settings (app start and after login)
export async function loadSession() {
  const user = getStoredUser();
  if (!user?.accessToken) return;
  try {
    const me = await Axios.get(api("/api/auth/me"));
    localStorage.setItem("user", JSON.stringify({ ...user, ...me.data }));
    // members get the gym's details with their portal data instead
    if (!isMemberUser(me.data)) setSettings((await Axios.get(api("/api/settings"))).data);
  } catch (err) {
    // offline or expired token: the 401 interceptor handles a bad login
  }
}

// Open a PDF served by the API (needs the login token, so it is fetched rather than linked)
export async function openPdf(path) {
  const response = await Axios.get(api(path), { responseType: "blob" });
  window.open(URL.createObjectURL(response.data));
}

// Save a file the API sends (with the login token) under the given name
export async function downloadFile(path, filename) {
  const response = await Axios.get(api(path), { responseType: "blob" });
  const url = URL.createObjectURL(response.data);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// Every API request carries the login token
export function setAuthToken(token) {
  if (token) Axios.defaults.headers.common["x-access-token"] = token;
  else delete Axios.defaults.headers.common["x-access-token"];
}

export function logout() {
  localStorage.removeItem("user");
  setAuthToken(null);
}

let interceptorInstalled = false;

// Call once at startup: restores the token and sends the user back to the
// login page when the server rejects it (expired or signed with an old secret).
export function setupApi() {
  setAuthToken(getStoredUser()?.accessToken);
  if (interceptorInstalled) return;
  interceptorInstalled = true;
  Axios.interceptors.response.use(
    (response) => response,
    (error) => {
      if (error.response?.status === 401 && getStoredUser()) {
        logout();
        window.location.assign("/login");
      }
      return Promise.reject(error);
    }
  );
}

// A readable message for a failed request or a thrown validation Error
export function errorMessage(err, fallback = "Something went wrong. Please try again.") {
  if (err?.response?.data?.message) return err.response.data.message;
  if (err?.response) return `${fallback} (HTTP ${err.response.status})`;
  if (err?.request) return "Cannot reach the server. Is the API running?";
  return err?.message || fallback;
}

// Upload a picture for an existing record: path is e.g. "/upload/member"
export function uploadPicture(path, id, file) {
  const data = new FormData();
  data.append("id", id);
  data.append("image", file);
  return Axios.post(api(path), data);
}

// Only real URLs are usable as image sources (old records may hold {} here)
export const imageSrc = (value) => (typeof value === "string" && value ? value : undefined);

export const fullName = (person) =>
  person ? `${person.firstName || ""} ${person.lastName || ""}`.trim() : "";

export const initials = (text = "") =>
  text
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");
