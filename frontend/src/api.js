export const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";

async function request(path, options = {}) {
  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    credentials: "include", // Automatically send & receive httpOnly cookies
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
  const data = await res.json();
  if (!res.ok || !data.success) {
    throw new Error(data.error || "Request failed");
  }
  return data;
}

export const authApi = {
  register: (body) => request("/api/auth/register", { method: "POST", body: JSON.stringify(body) }),
  login: (body) => request("/api/auth/login", { method: "POST", body: JSON.stringify(body) }),
  logout: () => request("/api/auth/logout", { method: "POST" }),
  me: () => request("/api/auth/me"),
};

export const messagesApi = {
  getUsers: () => request("/api/messages/users"),
  getMessages: (peerId) => request(`/api/messages/${peerId}`),
  editMessage: (messageId, text) =>
    request(`/api/messages/${messageId}/edit`, { method: "PATCH", body: JSON.stringify({ text }) }),
  unsendMessage: (messageId) =>
    request(`/api/messages/${messageId}/unsend`, { method: "DELETE" }),
  reactMessage: (messageId, emoji) =>
    request(`/api/messages/${messageId}/react`, { method: "POST", body: JSON.stringify({ emoji }) }),
};
