# Calculatrice de l'urbaniste

Application web pédagogique de **pré-dimensionnement urbain** fondée sur la méthode d'Alberto Zucchelli (*Introduction à l'urbanisme opérationnel et à la composition urbaine*, OPU, 1983).

Le moteur calcule tout de manière déterministe. L'IA ne calcule jamais : elle rédige une lecture du résultat, à partir d'un contexte fermé, puis ses nombres sont vérifiés. Sans fournisseur LLM, un repli déterministe produit toujours une note exploitable.

## Statut

**Les jalons du MVP et les phases SaaS (comptes, plans, exploitation) sont terminés.**

- Moteur déterministe, profil de règles versionné et suite `pytest` : opérationnels.
- Couche IA ancrée, vérificateur numérique et fallback : opérationnels.
- API FastAPI, persistance SQLite, liens de partage et exports PDF/DOCX : opérationnels.
- Interface React/TypeScript/Vite/Tailwind en français : opérationnelle.
- SaaS : comptes, plans Free/Pro datés, paiements manuels, administration
  tokenisée, réinitialisation de mot de passe, durcissement HTTP, limitation des
  tentatives, sauvegardes SQLite à chaud, Docker/CI et guide de déploiement.

Vérifications locales : **115 tests `pytest`**, `ruff` et `mypy` sans erreur, build TypeScript/Vite sans erreur, audit Lighthouse **100/100** en accessibilité, bonnes pratiques et SEO sur le parcours principal.

## Fonctionnalités

- **Calcul en temps réel** : logements, emprise bâtie, SDP, niveaux moyens, densités, surfaces par habitant.
- **Tableau de bord SaaS** : navigation latérale, bannière d'accueil, indicateurs clés, projets récents, donut de répartition du programme, actions rapides, raccourcis de calculateurs et assistant IA.
- **Traçabilité complète** : chaque indicateur ouvre sa formule, sa substitution, son unité, son identifiant et sa source.
- **Alertes de cohérence non intrusives** : erreur, avertissement, information, avec piste de correction et règle déclencheuse.
- **Bilan foncier** fondé sur l'**emprise bâtie**, jamais sur la SDP, avec barre de répartition et reste non affecté.
- **Scénarios** : création, mise à jour, duplication, comparaison de 2 à 3 scénarios, suppression.
- **Partage en lecture seule** par lien tokenisé, sans compte utilisateur.
- **Exports PDF et DOCX** : hypothèses, formules, bilan, cohérence, commentaire et avertissement méthodologique.
- **Lecture pédagogique** : commentaire IA vérifié ou repli déterministe, avec fournisseurs gratuits préréglés (Gemini, Groq, OpenRouter, Ollama) et recommandations rattachées aux alertes.
- **Unités** : m², habitants, logements, niveaux et ratios décimaux en interne ; conversion m²/ha à la frontière de l'interface.
- **Accessibilité** : navigation clavier, dialogues, contrastes AA, `aria-live` pour les messages, chiffres en `tabular-nums`.
- **SaaS (Phase 2)** : comptes utilisateurs, e-mails, mots de passe (PBKDF2), tokens de session, cloisonnement par utilisateur des scénarios (frontend : écran de connexion/inscription branché sur l’API, mode anonyme conservé).
- **Plans (Phase 3)** : chaque compte porte un plan `free` ou `pro`, avec dates de début et d'échéance. Un Pro expiré est automatiquement présenté comme `free`. L'activation et les paiements sont **manuels** via la console d'administration protégée par `CALC_ADMIN_TOKEN` ; aucun prélèvement automatique.
- **Administration** : console web (comptes, plans, échéances, encaissements, historique) et API `/api/admin/*`. Génération de liens de réinitialisation à usage unique lorsque SMTP n'est pas configuré.
- **Sécurité des comptes** : changement de mot de passe (révocation des autres sessions), réinitialisation par e-mail ou par lien admin, vérification d'e-mail optionnelle, jetons stockés hachés en SHA-256.
- **Exploitation (Phase 4)** : en-têtes de sécurité et CSP stricte, limitation des tentatives de connexion/inscription/réinitialisation, SQLite en WAL, sauvegarde à chaud (`scripts\backup.cmd`), lanceur de production (`scripts\run-prod.cmd`), image Docker + compose, CI GitHub Actions et guide de déploiement HTTPS, service et restauration.

## Architecture

```text
calculatrice-urbaniste/
├─ rules/                Profil YAML versionné (source de vérité des normes)
├─ engine/               Formules pures, bilan, cohérence, orchestration
├─ ai/                   Contexte fermé, vérificateur, fallback Jinja2
├─ api/                  FastAPI, schémas, SQLite, endpoints, service SPA
├─ reporting/            Rendu PDF (fpdf2) et DOCX (python-docx)
├─ web/                  React + TypeScript + Vite + Tailwind
├─ docs/                 Architecture, API, déploiement, ancrage IA, LLM gratuit
├─ scripts/              Vérification, tests, build, lancement, sauvegarde
├─ .github/workflows/    CI : ruff, mypy, pytest, build frontend, image Docker
├─ Dockerfile            Image de production multi-étapes
├─ docker-compose.yml    Service unique + volume SQLite
├─ storage/              SQLite local (ignoré par git)
├─ pyproject.toml
└─ README.md
```

Le détail des décisions, du contrat de calcul et des garanties IA se trouve dans [`docs/architecture.md`](docs/architecture.md). Les routes sont documentées dans [`docs/api.md`](docs/api.md), les garde-fous dans [`docs/ai-grounding.md`](docs/ai-grounding.md) et l'exploitation dans [`docs/deployment.md`](docs/deployment.md).

## Prérequis

- **Python 3.12+**
- **Node.js 20+** et npm pour construire l'interface

Sur la machine de développement actuelle :

- Python : `%LOCALAPPDATA%\Programs\Python\Python312\python.exe`
- Node.js : `%LOCALAPPDATA%\Programs\nodejs\node.exe` (non ajouté au `PATH` global)

Les scripts `scripts/*.cmd` détectent ces emplacements et retombent sur le `PATH` classique s'ils sont absents.

## Installation

```powershell
$python = "$env:LOCALAPPDATA\Programs\Python\Python312\python.exe"
& $python -m pip install -e ".[dev,api,export]"

# Dépendances frontend
$nodeDir = "$env:LOCALAPPDATA\Programs\nodejs"
$env:PATH = "$nodeDir;$env:PATH"
Push-Location web
npm install --no-audit --no-fund
Pop-Location
```

## Lancer l'application

### Mode production local (FastAPI sert le build)

```powershell
.\scripts\build-web.cmd
.\scripts\dev.cmd
```

Ouvrir <http://127.0.0.1:8000>. FastAPI sert l'API sous `/api` et l'interface compilée depuis `web/dist`.

Pour une instance exposée (sans rechargement, un seul worker, en-têtes de proxy) :

```powershell
.\scripts\run-prod.cmd
```

HTTPS, service systemd/NSSM, sauvegardes et restauration : [`docs/deployment.md`](docs/deployment.md).

### Docker

```bash
cp .env.example .env
# renseigner CALC_ADMIN_TOKEN, SMTP éventuel…
docker compose up -d --build
```

L'application écoute sur `127.0.0.1:8000`, la base vit dans le volume `calc-data`. Détails, sauvegarde et mise à jour : [`docs/deployment.md`](docs/deployment.md#docker).

Sauvegarde à chaud de la base (sans arrêter le service) :

```powershell
.\scripts\backup.cmd
```

### Mode développement frontend (Vite + proxy API)

Terminal 1 :

```powershell
$python = "$env:LOCALAPPDATA\Programs\Python\Python312\python.exe"
& $python -m uvicorn api.main:app --reload --host 127.0.0.1 --port 8000
```

Terminal 2 :

```powershell
$nodeDir = "$env:LOCALAPPDATA\Programs\nodejs"
$env:PATH = "$nodeDir;$env:PATH"
Push-Location web
npm run dev
Pop-Location
```

Ouvrir <http://127.0.0.1:5173>. Vite redirige `/api` vers `127.0.0.1:8000`.

## Vérifications

```powershell
.\scripts\check.cmd       # ruff + mypy (engine, ai, api, reporting) + pytest
.\scripts\check-web.cmd   # TypeScript strict, sans émission
.\scripts\test.cmd        # pytest seul
```

Contrôle manuel du profil de règles :

```powershell
$python = "$env:LOCALAPPDATA\Programs\Python\Python312\python.exe"
& $python -m engine.rules_loader rules/zucchelli-1983.yaml
```

## Configuration

Copier [`.env.example`](.env.example) vers `.env`. Le fichier est chargé automatiquement au démarrage ; les variables déjà définies dans le shell priment.

| Variable | Défaut | Rôle |
|---|---|---|
| `CALC_RULES_PATH` | `rules/zucchelli-1983.yaml` | Profil de règles chargé au démarrage |
| `CALC_DB_PATH` | `storage/calculatrice.sqlite3` | Base SQLite des scénarios |
| `CALC_WEB_DIST` | `web/dist` | Build frontend servi par FastAPI |
| `CALC_ADMIN_TOKEN` | vide | Jeton d'administration (plans, paiements, liens) ; vide = routes `/api/admin/*` désactivées |
| `CALC_HOST` / `CALC_PORT` | `127.0.0.1` / `8000` | Écoute de `scripts\run-prod.cmd` |
| `CALC_AUTH_LOGIN_MAX` / `CALC_AUTH_LOGIN_WINDOW_S` | `10` / `300` | Échecs de connexion par IP et par fenêtre |
| `CALC_AUTH_REGISTER_MAX` / `CALC_AUTH_REGISTER_WINDOW_S` | `20` / `3600` | Inscriptions par IP et par fenêtre |
| `CALC_AUTH_RESET_MAX` / `CALC_AUTH_RESET_WINDOW_S` | `5` / `900` | Demandes de réinitialisation par IP et par fenêtre |
| `CALC_SMTP_HOST` / `CALC_SMTP_FROM` | vide | SMTP optionnel ; vide = liens générés par l'admin |
| `CALC_APP_BASE_URL` | `http://127.0.0.1:8000` | URL publique des liens e-mail |
| `CALC_AI_PROVIDER` | vide | `gemini`, `groq`, `openrouter`, `ollama` ou `custom` ; vide = repli déterministe |
| `CALC_AI_BASE_URL` | selon fournisseur | Endpoint OpenAI-compatible ; surcharge le preset |
| `CALC_AI_API_KEY` | vide | Clé du fournisseur, jamais exposée au navigateur |
| `CALC_AI_MODEL` | selon fournisseur | Nom du modèle ; surcharge le preset |
| `CALC_AI_TIMEOUT_S` | `45` | Délai maximal d'appel |

### Brancher un LLM gratuit

Le plus simple est **Gemini** (palier gratuit, sans carte bancaire) :

```dotenv
CALC_AI_PROVIDER=gemini
CALC_AI_API_KEY=AIza...
CALC_AI_MODEL=gemini-3.5-flash-lite
```

Redémarrer ensuite `.\scripts\dev.cmd`, puis cliquer sur **Générer la lecture**. Le badge affiche **Lecture IA vérifiée** et le nom du modèle. Les autres presets sont `groq`, `openrouter` et `ollama` (100 % local, sans clé).

Guide détaillé, quotas, dépannage et confidentialité : [`docs/free-llm.md`](docs/free-llm.md). Le fournisseur doit exposer une API compatible `POST /chat/completions`. Sans fournisseur, toutes les explications utilisent le template Jinja2 local.

## API

Toutes les routes privées acceptent un en-tête `X-Workspace-Id` (1 à 64 caractères alphanumériques, `_` ou `-`). L'interface génère un identifiant anonyme stable dans `localStorage`. Sans en-tête, l'espace `default` est utilisé. Si un jeton `Authorization: Bearer` est fourni, il prime : les scénarios sont alors rattachés au compte connecté.

| Méthode | Route | Rôle |
|---|---|---|
| `GET` | `/api/health` | État du service et profil chargé |
| `POST` | `/api/auth/register` | Créer un compte (201) |
| `POST` | `/api/auth/login` | Connexion, renvoie un jeton `Bearer` |
| `GET` | `/api/auth/me` | Profil du compte connecté |
| `POST` | `/api/auth/logout` | Révoquer le jeton courant (204) |
| `POST` | `/api/auth/password` | Changer le mot de passe connecté |
| `POST` | `/api/auth/forgot-password` | Demander un lien de réinitialisation |
| `POST` | `/api/auth/reset-password` | Consommer un lien de réinitialisation |
| `POST` | `/api/auth/verify-email` | Vérifier une adresse e-mail |
| `GET` | `/api/admin/overview` | Indicateurs et derniers paiements |
| `GET` | `/api/admin/users` | Lister les comptes |
| `PUT` | `/api/admin/users/{user_id}/plan` | Changer un plan et son échéance |
| `POST` | `/api/admin/users/{user_id}/payments` | Enregistrer un paiement manuel |
| `GET` | `/api/admin/users/{user_id}/payments` | Historique des paiements |
| `DELETE` | `/api/admin/payments/{payment_id}` | Supprimer un paiement |
| `POST` | `/api/admin/users/{user_id}/reset-token` | Générer un lien de réinitialisation |
| `GET` | `/api/rules` | Profil complet, formules, règles, hash |
| `POST` | `/api/calculate` | Calcul déterministe sans persistance |
| `POST` | `/api/explain` | Calcul + commentaire IA/fallback |
| `GET` | `/api/scenarios` | Liste des scénarios de l'espace |
| `POST` | `/api/scenarios` | Créer un scénario |
| `GET` | `/api/scenarios/{id}` | Lire un scénario |
| `PUT` | `/api/scenarios/{id}` | Mettre à jour nom, description, hypothèses |
| `DELETE` | `/api/scenarios/{id}` | Supprimer |
| `POST` | `/api/scenarios/{id}/duplicate` | Dupliquer |
| `POST` | `/api/scenarios/{id}/explain` | Générer et stocker le commentaire |
| `POST` | `/api/scenarios/{id}/share` | Créer ou renvoyer le lien de partage |
| `DELETE` | `/api/scenarios/{id}/share` | Révoquer le lien |
| `GET` | `/api/share/{token}` | Lire un scénario partagé (public) |
| `GET` | `/api/scenarios/{id}/export.pdf` | Exporter en PDF |
| `GET` | `/api/scenarios/{id}/export.docx` | Exporter en DOCX |
| `GET` | `/api/share/{token}/export.pdf` | Exporter un scénario partagé |
| `GET` | `/api/share/{token}/export.docx` | Exporter un scénario partagé |

La documentation OpenAPI interactive est disponible sur <http://127.0.0.1:8000/docs>.

### Exemple de calcul

```bash
curl -X POST http://127.0.0.1:8000/api/calculate \
  -H "Content-Type: application/json" \
  -d '{
    "inputs": {
      "population": 1000,
      "tol": 2.5,
      "site_area_m2": 100000,
      "cos": 1.0,
      "ces": 0.35,
      "allocations": {
        "green_space": {"mode": "norm"},
        "facilities": {"mode": "norm"},
        "roads": {"mode": "manual", "manual_m2": 15000}
      }
    }
  }'
```

## Profil de règles

Le profil `zucchelli-1983` v1.0.0 contient **23 formules** et **10 règles de cohérence**. Son hash SHA-256 est stocké avec chaque scénario :

```text
21405a9600f21f95616c27ce061257d6437d370023c3b4503e285988f9dd3696
```

Les règles sont chargées avec Pydantic en mode strict. Le YAML configure des paramètres, des textes et des activations ; il ne contient **aucune expression exécutable**. Chaque `formula.id` correspond à une fonction pure testée du moteur. Voir [`rules/README.md`](rules/README.md).

## Cas de référence

Entrées : `P = 1 000`, `TOL = 2,5`, `S = 100 000 m²`, `COS = 1,0`, `CES = 0,35`, espaces verts `10 m²/hab.`, équipements `15 m²/hab.`, voirie `15 000 m²`.

| Indicateur | Valeur |
|---|---|
| Logements exacts | `400` |
| Logements du programme | `400` |
| Emprise bâtie | `35 000 m²` |
| Surface de plancher | `100 000 m²` |
| Niveaux moyens | `2,857` |
| Surface moyenne par logement | `250 m²` |
| Espaces verts | `10 000 m²` |
| Équipements | `15 000 m²` |
| Voirie | `15 000 m²` |
| Total affecté | `75 000 m²` |
| Reste non affecté | `25 000 m²` |

Le seul signal de cohérence attendu sur ce cas est une information `surface_remainder`.

## Limites et avertissements

- Outil **pédagogique** de pré-dimensionnement : il ne remplace ni un PLU, ni une étude de faisabilité, ni un avis réglementaire.
- Les références de page de l'ouvrage source restent à vérifier avant usage académique (`page_citations_verified: false` dans le profil).
- La voirie sur trame est une estimation de l'outil, explicitement non normative ; l'orientation est une métadonnée.
- Aucune ventilation sectorielle par défaut n'est inventée pour les équipements.
- Le PDF est produit avec `fpdf2` et une police système, sans dépendance à Chromium. C'est une évolution assumée par rapport à l'architecture initiale (Playwright), pour supprimer une dépendance lourde et fragile sous Windows.
- Les scénarios sont isolés par compte authentifié ou par espace anonyme (`X-Workspace-Id`) ; un lien de partage donne un accès en lecture seule au scénario concerné.
- Déploiement mono-nœud : SQLite (WAL) et limiteur de tentatives en mémoire. La montée en charge multi-instances demanderait PostgreSQL et un limiteur partagé.
- Pas de facturation automatisée : les paiements sont saisis manuellement. Les e-mails de vérification/réinitialisation nécessitent SMTP ; sinon l'administrateur génère un lien à usage unique.

## Tests

- `engine/tests` : unités, formules, bilan, cohérence, chargement des règles, cas de référence.
- `ai/tests` : contexte fermé, placeholders, vérification numérique, recommandations, fallback.
- `api/tests` : calcul, CRUD scénarios, duplication, partage, révocation, exports, isolation des espaces de travail et des comptes, authentification, plans et paiements, réinitialisation/vérification, limitation de débit, en-têtes de sécurité, sauvegarde SQLite et code d'administration.

```powershell
.\scripts\check.cmd
```
