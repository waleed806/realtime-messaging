import { useEffect, useState } from "react";
import { authApi } from "./api";
import AuthPage from "./pages/AuthPage";
import ChatPage from "./pages/ChatPage";

export default function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Browser automatically sends the "chat_token" httpOnly cookie
    authApi
      .me()
      .then((data) => setUser(data.user))
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  function handleAuthSuccess(loggedInUser) {
    setUser(loggedInUser);
  }

  async function handleLogout() {
    await authApi.logout().catch(() => {});
    setUser(null);
  }

  if (loading) {
    return (
      <div className="auth-wrapper">
        <p style={{ color: "#6b7280" }}>Loading...</p>
      </div>
    );
  }

  if (!user) {
    return <AuthPage onAuthSuccess={handleAuthSuccess} />;
  }

  return <ChatPage user={user} onLogout={handleLogout} />;
}
