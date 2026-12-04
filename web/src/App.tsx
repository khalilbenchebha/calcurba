import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, apiChangePassword, apiFetch, apiForgotPassword, apiLogin, apiLogout, apiMe, apiRegister, apiVerifyEmail, downloadExport, getAuthToken, setAuthToken } from "./api";
import type {
  AICommentary,
  AuthResponse,
  CalculationResult,
  ExplainResponse,
  Inputs,
  ProfileResponse,
  ScenarioDetail,
  ScenarioSummary,
  UserResponse,
} from "./types";
import {
  METRIC_LABELS,
  METRIC_ORDER,
  formatDate,
  formatMetric,
  formatNumber,
  metricLabel,
} from "./format";
import InputPanel from "./components/InputPanel";
import ResultCard from "./components/ResultCard";
import BalanceChart from "./components/BalanceChart";
import CoherenceList from "./components/CoherenceList";
import AICommentaryPanel from "./components/AICommentaryPanel";
import FormulaModal from "./components/FormulaModal";
import Modal from "./components/Modal";
import ScenarioCompare from "./components/ScenarioCompare";
import ShareView from "./components/ShareView";
import SaaSDashboard from "./components/SaaSDashboard";
import LibraryView from "./components/LibraryView";
import AssistantView from "./components/AssistantView";
import ReportsView from "./components/ReportsView";
import ProjectsView from "./components/ProjectsView";
import SettingsView from "./components/SettingsView";
import AdminView from "./components/AdminView";
import ResetPasswordView from "./components/ResetPasswordView";
import AuthScreen from "./components/AuthScreen";
import CalculatorsView from "./components/CalculatorsView";
import MapView from "./components/MapView";
import PlanView from "./components/PlanView";

const DEFAULT_INPUTS: Inputs = {
  population: 1000,
  tol: 2.5,
  site_area_m2: 100_000,
  cos: 1.0,
  ces: 0.35,
  green_m2_per_inhabitant: null,
  facilities_m2_per_inhabitant: null,
  allocations: {
    green_space: { mode: "norm", manual_m2: null },
    facilities: { mode: "norm", manual_m2: null, ventilation: [] },
    roads: {
      mode: "manual",
      manual_m2: 15_000,
      ratio_of_site: null,
      frame_grid: {
        block_width_m: 80,
        block_depth_m: 60,
        road_width_m: 12,
        orientation_deg: null,
      },
    },
    other: { enabled: false, items: [] },
  },
};

const SECONDARY_KEYS = [
  "green_required_m2",
  "green_allocated_m2",
  "facilities_required_m2",
  "facilities_allocated_m2",
  "roads_m2",
  "allocated_total_m2",
  "balance_remainder_m2",
  "balance_remainder_pct",
];

interface Toast {
  message: string;
  tone: "info" | "error" | "success";
}

export default function App() {
  const shareToken = useMemo(() => {
    const match = window.location.pathname.match(/^\/share\/([^/]+)\/?$/);
    return match ? decodeURIComponent(match[1]) : null;
  }, []);

  const [profile, setProfile] = useState<ProfileResponse | null>(null);
  const [inputs, setInputs] = useState<Inputs>(DEFAULT_INPUTS);
  const [result, setResult] = useState<CalculationResult | null>(null);
  const [calculating, setCalculating] = useState(true);
  const [calcError, setCalcError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const [commentary, setCommentary] = useState<AICommentary | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const [scenarios, setScenarios] = useState<ScenarioSummary[]>([]);
  const [currentScenarioId, setCurrentScenarioId] = useState<string | null>(null);
  const [scenarioName, setScenarioName] = useState("Scénario de référence");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);

  const [shareLink, setShareLink] = useState<string | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [showCompare, setShowCompare] = useState(true);
  const [formulaKey, setFormulaKey] = useState<string | null>(null);
  const [section, setSection] = useState<string>("dashboard");
  const [navHistory, setNavHistory] = useState<string[]>([]);
  const sectionRef = useRef(section);
  sectionRef.current = section;
  const [activeCalculator, setActiveCalculator] = useState<string | null>(null);
  const [mapScenarioId, setMapScenarioId] = useState<string | null>(null);
  const [planScenarioId, setPlanScenarioId] = useState<string | null>(null);
  const [user, setUser] = useState<UserResponse | null>(null);
  const [token, setToken] = useState<string | null>(() => getAuthToken());
  const [anonymous, setAnonymous] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [resetToken, setResetToken] = useState<string | null>(() => {
    return new URLSearchParams(window.location.search).get("reset");
  });
  const [verifyToken] = useState<string | null>(() => {
    return new URLSearchParams(window.location.search).get("verify");
  });
  const [authTokenFromUrl] = useState<string | null>(() => {
    return new URLSearchParams(window.location.search).get("auth_token");
  });
  const [authErrorFromUrl] = useState<string | null>(() => {
    return new URLSearchParams(window.location.search).get("auth_error");
  });

  const notify = useCallback(
    (message: string, tone: Toast["tone"] = "info") => {
      setToast({ message, tone });
    },
    []
  );

  useEffect(() => {
    if (!toast) {
      return undefined;
    }
    const timer = window.setTimeout(() => setToast(null), 3800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!verifyToken) {
      return undefined;
    }
    let cancelled = false;
    const cleanUrl = () => {
      window.history.replaceState({}, "", window.location.pathname);
    };
    apiVerifyEmail(verifyToken)
      .then(() => {
        if (cancelled) {
          return;
        }
        cleanUrl();
        setAuthError(null);
        setAuthNotice("Adresse e-mail vérifiée. Vous pouvez vous connecter.");
        const current = getAuthToken();
        if (current) {
          apiMe(current)
            .then((me) => {
              if (!cancelled) {
                setUser(me);
              }
            })
            .catch(() => undefined);
        }
      })
      .catch((reason: unknown) => {
        if (cancelled) {
          return;
        }
        cleanUrl();
        setAuthError(
          reason instanceof Error
            ? reason.message
            : "Lien de vérification invalide ou expiré."
        );
      });
    return () => {
      cancelled = true;
    };
  }, [verifyToken]);

  useEffect(() => {
    if (!authTokenFromUrl && !authErrorFromUrl) return;
    window.history.replaceState({}, "", window.location.pathname);
    if (authErrorFromUrl) {
      setAuthError(decodeURIComponent(authErrorFromUrl));
      return;
    }
    if (authTokenFromUrl) {
      setAuthToken(authTokenFromUrl);
      setToken(authTokenFromUrl);
      setAuthError(null);
    }
  }, [authTokenFromUrl, authErrorFromUrl]);

  const refreshScenarios = useCallback(async () => {
    try {
      const payload = await apiFetch<ScenarioSummary[]>("/api/scenarios");
      setScenarios(payload);
    } catch (reason) {
      if (reason instanceof ApiError && reason.status !== 500) {
        notify(reason.message, "error");
      }
    }
  }, [notify]);

  useEffect(() => {
    apiFetch<ProfileResponse>("/api/rules")
      .then(setProfile)
      .catch(() => notify("Profil de règles indisponible.", "error"));
    void refreshScenarios();
  }, [notify, refreshScenarios]);

  useEffect(() => {
    let cancelled = false;
    if (token) {
      apiMe(token)
        .then((me) => {
          if (!cancelled) {
            setUser(me);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setToken(null);
            setUser(null);
          }
        });
    }
    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleAuthenticated = (auth: AuthResponse) => {
    setAuthToken(auth.token.access_token);
    setToken(auth.token.access_token);
    setUser(auth.user);
    setAuthError(null);
  };

  const handleAuthError = (message: string) => {
    setAuthError(message);
  };

  const handleAuthLogin = async (email: string, password: string) => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const auth = await apiLogin(email, password);
      handleAuthenticated(auth);
    } catch (reason) {
      handleAuthError(
        reason instanceof Error ? reason.message : "Connexion impossible."
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const handleAuthRegister = async (email: string, password: string) => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const auth = await apiRegister(email, password);
      handleAuthenticated(auth);
    } catch (reason) {
      handleAuthError(
        reason instanceof Error ? reason.message : "Inscription impossible."
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const handleContinueAnonymous = () => {
    setAuthToken(null);
    setToken(null);
    setUser(null);
    setAnonymous(true);
  };

  const handleForgotPassword = async (email: string) => {
    setAuthLoading(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      await apiForgotPassword(email);
      setAuthNotice(
        "Si un compte existe pour cette adresse, un lien de réinitialisation a été envoyé."
      );
    } catch (reason) {
      setAuthError(
        reason instanceof Error ? reason.message : "Envoi impossible."
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const handleChangePassword = async (
    currentPassword: string,
    newPassword: string
  ) => {
    if (!token) {
      throw new Error("Session expirée. Reconnectez-vous.");
    }
    const auth = await apiChangePassword(token, currentPassword, newPassword);
    setAuthToken(auth.access_token);
    setToken(auth.access_token);
    const me = await apiMe(auth.access_token).catch(() => null);
    if (me) {
      setUser(me);
    }
  };

  const handleLogout = () => {
    const current = token;
    setAuthToken(null);
    setToken(null);
    setUser(null);
    setAnonymous(false);
    if (current) {
      void apiLogout(current).catch(() => undefined);
    }
  };

  useEffect(() => {
    if (shareToken) {
      return undefined;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setCalculating(true);
      try {
        const payload = await apiFetch<{ result: CalculationResult }>(
          "/api/calculate",
          {
            method: "POST",
            body: JSON.stringify({ inputs }),
            signal: controller.signal,
          }
        );
        setResult(payload.result);
        setCalcError(null);
        setFieldErrors({});
      } catch (reason) {
        if ((reason as Error).name === "AbortError") {
          return;
        }
        if (reason instanceof ApiError) {
          setCalcError(reason.message);
          setFieldErrors(
            Object.fromEntries(reason.errors.map((item) => [item.field, item.message]))
          );
        } else {
          setCalcError("Calcul impossible : serveur injoignable.");
        }
      } finally {
        if (!controller.signal.aborted) {
          setCalculating(false);
        }
      }
    }, 280);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [inputs, shareToken]);

  const handleInputsChange = (next: Inputs) => {
    setInputs(next);
    setCommentary(null);
    setAiError(null);
  };

  const handleApplyCalculatorPatch = (patch: Partial<Inputs>) => {
    setInputs((prev) => ({
      ...prev,
      ...patch,
      allocations: {
        ...prev.allocations,
        ...(patch.allocations ?? {}),
        green_space: { ...prev.allocations.green_space, ...(patch.allocations?.green_space ?? {}) },
        facilities: { ...prev.allocations.facilities, ...(patch.allocations?.facilities ?? {}) },
        roads: { ...prev.allocations.roads, ...(patch.allocations?.roads ?? {}) },
        other: { ...prev.allocations.other, ...(patch.allocations?.other ?? {}) },
      },
    }));
    setCommentary(null);
    setAiError(null);
    notify("Entrées appliquées au scénario global.", "success");
  };

  const loadScenario = (detail: ScenarioDetail) => {
    setCurrentScenarioId(detail.id);
    setScenarioName(detail.name);
    setInputs(detail.inputs);
    setResult(detail.result);
    setCommentary(detail.commentary);
    setFieldErrors({});
    setCalcError(null);
  };

  const handleLoad = async (id: string) => {
    setBusy(true);
    try {
      const detail = await apiFetch<ScenarioDetail>(`/api/scenarios/${id}`);
      loadScenario(detail);
      setSection("scenario");
      notify(`Scénario « ${detail.name} » chargé.`, "success");
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : "Chargement impossible.", "error");
    } finally {
      setBusy(false);
    }
  };

  const handleSave = async () => {
    if (!scenarioName.trim()) {
      notify("Donnez un nom au scénario.", "error");
      return;
    }
    setBusy(true);
    try {
      let detail: ScenarioDetail;
      if (currentScenarioId) {
        detail = await apiFetch<ScenarioDetail>(
          `/api/scenarios/${currentScenarioId}`,
          {
            method: "PUT",
            body: JSON.stringify({ name: scenarioName.trim(), inputs }),
          }
        );
      } else {
        detail = await apiFetch<ScenarioDetail>("/api/scenarios", {
          method: "POST",
          body: JSON.stringify({ name: scenarioName.trim(), inputs }),
        });
      }
      setCurrentScenarioId(detail.id);
      setResult(detail.result);
      setCommentary(detail.commentary);
      await refreshScenarios();
      notify(
        currentScenarioId ? "Scénario mis à jour." : "Scénario enregistré.",
        "success"
      );
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : "Enregistrement impossible.", "error");
    } finally {
      setBusy(false);
    }
  };

  const handleNew = () => {
    setCurrentScenarioId(null);
    setScenarioName(
      scenarios.length > 0 ? `Scénario ${scenarios.length + 1}` : "Scénario de référence"
    );
    setInputs(DEFAULT_INPUTS);
    setCommentary(null);
    setAiError(null);
    notify("Nouveau scénario prêt à être paramétré.");
  };

  const handleDuplicate = async () => {
    if (!currentScenarioId) {
      notify("Enregistrez d'abord le scénario avant de le dupliquer.", "error");
      return;
    }
    setBusy(true);
    try {
      const detail = await apiFetch<ScenarioDetail>(
        `/api/scenarios/${currentScenarioId}/duplicate`,
        { method: "POST" }
      );
      await refreshScenarios();
      loadScenario(detail);
      notify("Scénario dupliqué.", "success");
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : "Duplication impossible.", "error");
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!currentScenarioId) {
      return;
    }
    if (!window.confirm("Supprimer définitivement ce scénario ?")) {
      return;
    }
    setBusy(true);
    try {
      await apiFetch<void>(`/api/scenarios/${currentScenarioId}`, {
        method: "DELETE",
      });
      setCurrentScenarioId(null);
      setCommentary(null);
      setCompareIds((current) =>
        current.filter((id) => id !== currentScenarioId)
      );
      await refreshScenarios();
      notify("Scénario supprimé.", "success");
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : "Suppression impossible.", "error");
    } finally {
      setBusy(false);
    }
  };

  const handleShare = async () => {
    if (!currentScenarioId) {
      notify("Enregistrez le scénario avant de créer un lien de partage.", "error");
      return;
    }
    setBusy(true);
    try {
      const payload = await apiFetch<{ token: string; path: string }>(
        `/api/scenarios/${currentScenarioId}/share`,
        { method: "POST" }
      );
      setShareLink(`${window.location.origin}${payload.path}`);
      await refreshScenarios();
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : "Partage impossible.", "error");
    } finally {
      setBusy(false);
    }
  };

  const handleExportScenario = async (
    scenarioId: string,
    extension: "pdf" | "docx"
  ) => {
    setBusy(true);
    try {
      await downloadExport(
        `/api/scenarios/${scenarioId}/export.${extension}`,
        `note-programmation.${extension}`
      );
      notify(`Export ${extension.toUpperCase()} prêt.`, "success");
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : "Export impossible.", "error");
    } finally {
      setBusy(false);
    }
  };

  const handleExport = async (extension: "pdf" | "docx") => {
    if (!currentScenarioId) {
      notify("Enregistrez le scénario avant de l'exporter.", "error");
      return;
    }
    await handleExportScenario(currentScenarioId, extension);
  };

  const handleExplain = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      if (currentScenarioId) {
        const detail = await apiFetch<ScenarioDetail>(
          `/api/scenarios/${currentScenarioId}/explain`,
          { method: "POST" }
        );
        setCommentary(detail.commentary);
      } else {
        const payload = await apiFetch<ExplainResponse>("/api/explain", {
          method: "POST",
          body: JSON.stringify({ inputs, scenario_name: scenarioName }),
        });
        setCommentary(payload.commentary);
      }
    } catch (reason) {
      setAiError(
        reason instanceof Error ? reason.message : "Génération du commentaire impossible."
      );
    } finally {
      setAiLoading(false);
    }
  };

  const toggleCompare = (id: string) => {
    setCompareIds((current) => {
      if (current.includes(id)) {
        return current.filter((item) => item !== id);
      }
      if (current.length >= 3) {
        notify("La comparaison est limitée à trois scénarios.", "error");
        return current;
      }
      setShowCompare(true);
      return [...current, id];
    });
  };

  const handleNavigate = useCallback((next: string) => {
    if (next === "calculateurs") setActiveCalculator(null);
    const current = sectionRef.current;
    if (current === next) return;
    setNavHistory((h) => [...h, current]);
    sectionRef.current = next;
    setSection(next);
    window.history.pushState({ section: next }, "", window.location.pathname);
  }, []);

  const handleBack = useCallback(() => {
    if (navHistory.length > 0) {
      window.history.back();
    }
  }, [navHistory.length]);

  useEffect(() => {
    window.history.replaceState({ section: sectionRef.current }, "", window.location.pathname);
  }, []);

  useEffect(() => {
    const onPopState = (e: PopStateEvent) => {
      const target = (e.state as { section?: string } | null)?.section;
      const next = typeof target === "string" ? target : "dashboard";
      sectionRef.current = next;
      setSection(next);
      setNavHistory((h) => (h.length > 0 ? h.slice(0, -1) : h));
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  if (shareToken) {
    return <ShareView token={shareToken} />;
  }

  const closeResetView = () => {
    window.history.replaceState({}, "", window.location.pathname);
    setResetToken(null);
  };

  if (resetToken) {
    return (
      <ResetPasswordView
        token={resetToken}
        onCancel={() => {
          closeResetView();
          setAuthNotice(null);
        }}
        onDone={() => {
          closeResetView();
          setUser(null);
          setToken(null);
          setAnonymous(false);
          setAuthToken(null);
          setAuthError(null);
          setAuthNotice("Mot de passe réinitialisé. Connectez-vous avec le nouveau mot de passe.");
        }}
      />
    );
  }

  const selectedForCompare = scenarios.filter((scenario) =>
    compareIds.includes(scenario.id)
  );

  const activeMetric = formulaKey && result ? result.results[formulaKey] : null;
  const activeTrace =
    activeMetric && result
      ? result.formula_traces.find(
          (trace) => trace.formula_id === activeMetric.formula_id
        )
      : undefined;
  const activeFormula =
    activeMetric && profile
      ? profile.formulas.find((formula) => formula.id === activeMetric.formula_id)
      : undefined;

  const authenticated = user !== null || anonymous;

  if (!authenticated) {
    return (
      <AuthScreen
        loading={authLoading}
        error={authError}
        notice={authNotice}
        onLogin={handleAuthLogin}
        onRegister={handleAuthRegister}
        onForgotPassword={handleForgotPassword}
        onContinueAnonymous={handleContinueAnonymous}
      />
    );
  }

  if (section === "dashboard") {
    return (
      <>
        <SaaSDashboard
          user={user}
          scenarios={scenarios}
          onNavigate={handleNavigate}
          onUpgrade={() => notify("Plan Pro : activation manuelle par l'administrateur.", "info")}
          onAskAssistant={() => {
            setSection("assistant");
          }}
          onNewProject={() => {
            handleNew();
            setSection("scenario");
          }}
          onConsultNorms={() => {
            setSection("library");
          }}
          onGenerateReport={() => {
            setSection("reports");
          }}
          onOpenMap={() => {
            setMapScenarioId(null);
            setSection("map");
          }}
          onOpenCalculator={(calculatorId) => {
            setActiveCalculator(calculatorId ?? null);
            setSection("calculateurs");
          }}
          onOpenProjects={() => setSection("projects")}
        />
        {toast ? (
          <div
            className={`fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-lg border px-4 py-2 text-xs shadow-lg ${
              toast.tone === "error"
                ? "border-red-200 bg-red-50 text-red-700"
                : toast.tone === "success"
                  ? "border-moss-500/30 bg-moss-500/10 text-moss-600"
                  : "border-paper-300 bg-white text-ink-700"
            }`}
            role="status"
            aria-live="polite"
          >
            {toast.message}
          </div>
        ) : null}
      </>
    );
  }

  if (section === "library") {
    return (
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <LibraryView profile={profile} />
      </div>
    );
  }

  if (section === "assistant") {
    return (
      <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <AssistantView
          scenarios={scenarios}
          aiConfigured={profile?.ai_configured ?? false}
          aiModel={profile?.ai_model ?? null}
        />
      </div>
    );
  }

  if (section === "reports") {
    return (
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <ReportsView scenarios={scenarios} busy={busy} onExport={handleExportScenario} />
      </div>
    );
  }

  if (section === "map") {
    const mapScenario = mapScenarioId ? scenarios.find((s) => s.id === mapScenarioId) ?? null : null;
    return (
      <MapView
        onBack={() => setSection(mapScenarioId ? "projects" : "dashboard")}
        scenarioId={mapScenario?.id ?? null}
        scenarioName={mapScenario?.name ?? null}
        initialLocation={mapScenario?.location ?? null}
        scenarios={scenarios.map((s) => ({ id: s.id, name: s.name, location: s.location ?? null }))}
        onOpenPlan={(id) => { setPlanScenarioId(id); setSection("plan"); }}
        onSaveLocation={async (location, scenarioId) => {
          setBusy(true);
          try {
            await apiFetch(`/api/scenarios/${scenarioId}`, {
              method: "PUT",
              body: JSON.stringify({ location }),
            });
            await refreshScenarios();
            notify("Emplacement du projet enregistré.", "success");
          } catch (reason) {
            notify(reason instanceof Error ? reason.message : "Enregistrement impossible.", "error");
          } finally {
            setBusy(false);
          }
        }}
      />
    );
  }

  if (section === "plan") {
    const planScenario = planScenarioId ? scenarios.find((s) => s.id === planScenarioId) ?? null : null;
    return (
      <PlanView
        onBack={() => setSection(planScenarioId ? "projects" : "dashboard")}
        scenarioId={planScenario?.id ?? null}
        scenarioName={planScenario?.name ?? null}
        initialLocation={planScenario?.location ?? null}
        scenarios={scenarios.map((s) => ({ id: s.id, name: s.name, location: s.location ?? null }))}
      />
    );
  }

  if (section === "projects") {
    return (
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <ProjectsView
          scenarios={scenarios}
          busy={busy}
          onLoad={handleLoad}
          onDelete={handleDelete}
          onNew={handleNew}
          onOpenMap={(id) => { setMapScenarioId(id); setSection("map"); }}
        onOpenPlan={(id) => { setPlanScenarioId(id); setSection("plan"); }}
        />
      </div>
    );
  }

  if (section === "settings") {
    return (
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <SettingsView
          profile={profile}
          user={user}
          aiConfigured={profile?.ai_configured ?? false}
          aiProvider={profile?.ai_provider ?? null}
          aiModel={profile?.ai_model ?? null}
          onLogout={handleLogout}
          onOpenAdmin={() => setSection("admin")}
          onChangePassword={handleChangePassword}
        />
      </div>
    );
  }

  if (section === "admin") {
    return <AdminView onBack={() => setSection(user ? "dashboard" : "settings")} />;
  }

  if (section === "calculateurs") {
    return (
      <div className="min-h-screen bg-[#F6F8FA]">
        <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <button type="button" className="btn-ghost text-xs" onClick={() => setSection("dashboard")}>← Tableau de bord</button>
          <button type="button" className="btn-ghost text-xs" onClick={() => setSection("scenario")}>Scénario complet</button>
        </div>
        <CalculatorsView
          globalInputs={inputs}
          onApplyToGlobal={handleApplyCalculatorPatch}
          onOpenGlobal={() => setSection("scenario")}
          activeCalculator={activeCalculator}
          onSelectCalculator={setActiveCalculator}
        />
        </div>
      </div>
    );
  }

  if (section !== "scenario" && section !== "calculateurs") {
    // fall through to full workspace for unknown sections
  }

  return (
    <div className="min-h-screen bg-[#F6F8FA]">
      <header className="sticky top-0 z-30 border-b border-[#E5E7EB] bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1500px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-baseline gap-3">
            {navHistory.length > 0 ? (
              <button
                type="button"
                className="btn-ghost -ml-2 px-2 py-1 text-xs"
                onClick={handleBack}
                title="Revenir à la page précédente"
              >
                ← Retour
              </button>
            ) : null}
            <a href="/" className="group flex items-baseline gap-2">
              <span className="font-display text-lg font-semibold tracking-tight text-ink-900">
                Calculatrice de l'urbaniste
              </span>
              <span className="hidden text-[10px] uppercase tracking-[0.16em] text-ink-400 sm:inline">
                Zucchelli · 1983
              </span>
            </a>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {profile ? (
              <a
                className="chip border-paper-300 bg-white/70 text-ink-500"
                href="/api/rules"
                target="_blank"
                rel="noreferrer"
                title="Profil de règles versionné"
              >
                Profil {profile.version}
                <span className="font-mono text-[9px] text-ink-500">
                  {profile.sha256.slice(0, 7)}
                </span>
              </a>
            ) : null}
            <span className="hidden text-[10px] text-ink-400 md:inline">
              Outil pédagogique — calculs déterministes
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1500px] px-4 py-5 sm:px-6">
        <div className="grid gap-5 lg:grid-cols-[370px_minmax(0,1fr)] xl:grid-cols-[400px_minmax(0,1fr)]">
          <aside className="lg:sticky lg:top-[72px] lg:max-h-[calc(100vh-88px)] lg:overflow-y-auto lg:pr-1">
            <div className="card p-5">
              <div className="mb-4 flex items-start justify-between gap-2">
                <div>
                  <h1 className="font-display text-xl font-semibold text-ink-900">
                    Hypothèses
                  </h1>
                  <p className="mt-1 text-[11px] leading-relaxed text-ink-400">
                    Les résultats se recalculent à la saisie. Les unités canoniques
                    restent le m² et l'habitant.
                  </p>
                </div>
                {calculating ? (
                  <span
                    className="mt-1 h-3 w-3 animate-spin rounded-full border border-ink-200 border-t-ink-600"
                    aria-label="Calcul en cours"
                  />
                ) : null}
              </div>
              <InputPanel
                inputs={inputs}
                onChange={handleInputsChange}
                profile={profile}
                errors={fieldErrors}
              />
            </div>
          </aside>

          <div className="min-w-0 space-y-4">
            <section className="card p-4 sm:p-5">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="min-w-[210px] flex-1">
                  <label className="field-label" htmlFor="scenario_name">
                    Nom du scénario
                  </label>
                  <input
                    id="scenario_name"
                    className="field max-w-md"
                    value={scenarioName}
                    onChange={(event) => setScenarioName(event.target.value)}
                    maxLength={120}
                  />
                  <p className="mt-1 text-[11px] text-ink-400">
                    {currentScenarioId
                      ? "Scénario enregistré — les modifications restent locales jusqu'à la mise à jour."
                      : "Scénario non enregistré — créez-le pour le comparer et l'exporter."}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    className="btn-primary text-xs"
                    onClick={handleSave}
                    disabled={busy || !scenarioName.trim()}
                  >
                    {currentScenarioId ? "Mettre à jour" : "Enregistrer"}
                  </button>
                  <button
                    type="button"
                    className="btn-secondary text-xs"
                    onClick={handleNew}
                    disabled={busy}
                  >
                    Nouveau
                  </button>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap gap-2 border-t border-paper-200 pt-3">
                <button
                  type="button"
                  className="btn-ghost text-xs"
                  onClick={handleDuplicate}
                  disabled={busy || !currentScenarioId}
                >
                  Dupliquer
                </button>
                <button
                  type="button"
                  className="btn-ghost text-xs"
                  onClick={handleShare}
                  disabled={busy || !currentScenarioId}
                >
                  Partager
                </button>
                <button
                  type="button"
                  className="btn-ghost text-xs"
                  onClick={() => handleExport("pdf")}
                  disabled={busy || !currentScenarioId}
                >
                  PDF
                </button>
                <button
                  type="button"
                  className="btn-ghost text-xs"
                  onClick={() => handleExport("docx")}
                  disabled={busy || !currentScenarioId}
                >
                  DOCX
                </button>
                <button
                  type="button"
                  className="btn-ghost text-xs text-red-600 hover:bg-red-50"
                  onClick={handleDelete}
                  disabled={busy || !currentScenarioId}
                >
                  Supprimer
                </button>
                <button
                  type="button"
                  className={`nav-link ml-auto ${
                    showCompare && compareIds.length > 0 ? "nav-link-active" : ""
                  }`}
                  onClick={() => setShowCompare((current) => !current)}
                  disabled={compareIds.length === 0}
                >
                  Comparer ({compareIds.length}/3)
                </button>
              </div>
            </section>

            {calcError ? (
              <div
                className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700"
                role="alert"
              >
                {calcError}
                {Object.keys(fieldErrors).length > 0 ? (
                  <span className="ml-1">
                    Corrigez les champs signalés dans le panneau d'hypothèses.
                  </span>
                ) : null}
              </div>
            ) : null}

            <section aria-labelledby="results-title">
              <div className="mb-2 flex items-end justify-between gap-3">
                <div>
                  <h2
                    id="results-title"
                    className="font-display text-lg font-semibold text-ink-900"
                  >
                    Résultats
                  </h2>
                  <p className="text-[11px] text-ink-400">
                    Chaque valeur est cliquable pour afficher sa formule, son unité et
                    sa source.
                  </p>
                </div>
                {result ? (
                  <span className="chip border-moss-500/20 bg-moss-500/10 text-moss-600">
                    Moteur déterministe
                  </span>
                ) : null}
              </div>

              {result ? (
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {METRIC_ORDER.map((key, index) => {
                    const metric = result.results[key];
                    if (!metric) {
                      return null;
                    }
                    return (
                      <ResultCard
                        key={key}
                        label={METRIC_LABELS[key] ?? metricLabel(key, profile?.formulas)}
                        metric={metric}
                        emphasis={index === 0}
                        onInspect={() => setFormulaKey(key)}
                        hint={
                          key === "dwellings_planned"
                            ? `${formatNumber(
                                result.results.dwellings_exact?.value ?? 0,
                                2
                              )} logements exacts avant arrondi`
                            : key === "avg_levels"
                              ? "COS / CES"
                              : key === "avg_dwelling_area_m2"
                                ? "SDP / logements exacts"
                                : undefined
                        }
                      />
                    );
                  })}
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {Array.from({ length: 6 }).map((_, index) => (
                    <div
                      key={index}
                      className="h-28 animate-pulse rounded-xl border border-paper-300 bg-white/50"
                    />
                  ))}
                </div>
              )}
            </section>

            {result ? (
              <>
                <div className="grid gap-4 lg:grid-cols-2">
                  <BalanceChart
                    balance={result.balance}
                    floorArea={result.results.floor_area_m2?.value ?? 0}
                  />
                  <CoherenceList findings={result.findings} />
                </div>

                <div className="card p-5">
                  <h2 className="section-title">Affectations détaillées</h2>
                  <div className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2">
                    {SECONDARY_KEYS.map((key) => {
                      const metric = result.results[key];
                      if (!metric) {
                        return null;
                      }
                      return (
                        <button
                          key={key}
                          type="button"
                          className="flex items-baseline justify-between gap-3 border-b border-paper-200 py-1.5 text-left transition hover:text-ink-950"
                          onClick={() => setFormulaKey(key)}
                          title="Voir la formule"
                        >
                          <span className="text-[11px] text-ink-500">
                            {METRIC_LABELS[key] ?? metricLabel(key, profile?.formulas)}
                          </span>
                          <span className="num text-xs font-medium text-ink-800">
                            {formatMetric(metric)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-3 text-[11px] leading-relaxed text-ink-400">
                    Repères : norme espaces verts{" "}
                    <span className="num">{formatNumber(result.norms.green_m2_per_inhabitant, 1)}</span>{" "}
                    m²/hab., norme équipements{" "}
                    <span className="num">
                      {formatNumber(result.norms.facilities_m2_per_inhabitant, 1)}
                    </span>{" "}
                    m²/hab. Surface minimale moyenne retenue :{" "}
                    <span className="num">
                      {formatNumber(result.norms.avg_dwelling_area_min_m2, 0)}
                    </span>{" "}
                    m²/logement.
                  </p>
                </div>

                <AICommentaryPanel
                  commentary={commentary}
                  loading={aiLoading}
                  aiConfigured={profile?.ai_configured ?? false}
                  aiModel={profile?.ai_model ?? null}
                  onGenerate={handleExplain}
                  error={aiError}
                />
              </>
            ) : null}

            {scenarios.length > 0 ? (
              <section className="card p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="section-title">Scénarios enregistrés</h2>
                  <span className="text-[10px] text-ink-400">
                    {scenarios.length} scénario{scenarios.length > 1 ? "s" : ""}
                  </span>
                </div>
                <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                  {scenarios.map((scenario) => {
                    const isCurrent = scenario.id === currentScenarioId;
                    const isCompared = compareIds.includes(scenario.id);
                    return (
                      <li
                        key={scenario.id}
                        className={`rounded-lg border p-3 transition ${
                          isCurrent
                            ? "border-ink-400 bg-white"
                            : "border-paper-300 bg-white/60"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            className="min-w-0 flex-1 text-left"
                            onClick={() => void handleLoad(scenario.id)}
                          >
                            <span className="block truncate text-xs font-semibold text-ink-800">
                              {scenario.name}
                            </span>
                            <span className="mt-0.5 block text-[10px] text-ink-400">
                              {formatDate(scenario.updated_at)}
                              {scenario.share_token ? " · partagé" : ""}
                            </span>
                          </button>
                          <label className="flex cursor-pointer items-center gap-1 text-[10px] text-ink-400">
                            <input
                              type="checkbox"
                              className="h-3 w-3 accent-ink-700"
                              checked={isCompared}
                              onChange={() => toggleCompare(scenario.id)}
                            />
                            Comparer
                          </label>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-2 text-[10px] text-ink-500">
                          <span className="num">
                            {scenario.metrics.dwellings_planned
                              ? formatNumber(
                                  scenario.metrics.dwellings_planned.value,
                                  0
                                )
                              : "—"}{" "}
                            log.
                          </span>
                          <span className="num">
                            {scenario.metrics.floor_area_m2
                              ? formatNumber(scenario.metrics.floor_area_m2.value, 0)
                              : "—"}{" "}
                            m² SDP
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ) : null}

            {showCompare && selectedForCompare.length > 0 ? (
              <ScenarioCompare
                scenarios={selectedForCompare}
                onRemove={(id) =>
                  setCompareIds((current) => current.filter((item) => item !== id))
                }
                onClose={() => setShowCompare(false)}
              />
            ) : null}

            <footer className="pb-8 pt-2 text-[10px] leading-relaxed text-ink-500">
              <p>
                {profile
                  ? `${profile.source.author}, ${profile.source.title}, ${profile.source.publisher}, ${profile.source.year}. `
                  : ""}
                Les références de page restent à vérifier avant usage académique.
                Cette application ne remplace ni un PLU ni une étude de faisabilité.
              </p>
            </footer>
          </div>
        </div>
      </main>

      {formulaKey && activeMetric ? (
        <FormulaModal
          label={METRIC_LABELS[formulaKey] ?? metricLabel(formulaKey, profile?.formulas)}
          trace={activeTrace}
          formula={activeFormula}
          onClose={() => setFormulaKey(null)}
        />
      ) : null}

      {shareLink ? (
        <Modal
          title="Lien de partage"
          onClose={() => setShareLink(null)}
          footer={
            <>
              <button
                type="button"
                className="btn-secondary text-xs"
                onClick={() => setShareLink(null)}
              >
                Fermer
              </button>
              <button
                type="button"
                className="btn-primary text-xs"
                onClick={() => {
                  void navigator.clipboard
                    .writeText(shareLink)
                    .then(() => notify("Lien copié.", "success"))
                    .catch(() => notify("Copie impossible.", "error"));
                }}
              >
                Copier le lien
              </button>
            </>
          }
        >
          <p className="text-sm leading-relaxed text-ink-600">
            Ce lien donne une lecture seule du scénario enregistré. Il ne permet ni
            modification ni accès aux autres scénarios.
          </p>
          <input
            className="field mt-3 font-mono text-xs"
            readOnly
            value={shareLink}
            onFocus={(event) => event.target.select()}
          />
        </Modal>
      ) : null}

      {toast ? (
        <div
          className={`fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-lg border px-4 py-2 text-xs shadow-lg ${
            toast.tone === "error"
              ? "border-red-200 bg-red-50 text-red-700"
              : toast.tone === "success"
                ? "border-moss-500/30 bg-moss-500/10 text-moss-600"
                : "border-paper-300 bg-white text-ink-700"
          }`}
          role="status"
          aria-live="polite"
        >
          {toast.message}
        </div>
      ) : null}
    </div>
  );
}
