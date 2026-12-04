import { useState, type FormEvent } from "react";
import { apiResetPassword } from "../api";

interface ResetPasswordViewProps {
  token: string;
  onDone: () => void;
  onCancel: () => void;
}

export default function ResetPasswordView({
  token,
  onDone,
  onCancel,
}: ResetPasswordViewProps) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError("Le mot de passe doit contenir au moins 8 caractères.");
      return;
    }
    if (password !== confirm) {
      setError("La confirmation ne correspond pas.");
      return;
    }
    setBusy(true);
    try {
      await apiResetPassword(token, password);
      onDone();
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Réinitialisation impossible."
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F6F8FA] px-4 py-10">
      <div className="card w-full max-w-md p-6">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-400">
          Calculatrice de l'urbaniste
        </p>
        <h1 className="mt-2 font-display text-2xl font-semibold text-ink-900">
          Nouveau mot de passe
        </h1>
        <p className="mt-2 text-[11px] leading-relaxed text-ink-400">
          Choisissez un nouveau mot de passe. Ce lien est à usage unique et les
          sessions ouvertes seront déconnectées.
        </p>
        <form className="mt-5 space-y-3" onSubmit={handleSubmit}>
          <div>
            <label className="field-label" htmlFor="reset_password">
              Nouveau mot de passe
            </label>
            <input
              id="reset_password"
              type="password"
              autoComplete="new-password"
              className="field"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              minLength={8}
              required
            />
          </div>
          <div>
            <label className="field-label" htmlFor="reset_confirm">
              Confirmation
            </label>
            <input
              id="reset_confirm"
              type="password"
              autoComplete="new-password"
              className="field"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              minLength={8}
              required
            />
          </div>
          {error ? (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-red-700">
              {error}
            </p>
          ) : null}
          <button type="submit" className="btn-primary w-full text-xs" disabled={busy}>
            {busy ? "Enregistrement…" : "Enregistrer le mot de passe"}
          </button>
        </form>
        <p className="mt-4 text-center">
          <button type="button" className="btn-ghost text-[11px]" onClick={onCancel}>
            Annuler
          </button>
        </p>
      </div>
    </div>
  );
}
