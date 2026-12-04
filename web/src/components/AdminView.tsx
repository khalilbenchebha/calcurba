import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  ApiError,
  adminCreatePayment,
  adminDeletePayment,
  adminOverview,
  adminPayments,
  adminResetToken,
  adminSetPlan,
  adminUsers,
  getAdminToken,
  setAdminToken,
} from "../api";
import type { AdminOverview, Payment, UserResponse } from "../types";

const DAY_MS = 86_400_000;

function isoDate(offsetDays = 0): string {
  return new Date(Date.now() + offsetDays * DAY_MS).toISOString().slice(0, 10);
}

function toIso(value: string): string | null {
  return value ? `${value}T00:00:00Z` : null;
}

function dateInputValue(value: string | null): string {
  if (!value) {
    return isoDate(365);
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? isoDate(365) : parsed.toISOString().slice(0, 10);
}

function shortDate(value: string | null): string {
  if (!value) {
    return "—";
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? value
    : parsed.toLocaleDateString("fr-FR", { dateStyle: "medium" });
}

function money(cents: number, currency: string): string {
  try {
    return new Intl.NumberFormat("fr-FR", {
      style: "currency",
      currency: currency || "EUR",
    }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency || "EUR"}`;
  }
}

function messageOf(reason: unknown, fallback: string): string {
  if (reason instanceof ApiError) {
    return reason.message;
  }
  return reason instanceof Error ? reason.message : fallback;
}

interface PaymentFormState {
  amount: string;
  periodStart: string;
  periodEnd: string;
  method: string;
  reference: string;
  note: string;
  activatePro: boolean;
}

function defaultPayment(user: UserResponse | null): PaymentFormState {
  return {
    amount: "49.00",
    periodStart: isoDate(),
    periodEnd: dateInputValue(user?.plan_expires_at ?? null),
    method: "virement",
    reference: "",
    note: "",
    activatePro: true,
  };
}

export default function AdminView({ onBack }: { onBack: () => void }) {
  const [tokenInput, setTokenInput] = useState(getAdminToken() ?? "");
  const [token, setToken] = useState<string | null>(getAdminToken());
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [users, setUsers] = useState<UserResponse[]>([]);
  const [selected, setSelected] = useState<UserResponse | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [form, setForm] = useState<PaymentFormState>(defaultPayment(null));
  const [resetLink, setResetLink] = useState<string | null>(null);
  const [resetExpires, setResetExpires] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyUser, setBusyUser] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async (): Promise<UserResponse[] | null> => {
    if (!token) {
      return null;
    }
    setLoading(true);
    try {
      const [nextOverview, nextUsers] = await Promise.all([
        adminOverview(token),
        adminUsers(token),
      ]);
      setOverview(nextOverview);
      setUsers(nextUsers);
      setError(null);
      return nextUsers;
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 403) {
        setError("Jeton administrateur refusé.");
        setAdminToken(null);
        setToken(null);
      } else {
        setError(messageOf(reason, "Chargement de l'administration impossible."));
      }
      return null;
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  const loadPayments = async (user: UserResponse) => {
    if (!token) {
      return;
    }
    try {
      const next = await adminPayments(token, user.id);
      setPayments(next);
    } catch (reason) {
      setError(messageOf(reason, "Paiements indisponibles."));
    }
  };

  const handleConnect = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = tokenInput.trim();
    if (!trimmed) {
      return;
    }
    setAdminToken(trimmed);
    setToken(trimmed);
    setError(null);
    setNotice(null);
  };

  const handleDisconnect = () => {
    setAdminToken(null);
    setToken(null);
    setOverview(null);
    setUsers([]);
    setSelected(null);
    setPayments([]);
    setResetLink(null);
    setError(null);
    setNotice(null);
  };

  const handleSelect = async (user: UserResponse) => {
    setSelected(user);
    setForm(defaultPayment(user));
    setResetLink(null);
    setResetExpires(null);
    await loadPayments(user);
  };

  const refreshSelected = async (userId: string, nextUsers: UserResponse[]) => {
    const next = nextUsers.find((item) => item.id === userId) ?? null;
    setSelected(next);
    if (next) {
      setForm(defaultPayment(next));
      await loadPayments(next);
    }
  };

  const handlePlan = async (user: UserResponse, plan: "free" | "pro") => {
    if (!token) {
      return;
    }
    setBusyUser(user.id);
    try {
      const expires =
        plan === "pro"
          ? new Date(
              Math.max(
                Date.now(),
                user.plan_expires_at ? Date.parse(user.plan_expires_at) : 0
              ) + 365 * DAY_MS
            ).toISOString()
          : null;
      await adminSetPlan(token, user.id, plan, expires);
      setNotice(
        plan === "pro"
          ? `Plan Pro activé pour ${user.email} jusqu'au ${shortDate(expires)}.`
          : `Plan repassé en Free pour ${user.email}.`
      );
      const nextUsers = await load();
      if (nextUsers) {
        await refreshSelected(user.id, nextUsers);
      }
    } catch (reason) {
      setError(messageOf(reason, "Mise à jour du plan impossible."));
    } finally {
      setBusyUser(null);
    }
  };

  const handlePayment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!token || !selected) {
      return;
    }
    const amount = Number(form.amount.replace(",", "."));
    if (!Number.isFinite(amount) || amount < 0) {
      setError("Montant invalide.");
      return;
    }
    if (form.activatePro && !form.periodEnd) {
      setError("L'échéance est requise pour activer le plan Pro.");
      return;
    }
    setBusyUser(selected.id);
    try {
      await adminCreatePayment(token, selected.id, {
        amount_cents: Math.round(amount * 100),
        currency: "EUR",
        period_start: toIso(form.periodStart),
        period_end: toIso(form.periodEnd),
        method: form.method,
        reference: form.reference,
        note: form.note,
        activate_pro: form.activatePro,
      });
      setNotice(`Paiement enregistré pour ${selected.email}.`);
      const nextUsers = await load();
      if (nextUsers) {
        await refreshSelected(selected.id, nextUsers);
      }
    } catch (reason) {
      setError(messageOf(reason, "Enregistrement du paiement impossible."));
    } finally {
      setBusyUser(null);
    }
  };

  const handleDeletePayment = async (payment: Payment) => {
    if (!token) {
      return;
    }
    setBusyUser(payment.user_id);
    try {
      await adminDeletePayment(token, payment.id);
      setNotice("Paiement supprimé.");
      const nextUsers = await load();
      if (nextUsers) {
        await refreshSelected(payment.user_id, nextUsers);
      }
    } catch (reason) {
      setError(messageOf(reason, "Suppression du paiement impossible."));
    } finally {
      setBusyUser(null);
    }
  };

  const handleReset = async (user: UserResponse) => {
    if (!token) {
      return;
    }
    setBusyUser(user.id);
    try {
      const result = await adminResetToken(token, user.id);
      setResetLink(`${window.location.origin}/?reset=${result.token}`);
      setResetExpires(result.expires_at);
      setNotice(`Lien de réinitialisation généré pour ${user.email}.`);
    } catch (reason) {
      setError(messageOf(reason, "Génération du lien impossible."));
    } finally {
      setBusyUser(null);
    }
  };

  const handleCopy = async () => {
    if (!resetLink) {
      return;
    }
    try {
      await navigator.clipboard.writeText(resetLink);
      setNotice("Lien copié dans le presse-papiers.");
    } catch {
      setNotice("Copie automatique indisponible : sélectionnez le lien manuellement.");
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F8FA]">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[10px] uppercase tracking-[0.16em] text-ink-400">
              Calculatrice de l'urbaniste
            </p>
            <h1 className="font-display text-xl font-semibold text-ink-900">
              Administration
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn-secondary text-[11px]" onClick={onBack}>
              Retour à l'application
            </button>
            {token ? (
              <button
                type="button"
                className="btn-ghost text-[11px]"
                onClick={handleDisconnect}
              >
                Verrouiller
              </button>
            ) : null}
          </div>
        </div>

        {!token ? (
          <form className="card mt-6 max-w-xl p-5" onSubmit={handleConnect}>
            <h2 className="section-title">Jeton administrateur</h2>
            <p className="mt-2 text-[11px] leading-relaxed text-ink-500">
              L'administration est protégée par le jeton défini dans
              <span className="font-mono"> CALC_ADMIN_TOKEN</span>. Il reste stocké
              dans cette session de navigateur uniquement.
            </p>
            <label className="field-label mt-4" htmlFor="admin_token">
              Jeton
            </label>
            <input
              id="admin_token"
              type="password"
              className="field"
              autoComplete="off"
              value={tokenInput}
              onChange={(event) => setTokenInput(event.target.value)}
              placeholder="Jeton d'administration"
            />
            {error ? (
              <p className="mt-2 text-[11px] text-red-600">{error}</p>
            ) : null}
            <button type="submit" className="btn-primary mt-4 text-[11px]">
              Déverrouiller
            </button>
          </form>
        ) : (
          <div className="mt-6 space-y-4">
            {error ? (
              <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-[11px] text-red-700">
                {error}
              </div>
            ) : null}
            {notice ? (
              <div className="rounded-lg border border-moss-500/30 bg-moss-500/10 px-4 py-2 text-[11px] text-moss-600">
                {notice}
              </div>
            ) : null}

            {overview ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="card p-4">
                  <p className="text-[10px] uppercase tracking-[0.12em] text-ink-400">
                    Comptes
                  </p>
                  <p className="num mt-1 text-2xl font-semibold text-ink-900">
                    {overview.user_count}
                  </p>
                </div>
                <div className="card p-4">
                  <p className="text-[10px] uppercase tracking-[0.12em] text-ink-400">
                    Abonnés Pro actifs
                  </p>
                  <p className="num mt-1 text-2xl font-semibold text-[#2E8B57]">
                    {overview.pro_count}
                  </p>
                </div>
                <div className="card p-4">
                  <p className="text-[10px] uppercase tracking-[0.12em] text-ink-400">
                    Encaissé
                  </p>
                  <p className="num mt-1 text-2xl font-semibold text-ink-900">
                    {money(overview.payment_total_cents, overview.currency)}
                  </p>
                </div>
                <div className="card p-4">
                  <p className="text-[10px] uppercase tracking-[0.12em] text-ink-400">
                    Derniers paiements
                  </p>
                  <p className="num mt-1 text-2xl font-semibold text-ink-900">
                    {overview.recent_payments.length}
                  </p>
                </div>
              </div>
            ) : null}

            <div className="card overflow-hidden">
              <div className="flex items-center justify-between gap-2 border-b border-paper-200 px-4 py-3">
                <h2 className="section-title">Comptes utilisateurs</h2>
                <button
                  type="button"
                  className="btn-ghost text-[10px]"
                  onClick={() => void load()}
                  disabled={loading}
                >
                  Actualiser
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-left text-[11px]">
                  <thead>
                    <tr className="border-b border-paper-200 text-[9px] uppercase tracking-[0.1em] text-ink-400">
                      <th className="px-4 py-2 font-medium">E-mail</th>
                      <th className="px-4 py-2 font-medium">Plan</th>
                      <th className="px-4 py-2 font-medium">Échéance</th>
                      <th className="px-4 py-2 font-medium">Créé le</th>
                      <th className="px-4 py-2 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {users.map((user) => (
                      <tr
                        key={user.id}
                        className={`border-b border-paper-100 last:border-0 ${
                          selected?.id === user.id ? "bg-paper-50" : ""
                        }`}
                      >
                        <td className="px-4 py-2.5">
                          <button
                            type="button"
                            className="text-left font-mono text-ink-800 hover:underline"
                            onClick={() => void handleSelect(user)}
                          >
                            {user.email}
                          </button>
                          {!user.email_verified ? (
                            <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[9px] text-amber-700">
                              non vérifié
                            </span>
                          ) : null}
                        </td>
                        <td className="px-4 py-2.5">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.08em] ${
                              user.plan === "pro"
                                ? "bg-[#2E8B57]/15 text-[#2E8B57]"
                                : "bg-paper-200 text-ink-500"
                            }`}
                          >
                            {user.plan}
                          </span>
                        </td>
                        <td className="num px-4 py-2.5 text-ink-600">
                          {shortDate(user.plan_expires_at)}
                        </td>
                        <td className="num px-4 py-2.5 text-ink-500">
                          {shortDate(user.created_at)}
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="flex flex-wrap justify-end gap-1.5">
                            <button
                              type="button"
                              className="btn-secondary px-2 py-1 text-[10px]"
                              disabled={busyUser === user.id}
                              onClick={() => void handlePlan(user, "pro")}
                            >
                              Pro +12 mois
                            </button>
                            {user.plan === "pro" ? (
                              <button
                                type="button"
                                className="btn-ghost px-2 py-1 text-[10px]"
                                disabled={busyUser === user.id}
                                onClick={() => void handlePlan(user, "free")}
                              >
                                Free
                              </button>
                            ) : null}
                            <button
                              type="button"
                              className="btn-ghost px-2 py-1 text-[10px]"
                              disabled={busyUser === user.id}
                              onClick={() => void handleReset(user)}
                            >
                              Réinitialiser
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {users.length === 0 && !loading ? (
                      <tr>
                        <td className="px-4 py-6 text-center text-ink-400" colSpan={5}>
                          Aucun compte enregistré.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            </div>

            {resetLink ? (
              <div className="card p-4">
                <h2 className="section-title">Lien de réinitialisation</h2>
                <p className="mt-2 text-[11px] text-ink-500">
                  Lien à usage unique, valable jusqu'au {shortDate(resetExpires)}.
                  Transmettez-le par un canal sûr si l'e-mail n'est pas configuré.
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <input readOnly className="field flex-1 font-mono text-[10px]" value={resetLink} />
                  <button type="button" className="btn-secondary text-[10px]" onClick={() => void handleCopy()}>
                    Copier
                  </button>
                  <button type="button" className="btn-ghost text-[10px]" onClick={() => setResetLink(null)}>
                    Fermer
                  </button>
                </div>
              </div>
            ) : null}

            {selected ? (
              <div className="grid gap-4 lg:grid-cols-2">
                <form className="card p-4" onSubmit={handlePayment}>
                  <h2 className="section-title">Encaisser un paiement</h2>
                  <p className="mt-1 text-[11px] text-ink-500">
                    {selected.email} — plan {selected.plan}
                  </p>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="field-label" htmlFor="payment_amount">
                        Montant (EUR)
                      </label>
                      <input
                        id="payment_amount"
                        className="field"
                        inputMode="decimal"
                        value={form.amount}
                        onChange={(event) => setForm({ ...form, amount: event.target.value })}
                      />
                    </div>
                    <div>
                      <label className="field-label" htmlFor="payment_method">
                        Moyen
                      </label>
                      <input
                        id="payment_method"
                        className="field"
                        value={form.method}
                        onChange={(event) => setForm({ ...form, method: event.target.value })}
                      />
                    </div>
                    <div>
                      <label className="field-label" htmlFor="payment_start">
                        Début de période
                      </label>
                      <input
                        id="payment_start"
                        type="date"
                        className="field"
                        value={form.periodStart}
                        onChange={(event) => setForm({ ...form, periodStart: event.target.value })}
                      />
                    </div>
                    <div>
                      <label className="field-label" htmlFor="payment_end">
                        Fin de période
                      </label>
                      <input
                        id="payment_end"
                        type="date"
                        className="field"
                        value={form.periodEnd}
                        onChange={(event) => setForm({ ...form, periodEnd: event.target.value })}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="field-label" htmlFor="payment_reference">
                        Référence
                      </label>
                      <input
                        id="payment_reference"
                        className="field"
                        placeholder="Facture, virement, reçu…"
                        value={form.reference}
                        onChange={(event) => setForm({ ...form, reference: event.target.value })}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="field-label" htmlFor="payment_note">
                        Note interne
                      </label>
                      <input
                        id="payment_note"
                        className="field"
                        value={form.note}
                        onChange={(event) => setForm({ ...form, note: event.target.value })}
                      />
                    </div>
                  </div>
                  <label className="mt-3 flex items-center gap-2 text-[11px] text-ink-600">
                    <input
                      type="checkbox"
                      checked={form.activatePro}
                      onChange={(event) => setForm({ ...form, activatePro: event.target.checked })}
                    />
                    Activer / prolonger le plan Pro jusqu'à cette échéance
                  </label>
                  <div className="mt-4 flex items-center gap-2">
                    <button
                      type="submit"
                      className="btn-primary text-[11px]"
                      disabled={busyUser === selected.id}
                    >
                      Enregistrer le paiement
                    </button>
                    <button
                      type="button"
                      className="btn-ghost text-[11px]"
                      onClick={() => void handleSelect(selected)}
                    >
                      Réinitialiser
                    </button>
                  </div>
                </form>

                <div className="card p-4">
                  <h2 className="section-title">Historique des paiements</h2>
                  {payments.length === 0 ? (
                    <p className="mt-3 text-[11px] text-ink-500">
                      Aucun paiement enregistré pour ce compte.
                    </p>
                  ) : (
                    <ul className="mt-3 divide-y divide-paper-200">
                      {payments.map((payment) => (
                        <li key={payment.id} className="flex items-start justify-between gap-3 py-2">
                          <div>
                            <p className="num text-[12px] font-medium text-ink-800">
                              {money(payment.amount_cents, payment.currency)}
                              <span className="ml-2 font-sans text-[10px] font-normal text-ink-500">
                                {payment.method || "—"}
                              </span>
                            </p>
                            <p className="text-[10px] text-ink-500">
                              {shortDate(payment.period_start)} → {shortDate(payment.period_end)}
                              {payment.reference ? ` · ${payment.reference}` : ""}
                            </p>
                          </div>
                          <button
                            type="button"
                            className="btn-ghost px-1.5 py-1 text-[10px] text-red-600"
                            disabled={busyUser === payment.user_id}
                            onClick={() => void handleDeletePayment(payment)}
                          >
                            Supprimer
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-ink-500">
                Sélectionnez un compte pour encaisser un paiement et consulter son historique.
              </p>
            )}

            {overview && overview.recent_payments.length > 0 ? (
              <div className="card p-4">
                <h2 className="section-title">Derniers encaissements</h2>
                <ul className="mt-2 divide-y divide-paper-200">
                  {overview.recent_payments.map((payment) => (
                    <li
                      key={payment.id}
                      className="flex items-center justify-between gap-3 py-1.5 text-[11px]"
                    >
                      <span className="font-mono text-ink-700">{payment.email}</span>
                      <span className="num text-ink-800">
                        {money(payment.amount_cents, payment.currency)}
                      </span>
                      <span className="text-ink-400">{shortDate(payment.created_at)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
