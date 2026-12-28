import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import "./LoginPage.css";

export default function LoginPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await login(username, password);
      navigate("/dashboard");
    } catch (err) {
      setError("Invalid username or password.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-bg" aria-hidden="true" />
      <div className="login-overlay" aria-hidden="true" />

      <div className="login-center">
        <div className="login-wrap">
          <div className="login-brand">
            <div className="login-brand-mark">P</div>
            <p className="login-brand-name">ProcureIQ</p>
            <p className="login-brand-tag">Restaurant Procurement Platform</p>
          </div>

          <div className="login-card">
            <h1>Welcome back</h1>
            <p className="login-subtitle">Sign in to your workspace</p>

            <form onSubmit={handleSubmit}>
              <div className="login-field">
                <label>Username</label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Enter your username"
                  required
                  autoFocus
                />
              </div>

              <div className="login-field">
                <label>Password</label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  required
                />
              </div>

              {error && <div className="login-error">⚠ {error}</div>}

              <button type="submit" className="login-button" disabled={loading}>
                {loading ? "Logging in..." : "Log In"}
              </button>
            </form>

            <div className="login-card-meta">Secure access for your procurement team</div>
          </div>

          <p className="login-footer">© ProcureIQ</p>
        </div>
      </div>
    </div>
  );
}
