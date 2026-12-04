import { useState, type FormEvent } from "react";

interface AuthScreenProps {
  loading: boolean;
  error: string | null;
  notice: string | null;
  onLogin: (email: string, password: string) => Promise<void>;
  onRegister: (email: string, password: string) => Promise<void>;
  onForgotPassword: (email: string) => Promise<void>;
  onContinueAnonymous: () => void;
}

export default function AuthScreen({
  loading,
  error,
  notice,
  onLogin,
  onRegister,
  onForgotPassword,
  onContinueAnonymous,
}: AuthScreenProps) {
  const [mode, setMode] = useState<"login" | "register" | "forgot">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      return;
    }
    if (mode === "forgot") {
      void onForgotPassword(trimmedEmail);
      return;
    }
    if (!password) {
      return;
    }
    if (mode === "login") {
      void onLogin(trimmedEmail, password);
      return;
    }
    void onRegister(trimmedEmail, password);
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F6F8FA] px-4 py-10">
      <div className="card w-full max-w-md p-6">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-400">
          Calculatrice de l'urbaniste
        </p>
        <h1 className="mt-2 font-display text-2xl font-semibold text-ink-900">
          Compte professionnel
        </h1>
        <p className="mt-2 text-[11px] leading-relaxed text-ink-400">
          Créez un compte ou connectez-vous pour isoler vos scénarios dans un
          espace dédié. L'outil reste un outil pédagogique et déterministe.
        </p>

        {mode === "forgot" ? (
          <button
            type="button"
            className="btn-ghost mt-3 px-0 text-[11px]"
            onClick={() => setMode("login")}
            disabled={loading}
          >
            ← Retour à la connexion
          </button>
        ) : (
          <div className="mt-5 grid grid-cols-2 gap-2 rounded-lg border border-paper-300 bg-paper-50 p-1">
            <button
              type="button"
              className={`rounded-md px-3 py-2 text-xs font-semibold transition ${
                mode === "login"
                  ? "bg-ink-800 text-paper-50"
                  : "text-ink-600 hover:bg-ink-50"
              }`}
              onClick={() => setMode("login")}
              disabled={loading}
            >
              Connexion
            </button>
            <button
              type="button"
              className={`rounded-md px-3 py-2 text-xs font-semibold transition ${
                mode === "register"
                  ? "bg-ink-800 text-paper-50"
                  : "text-ink-600 hover:bg-ink-50"
              }`}
              onClick={() => setMode("register")}
              disabled={loading}
            >
              Inscription
            </button>
          </div>
        )}

        <form className="mt-5 space-y-3" onSubmit={handleSubmit}>
          <div>
            <label className="field-label" htmlFor="auth_email">
              E-mail
            </label>
            <input
              id="auth_email"
              className="field"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="urbaniste@example.com"
              required
            />
          </div>
          {mode !== "forgot" ? (
            <div>
              <label className="field-label" htmlFor="auth_password">
                Mot de passe
              </label>
              <input
                id="auth_password"
                className="field"
                type="password"
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="8 caractères minimum"
                required
                minLength={8}
              />
            </div>
          ) : null}

          {error ? (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-red-700">
              {error}
            </p>
          ) : null}
          {notice ? (
            <p className="rounded-lg border border-moss-500/30 bg-moss-500/10 px-3 py-2 text-[11px] text-moss-600">
              {notice}
            </p>
          ) : null}

          <button
            type="submit"
            className="btn-primary w-full text-xs"
            disabled={loading}
          >
            {loading ? (
              <>
                <span className="h-3 w-3 animate-spin rounded-full border border-paper-50 border-t-transparent" />
                Traitement…
              </>
            ) : mode === "login" ? (
              "Se connecter"
            ) : mode === "register" ? (
              "Créer le compte"
            ) : (
              "Envoyer le lien de réinitialisation"
            )}
          </button>
        </form>

        {mode !== "forgot" ? (
          <div className="mt-4">
            <div className="flex items-center gap-3 text-[11px] text-ink-400">
              <span className="h-px flex-1 bg-paper-300" />
              ou
              <span className="h-px flex-1 bg-paper-300" />
            </div>
            <button
              type="button"
              className="btn-secondary mt-3 w-full text-xs"
              disabled={loading}
              onClick={() => {
                window.location.href = "/api/auth/google/login";
              }}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="#FBBC5" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
              </svg>
              Continuer avec Google
            </button>
          </div>
        ) : null}

        {mode === "login" ? (
          <p className="mt-3 text-center">
            <button
              type="button"
              className="btn-ghost text-[11px]"
              onClick={() => setMode("forgot")}
              disabled={loading}
            >
              Mot de passe oublié ?
            </button>
          </p>
        ) : null}

        <p className="mt-4 text-center">
          <button
            type="button"
            className="btn-ghost text-[11px]"
            onClick={onContinueAnonymous}
            disabled={loading}
          >
            Continuer en mode anonyme
          </button>
        </p>
      </div>
    </div>
  );
}
