# Architecture — Calculatrice de l'urbaniste

**Statut :** MVP et phases SaaS terminés — moteur, IA ancrée, API, comptes, plans, exports et interface web.  
**Périmètre :** application web responsive, desktop-first, en français.  
**Décision produit :** une **web app**, pas une application native. Le cœur du produit est un calcul déterministe, un export PDF et une consultation fluide sur ordinateur ; une PWA installable pourra être ajoutée après le MVP.

## 1. Décisions structurantes

| Sujet | Décision |
|---|---|
| Vérité numérique | Le moteur Python calcule tout. L'IA ne calcule jamais et n'invente ni norme ni chiffre. |
| Unités | Unités canoniques internes : m², habitants, logements, niveaux, ratios décimaux. Les hectares sont convertis à la frontière de l'interface. |
| Arrondis | Calculs internes en valeur exacte. Le nombre de logements « programme » est arrondi au supérieur pour l'affichage et l'export. La surface moyenne par logement utilise la valeur exacte. Politique décrite dans le profil. |
| Bilan foncier | Le bilan additionne les **emprises au sol** (bâtiments, espaces verts, équipements, voirie, autres), pas la SDP. La SDP est affichée séparément pour éviter les doubles comptages. |
| Règles | Un fichier YAML versionné, validé par Pydantic en mode strict. Aucune expression exécutable arbitraire. |
| Traçabilité | Chaque résultat porte `formula_id`, expression, valeurs substituées, unité, référence de source et entrées. |
| IA | Couche séparée, lancée après le moteur. Contexte fermé, sortie structurée, placeholders, vérificateur numérique, repli déterministe. |
| Persistance | SQLite côté serveur : comptes, sessions hachées, plans datés, paiements, scénarios et partages. Espace de travail anonyme conservé pour l'usage sans compte. |
| Partage | Token opaque en lecture seule, révocable, sans accès aux autres scénarios. |
| Export | PDF via `fpdf2`, DOCX via `python-docx`. Pas de dépendance Chromium. |
| Frontend | React + TypeScript + Vite + Tailwind. Chiffres en `tabular-nums`, composants accessibles, contrastes AA. |

## 2. Arborescence réelle

```text
calculatrice-urbaniste/
├─ README.md
├─ pyproject.toml
├─ .env.example
├─ .gitignore
├─ docs/
│  ├─ architecture.md
│  ├─ api.md
│  ├─ ai-grounding.md
│  ├─ deployment.md
│  └─ free-llm.md
├─ rules/
│  ├─ README.md
│  └─ zucchelli-1983.yaml
├─ engine/
│  ├─ models.py                # Inputs, CalculationResult, Findings, FormulaTrace
│  ├─ units.py                 # conversions ha ↔ m², formatage français
│  ├─ rules_loader.py          # chargement, validation, hash sémantique
│  ├─ formulas.py              # fonctions pures
│  ├─ balance.py               # allocations et bilan foncier
│  ├─ coherence.py             # contrôles déterministes
│  ├─ calculator.py            # orchestration
│  └─ tests/
├─ ai/
│  ├─ schema.py                # LLMOutput, AICommentary
│  ├─ prompt_builder.py        # contexte fermé, placeholders, nombres approuvés
│  ├─ client.py                # endpoint OpenAI-compatible + presets gratuits
│  ├─ env.py                   # chargement minimal de .env
│  ├─ verifier.py              # contrôle numérique et structurel
│  ├─ fallback.py              # explication déterministe
│  ├─ service.py               # orchestration et arbitrage LLM/fallback
│  ├─ templates/fallback_fr.jinja2
│  └─ tests/
├─ api/
│  ├─ main.py                  # application, routes, service SPA
│  ├─ schemas.py               # requêtes/réponses strictes
│  ├─ db.py                    # SQLite, scénarios, partage
│  ├─ auth.py                  # comptes, sessions, plans, paiements, jetons
│  ├─ mailer.py                # SMTP optionnel (vérification, réinitialisation)
│  ├─ backup.py                # sauvegarde SQLite en ligne
│  ├─ sqlite_utils.py          # connexion WAL et délai d'attente
│  ├─ settings.py              # configuration par variables d'environnement
│  └─ tests/
├─ reporting/
│  ├─ context.py               # contexte commun PDF/DOCX
│  ├─ pdf.py                   # fpdf2
│  └─ docx.py                  # python-docx
├─ web/
│  ├─ package.json
│  ├─ vite.config.ts
│  ├─ tailwind.config.js
│  ├─ index.html
│  ├─ public/robots.txt
│  └─ src/
│     ├─ main.tsx
│     ├─ App.tsx               # parcours principal, auth, scénarios, comparaison
│     ├─ api.ts                # client HTTP, auth, workspace anonyme, admin
│     ├─ types.ts              # contrat TypeScript
│     ├─ format.ts             # formatage FR, unités
│     ├─ styles.css
│     └─ components/
│        ├─ AuthScreen.tsx
│        ├─ ResetPasswordView.tsx
│        ├─ SettingsView.tsx
│        ├─ AdminView.tsx
│        ├─ Field.tsx
│        ├─ InputPanel.tsx
│        ├─ ResultCard.tsx
│        ├─ BalanceChart.tsx
│        ├─ CoherenceList.tsx
│        ├─ FormulaModal.tsx
│        ├─ AICommentaryPanel.tsx
│        ├─ ScenarioCompare.tsx
│        ├─ ShareView.tsx
│        └─ Modal.tsx
├─ .github/workflows/ci.yml     # ruff, mypy, pytest, build web, image Docker
├─ Dockerfile                   # image de production multi-étapes
├─ docker-compose.yml           # service unique + volume SQLite
├─ storage/                    # SQLite local (ignoré par git)
└─ scripts/
   ├─ check.cmd                # ruff + mypy + pytest
   ├─ check-web.cmd            # TypeScript strict
   ├─ test.cmd
   ├─ build-web.cmd
   ├─ run-prod.cmd             # uvicorn de production
   ├─ backup.cmd               # sauvegarde à chaud
   └─ dev.cmd                  # uvicorn avec le build frontend
```

## 3. Contrat du moteur

Le moteur reçoit des entrées **canoniques** et un profil validé. Il retourne un objet unique, sérialisable et reproductible.

```json
{
  "rules": {
    "profile_id": "zucchelli-1983",
    "version": "1.0.0",
    "sha256": "21405a9600f21f95616c27ce061257d6437d370023c3b4503e285988f9dd3696"
  },
  "inputs": {
    "population": 1000,
    "tol": 2.5,
    "site_area_m2": 100000,
    "cos": 1.0,
    "ces": 0.35
  },
  "results": {
    "dwellings_exact": { "value": 400.0, "unit": "logements", "formula_id": "dwellings_exact" },
    "dwellings_planned": { "value": 400.0, "unit": "logements", "formula_id": "dwellings_planned" },
    "built_footprint_m2": { "value": 35000.0, "unit": "m2", "formula_id": "built_footprint" },
    "floor_area_m2": { "value": 100000.0, "unit": "m2", "formula_id": "floor_area" },
    "avg_levels": { "value": 2.857142857142857, "unit": "niveaux", "formula_id": "avg_levels" },
    "avg_dwelling_area_m2": { "value": 250.0, "unit": "m2/logement", "formula_id": "avg_dwelling_area" }
  },
  "balance": {
    "site_area_m2": 100000.0,
    "allocated_total_m2": 75000.0,
    "remainder_m2": 25000.0,
    "remainder_pct": 25.0,
    "over_m2": 0.0,
    "categories": [
      { "id": "built_footprint", "label": "Emprise bâtie", "area_m2": 35000.0, "share_pct": 35.0, "formula_id": "built_footprint" },
      { "id": "green_space", "label": "Espaces verts", "area_m2": 10000.0, "share_pct": 10.0, "formula_id": "green_allocated" },
      { "id": "facilities", "label": "Équipements", "area_m2": 15000.0, "share_pct": 15.0, "formula_id": "facilities_allocated" },
      { "id": "roads", "label": "Voirie", "area_m2": 15000.0, "share_pct": 15.0, "formula_id": "roads" }
    ]
  },
  "findings": [
    {
      "code": "surface_remainder",
      "severity": "info",
      "title": "Surface non affectée",
      "message": "25 000 m² (25,0 %) du site ne sont pas affectés.",
      "values": { "balance_remainder_m2": 25000.0, "balance_remainder_pct": 25.0, "site_area_m2": 100000.0 },
      "formula_refs": ["balance_remainder", "balance_remainder_pct"],
      "input_refs": ["site_area_m2", "allocations"],
      "rule_ref": "surface_remainder",
      "remediation": "Affecter le reste ou documenter le choix de le laisser libre."
    }
  ],
  "formula_traces": [
    {
      "formula_id": "dwellings_exact",
      "expression": "P / TOL",
      "substituted": "1 000 / 2,50",
      "result": { "value": 400.0, "unit": "logements" },
      "source_ref": "zucchelli1983"
    }
  ]
}
```

Règles du contrat :

1. **Aucune valeur affichée sans `formula_id`.**
2. **Tout `finding` référence une règle et au moins une formule ou une entrée.**
3. **Le hash du profil est stocké avec le scénario.** Un scénario n'est pas recalculé silencieusement avec un autre profil.
4. **Les nombres sont bruts dans le JSON**, le formatage français est fait côté UI/export.
5. **Les erreurs de validation sont séparées des findings** : HTTP 422 avec `errors[]` pour les entrées invalides ; `findings` pour les incohérences d'un résultat calculé.

## 4. Modèle de bilan foncier

```text
emprise bâtie         = S × CES
espaces verts alloués = P × norme_espaces_verts   (ou saisie manuelle)
équipements alloués   = P × norme_équipements     (ou saisie manuelle)
voirie                = saisie | ratio × S | estimation sur trame
autres                = allocations optionnelles
total affecté         = somme des lignes ci-dessus
reste                 = S − total affecté
dépassement           = max(0, total affecté − S)
```

- `reste > 0` : surface non affectée, signalée en information.
- `reste < 0` : dépassement, signalé en erreur.
- La SDP (`S × COS`) n'est **jamais** ajoutée au bilan foncier.
- Les espaces verts et équipements sont comparés à leur norme même lorsqu'ils sont saisis manuellement.

## 5. Règles de cohérence

| Code | Sévérité | Condition | Effet |
|---|---|---|---|
| `cos_lt_ces` | erreur | `COS < CES` | hauteur moyenne < 1 niveau |
| `surface_over_allocation` | erreur | `total affecté > S + tolérance` | déficit foncier |
| `surface_remainder` | info | `reste > 1 m²` | surface non affectée |
| `avg_dwelling_area_min` | avertissement | `SDP / logements < 45 m²` | programme peu viable |
| `green_shortfall` | avertissement | espaces verts alloués < `P × 10` | sous-dotation |
| `facilities_shortfall` | avertissement | équipements alloués < `P × 15` | sous-dotation |
| `non_integer_dwellings` | info | `P / TOL` non entier | arrondi programmatique |
| `roads_missing` | erreur | voirie non renseignée | bilan incomplet |
| `ces_non_positive` | erreur | `CES ≤ 0` | niveaux non calculables |
| `facility_ventilation_total` | erreur | somme des parts ≠ 100 % | ventilation incohérente |

Tous les seuils sont dans le profil YAML. L'UI ne code aucun seuil en dur.

## 6. Couche IA ancrée

Pipeline :

1. Le moteur produit un `CalculationResult` complet.
2. `prompt_builder` construit un contexte fermé et la table des substitutions autorisées.
3. Le LLM renvoie un JSON `sections` + `recommendations`, avec des placeholders `{{ result_key }}` plutôt que des nombres.
4. Le serveur substitue les placeholders avec les valeurs approuvées.
5. `verifier` contrôle tous les nombres, placeholders, longueurs et codes de findings.
6. Toute sortie invalide ou tout échec réseau déclenche le fallback Jinja2.

Configuration :

- `.env` est chargé automatiquement, sans écraser les variables du shell ;
- presets gratuits : `gemini`, `groq`, `openrouter`, `ollama`, plus `custom` ;
- `CALC_AI_BASE_URL` et `CALC_AI_MODEL` surchargent toujours le preset ;
- si le fournisseur refuse `response_format`, un second appel est tenté sans ce paramètre.

Garanties :

- l'IA ne reçoit aucune fonction de calcul ;
- elle ne peut pas citer une page absente du profil ;
- le fallback produit toujours une note exploitable ;
- le PDF indique « commentaire vérifié » ou « commentaire déterministe ».

Détail complet : [`ai-grounding.md`](ai-grounding.md). Branchement gratuit : [`free-llm.md`](free-llm.md).

## 7. API

| Méthode | Route | Rôle |
|---|---|---|
| `GET` | `/api/health` | état du service |
| `GET` | `/api/rules` | profil complet, formules, règles, hash |
| `POST` | `/api/calculate` | calcul déterministe |
| `POST` | `/api/explain` | calcul + commentaire |
| `GET` | `/api/scenarios` | liste des scénarios |
| `POST` | `/api/scenarios` | créer un scénario |
| `GET` | `/api/scenarios/{id}` | lire un scénario |
| `PUT` | `/api/scenarios/{id}` | mettre à jour |
| `DELETE` | `/api/scenarios/{id}` | supprimer |
| `POST` | `/api/scenarios/{id}/duplicate` | dupliquer |
| `POST` | `/api/scenarios/{id}/explain` | commenter et stocker |
| `POST` | `/api/scenarios/{id}/share` | créer le lien |
| `DELETE` | `/api/scenarios/{id}/share` | révoquer le lien |
| `GET` | `/api/share/{token}` | lecture partagée |
| `GET` | `/api/scenarios/{id}/export.pdf` | export PDF |
| `GET` | `/api/scenarios/{id}/export.docx` | export DOCX |
| `GET` | `/api/share/{token}/export.pdf` | export partagé |
| `GET` | `/api/share/{token}/export.docx` | export partagé |

Les routes privées acceptent un compte (`Authorization: Bearer`) ou, à défaut, un espace anonyme (`X-Workspace-Id`). Le jeton de compte prime. Le frontend ne touche jamais au fournisseur LLM. Détail : [`api.md`](api.md).

## 8. Persistance, comptes et sessions

- SQLite (`storage/calculatrice.sqlite3` par défaut), en mode WAL avec `busy_timeout` de 10 s, adapté à un seul processus uvicorn.
- Tables : `users` (mot de passe PBKDF2, plan, dates, vérification), `auth_tokens`, `scenarios`, `payments`, `password_resets` et `email_verifications`.
- Propriété des scénarios : `user:<id>` pour un compte connecté, sinon `workspace:<id>` alimenté par `X-Workspace-Id` (ou `default`). Un compte ne voit jamais les scénarios d'un autre compte.
- Sessions : jeton opaque de 32 octets, stocké **haché en SHA-256**, expiration à 30 jours, révocation à la déconnexion, au changement de mot de passe ou à la réinitialisation.
- Plans : `free` ou `pro`, avec `plan_started_at` / `plan_expires_at`. Le plan **effectif** repasse à `free` dès l'échéance, sans perdre la date pour l'historique.
- Facturation **manuelle** : les paiements (montant, devise, période, moyen, référence, note) sont saisis par l'administrateur ; un paiement peut prolonger Pro sans jamais raccourcir une échéance existante.
- Réinitialisation et vérification : jetons à usage unique, hachés en SHA-256, expirant respectivement en 60 minutes et 24 heures.
- Administration : `CALC_ADMIN_TOKEN` comparé en temps constant ; vide = routes `/api/admin/*` désactivées. Le jeton n'est jamais renvoyé par l'API.
- Le scénario stocke les entrées, le résultat complet (avec hash de profil), le commentaire éventuel et un token de partage optionnel.
- Un lien de partage est public, en lecture seule, et ne donne accès qu'au scénario concerné. Suppression et révocation sont immédiates en base.

## 9. Export

- **PDF** : `reporting/pdf.py`, `fpdf2`, A4, police système (Arial / Segoe UI / DejaVu), repli Helvetica avec sanitation latin-1.
- **DOCX** : `reporting/docx.py`, `python-docx`, même contenu et styles simples.
- Contenu : hypothèses, normes, indicateurs, bilan, findings, formules et substitutions, commentaire, avertissement et hash.
- Si des findings `error` existent, l'export reste possible mais porte la mention « scénario non valide ».
- Le commentaire exporté est celui du scénario s'il existe ; sinon un fallback est généré à la volée.

## 10. Frontend

- **Layout** : barre de scénarios, colonne de saisie à gauche (sticky), résultats à droite ; le panneau de saisie reste visible pendant la lecture.
- **Saisie** : groupes *Site & population*, *Densité & trame*, *Normes & cohérence*, *Voirie*, *Autres affectations*.
- **Unités** : badge à côté de chaque champ, sélecteur m²/ha pour la surface, conversion affichée.
- **Calcul** : recalcul automatique avec debounce de 280 ms ; les erreurs de champ sont mappées aux champs concernés.
- **Feedback** : bandeau de cohérence non intrusif, badges `Erreur / Avertissement / Information`, `role="alert"` et `aria-live`.
- **Traçabilité** : chaque KPI ou ligne d'affectation ouvre un dialogue « formule » avec expression, substitution, unité, source et identifiant.
- **Bilan** : barre empilée accessible (`role="img"` + libellé textuel) et tableau avec pourcentages et reste.
- **Scénarios** : enregistrement, mise à jour, duplication, suppression, comparaison de 2 à 3 scénarios.
- **Partage** : dialogue avec lien copiable ; route `/share/{token}` en lecture seule avec exports.
- **Accessibilité** : audit Lighthouse 100/100 (accessibilité, bonnes pratiques, SEO), focus visible, fermeture des dialogues par Échap, libellés explicites.
- **Typographie** : chiffres en `font-variant-numeric: tabular-nums`, unités discrètes, aucune animation décorative.

## 11. Tests et validation

- `pytest` : 115 tests.
  - `engine/tests` : unités, formules, bilan, cohérence, chargement des règles, cas de référence.
  - `ai/tests` : contexte fermé, placeholders, vérificateur, recommandations, fallback.
  - `api/tests` : calcul, CRUD, duplication, partage, révocation, exports, isolation des espaces et des comptes, authentification, plans/paiements, réinitialisation/vérification, limitation de débit, en-têtes de sécurité, sauvegarde SQLite.
- `ruff` et `mypy` en mode strict sur `engine`, `ai`, `api`, `reporting`.
- `tsc --noEmit` en mode strict sur le frontend.
- Build Vite de production.
- Audit Lighthouse sur le parcours principal : accessibilité 1.00, bonnes pratiques 1.00, SEO 1.00.
- Cas de référence : `P=1000`, `TOL=2.5`, `S=100 000 m²`, `COS=1.0`, `CES=0.35`, espaces verts `10 m²/hab`, équipements `15 m²/hab`, voirie `15 000 m²`.
  - logements `400`, emprise `35 000 m²`, SDP `100 000 m²`, niveaux `2,857`, surface moyenne `250 m²`, espaces verts `10 000 m²`, équipements `15 000 m²`, total `75 000 m²`, reste `25 000 m²`.

## 12. Jalons

| Jalon | Livrable | État |
|---|---|---|
| 1 | Règles + moteur + tests | **Terminé** — 23 formules, 10 règles, hash stable |
| 2 | IA ancrée + garde-fous | **Terminé** — fallback garanti, nombres non approuvés rejetés |
| 3 | API + export | **Terminé** — calcul, scénarios, partage, PDF/DOCX vérifiés |
| 4 | UI française | **Terminé** — parcours complet, alertes temps réel, comparaison, exports |
| 5 | SaaS comptes | **Terminé** — inscription/connexion, cloisonnement des scénarios |
| 6 | Plans Free/Pro | **Terminé** — échéances, paiements manuels, console d'administration |
| 7 | Sécurité et exploitation | **Terminé** — reset/vérification, CSP, limitation, sauvegardes, Docker/CI |

## 13. Environnement de développement

Python 3.12.10 : `%LOCALAPPDATA%\Programs\Python\Python312\python.exe`.  
Node.js 26.14.0 : `%LOCALAPPDATA%\Programs\nodejs\` (non ajouté au `PATH` global).

```powershell
$python = "$env:LOCALAPPDATA\Programs\Python\Python312\python.exe"
& $python -m pip install -e ".[dev,api,export]"
.\scripts\check.cmd
.\scripts\build-web.cmd
.\scripts\dev.cmd
```

## 14. Décisions validées

1. **Voirie / trame** : saisie manuelle par défaut, ratio du site et estimation optionnelle sur grille. L'estimation sur trame est explicitement non normative et l'orientation reste une métadonnée.
2. **Arrondi des logements** : calcul exact, `ceil` pour le nombre programme, valeur exacte pour la surface moyenne par logement.
3. **Persistance** : SQLite mono-nœud, espace anonyme conservé, comptes et plans datés, scénarios nommés et duplicables, lien de partage en lecture seule. La facturation reste manuelle (pas de prélèvement automatique).
4. **Fournisseur IA** : endpoint OpenAI-compatible configurable par variables d'environnement, avec presets gratuits Gemini, Groq, OpenRouter et Ollama local, ou endpoint personnalisé.
5. **Ventilation des équipements** : aucune part sectorielle par défaut ; elle est définie par l'utilisateur ou par un profil local.
6. **PDF** : `fpdf2` remplace Playwright/Chromium pour supprimer une dépendance lourde et fragile sous Windows. Le contenu et la pagination sont maîtrisés côté serveur.
7. **Rapport `rapport v1.0.pdf`** : non lu. Aucune exigence de ce document ne prime sur la présente architecture ; il pourra être confronté au moteur dans une itération ultérieure.
