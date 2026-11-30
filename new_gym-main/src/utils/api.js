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

export function isAdmin(user = getStoredUser()) {
  return !!user?.roles?.includes("ROLE_ADMIN");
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
