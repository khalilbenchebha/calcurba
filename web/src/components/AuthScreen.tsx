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
