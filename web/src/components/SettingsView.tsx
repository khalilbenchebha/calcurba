import { useState, type FormEvent } from "react";
import type { ProfileResponse, UserResponse } from "../types";

interface SettingsViewProps {
  profile: ProfileResponse | null;
  user: UserResponse | null;
  aiConfigured: boolean;
  aiProvider: string | null;
  aiModel: string | null;
  onLogout: () => void;
  onOpenAdmin: () => void;
  onChangePassword: (currentPassword: string, newPassword: string) => Promise<void>;
}

function formatDateTime(value: string | null): string {
  if (!value) {
    return "—";
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? value
    : parsed.toLocaleDateString("fr-FR", { dateStyle: "long" });
}

export default function SettingsView({
  profile,
  user,
  aiConfigured,
  aiProvider,
  aiModel,
  onLogout,
  onOpenAdmin,
  onChangePassword,
}: SettingsViewProps) {
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordNotice, setPasswordNotice] = useState<string | null>(null);

  const submitPassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPasswordError(null);
    setPasswordNotice(null);
    if (newPassword.length < 8) {
      setPasswordError("Le nouveau mot de passe doit contenir au moins 8 caractères.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("La confirmation ne correspond pas au nouveau mot de passe.");
      return;
    }
    setPasswordBusy(true);
    try {
      await onChangePassword(currentPassword, newPassword);
      setPasswordNotice("Mot de passe mis à jour. Les autres sessions ont été déconnectées.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordOpen(false);
    } catch (reason) {
      setPasswordError(
        reason instanceof Error ? reason.message : "Modification impossible."
      );
    } finally {
      setPasswordBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <h1 className="font-display text-xl font-semibold text-ink-900">Paramètres</h1>

      <div className="card p-5">
        <h2 className="section-title">Compte &amp; plan</h2>
        {user ? (
          <dl className="mt-3 space-y-2 text-[11px]">
            <div className="flex justify-between gap-2 border-b border-paper-200 pb-2">
              <dt className="text-ink-600">E-mail</dt>
              <dd className="font-mono text-ink-800">
                {user.email}
                {user.email_verified ? (
                  <span className="ml-2 rounded bg-[#2E8B57]/15 px-1.5 py-0.5 text-[9px] text-[#2E8B57]">
                    vérifié
                  </span>
                ) : (
                  <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[9px] text-amber-700">
                    non vérifié
                  </span>
                )}
              </dd>
            </div>
            <div className="flex justify-between gap-2 border-b border-paper-200 pb-2">
              <dt className="text-ink-600">Plan</dt>
              <dd>
                <span
                  className={`rounded-full px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.08em] ${
                    user.plan === "pro"
                      ? "bg-[#2E8B57]/15 text-[#2E8B57]"
                      : "bg-paper-200 text-ink-500"
                  }`}
                >
                  {user.plan}
                </span>
              </dd>
            </div>
            <div className="flex justify-between gap-2 border-b border-paper-200 pb-2">
              <dt className="text-ink-600">Abonnement depuis</dt>
              <dd className="text-ink-800">{formatDateTime(user.plan_started_at)}</dd>
            </div>
            <div className="flex justify-between gap-2 border-b border-paper-200 pb-2">
              <dt className="text-ink-600">Échéance</dt>
              <dd className="text-ink-800">{formatDateTime(user.plan_expires_at)}</dd>
            </div>
            <div className="flex justify-between gap-2 border-b border-paper-200 pb-2">
              <dt className="text-ink-600">Compte créé le</dt>
              <dd className="text-ink-800">{formatDateTime(user.created_at)}</dd>
            </div>
          </dl>
        ) : (
          <p className="mt-3 text-[11px] text-ink-500">
            Mode anonyme — les scénarios sont rattachés à cet appareil uniquement.
            Créez un compte pour les retrouver sur tous vos postes.
          </p>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-paper-100 px-3 py-1 text-[10px] text-ink-500">
            {user?.plan === "pro"
              ? "Assistance prioritaire incluse"
              : "Activation Pro manuelle par l'administrateur"}
          </span>
          {user ? (
            <>
              <button
                type="button"
                className="btn-secondary text-[11px]"
                onClick={() => {
                  setPasswordOpen((open) => !open);
                  setPasswordError(null);
                  setPasswordNotice(null);
                }}
              >
                Changer le mot de passe
              </button>
              <button type="button" className="btn-ghost text-[11px]" onClick={onLogout}>
                Se déconnecter
              </button>
            </>
          ) : null}
        </div>

        {passwordNotice ? (
          <p className="mt-3 text-[11px] text-moss-600">{passwordNotice}</p>
        ) : null}

        {user && passwordOpen ? (
          <form className="mt-4 rounded-lg border border-paper-200 bg-paper-50/60 p-4" onSubmit={submitPassword}>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="field-label" htmlFor="current_password">
                  Mot de passe actuel
                </label>
                <input
                  id="current_password"
                  type="password"
                  autoComplete="current-password"
                  className="field"
                  value={currentPassword}
                  onChange={(event) => setCurrentPassword(event.target.value)}
                />
              </div>
              <div>
                <label className="field-label" htmlFor="new_password">
                  Nouveau mot de passe
                </label>
                <input
                  id="new_password"
                  type="password"
                  autoComplete="new-password"
                  className="field"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                />
              </div>
              <div>
                <label className="field-label" htmlFor="confirm_password">
                  Confirmation
                </label>
                <input
                  id="confirm_password"
                  type="password"
                  autoComplete="new-password"
                  className="field"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                />
              </div>
            </div>
            {passwordError ? (
              <p className="mt-2 text-[11px] text-red-600">{passwordError}</p>
            ) : null}
            <div className="mt-3 flex items-center gap-2">
              <button type="submit" className="btn-primary text-[11px]" disabled={passwordBusy}>
                Mettre à jour
              </button>
              <button
                type="button"
                className="btn-ghost text-[11px]"
                onClick={() => setPasswordOpen(false)}
              >
                Annuler
              </button>
            </div>
            <p className="mt-2 text-[10px] text-ink-400">
              Les autres sessions seront déconnectées ; cette session reste active.
            </p>
          </form>
        ) : null}
      </div>

      <div className="card p-5">
        <h2 className="section-title">Administration auto-hébergée</h2>
        <p className="mt-2 text-[11px] leading-relaxed text-ink-500">
          Gérer les comptes, les plans Free/Pro, les paiements manuels et les liens
          de réinitialisation. La console demande le jeton
          <span className="font-mono"> CALC_ADMIN_TOKEN</span> configuré sur le serveur.
        </p>
        <button type="button" className="btn-secondary mt-3 text-[11px]" onClick={onOpenAdmin}>
          Ouvrir la console d'administration
        </button>
      </div>

      <div className="card p-5">
        <h2 className="section-title">Profil de règles</h2>
        {profile ? (
          <dl className="mt-3 space-y-2 text-[11px]">
            <div className="flex justify-between gap-2 border-b border-paper-200 pb-2">
              <dt className="text-ink-600">Profil</dt>
              <dd className="font-mono text-ink-800">{profile.profile_id}</dd>
            </div>
            <div className="flex justify-between gap-2 border-b border-paper-200 pb-2">
              <dt className="text-ink-600">Version</dt>
              <dd className="font-mono text-ink-800">{profile.version}</dd>
            </div>
            <div className="flex justify-between gap-2 border-b border-paper-200 pb-2">
              <dt className="text-ink-600">Source</dt>
              <dd className="text-right text-ink-800">
                {profile.source.author}, {profile.source.title},{" "}
                {profile.source.publisher}, {profile.source.year}
              </dd>
            </div>
            <div className="flex justify-between gap-2 border-b border-paper-200 pb-2">
              <dt className="text-ink-600">Page citations vérifiées</dt>
              <dd className="text-ink-800">{String(profile.source.page_citations_verified)}</dd>
            </div>
          </dl>
        ) : (
          <p className="mt-3 text-[11px] text-ink-500">Profil indisponible.</p>
        )}
        <p className="mt-3 text-[10px] leading-relaxed text-ink-500">
          {profile?.disclaimer ?? ""}
        </p>
      </div>

      <div className="card p-5">
        <h2 className="section-title">Fournisseur IA</h2>
        <dl className="mt-3 space-y-2 text-[11px]">
          <div className="flex justify-between gap-2 border-b border-paper-200 pb-2">
            <dt className="text-ink-600">État</dt>
            <dd className="text-ink-800">{aiConfigured ? "Configuré" : "Non configuré"}</dd>
          </div>
          <div className="flex justify-between gap-2 border-b border-paper-200 pb-2">
            <dt className="text-ink-600">Fournisseur</dt>
            <dd className="font-mono text-ink-800">{aiProvider ?? "—"}</dd>
          </div>
          <div className="flex justify-between gap-2 border-b border-paper-200 pb-2">
            <dt className="text-ink-600">Modèle</dt>
            <dd className="font-mono text-ink-800">{aiModel ?? "—"}</dd>
          </div>
        </dl>
        <p className="mt-3 text-[10px] leading-relaxed text-ink-500">
          Sans fournisseur IA, la lecture pédagogique utilise le repli déterministe.
        </p>
      </div>
    </div>
  );
}
