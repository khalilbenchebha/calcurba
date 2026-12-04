# API — Calculatrice de l'urbaniste

Base locale : `http://127.0.0.1:8000`. Documentation interactive : `/docs`, schéma OpenAPI : `/openapi.json`.

## Conventions

- Les corps sont en JSON UTF-8. Les clients doivent envoyer `Content-Type: application/json`.
- Les unités sont canoniques : **m²**, **habitants**, **logements**, **niveaux**, ratios décimaux (`0.35` = 35 %). Les hectares ne sont convertis que dans l'interface.
- Les espaces privés sont identifiés par l'en-tête `X-Workspace-Id` :

```http
X-Workspace-Id: e7c4ba438b24429385bf780f6585b1b9
```

Valeur acceptée : 1 à 64 caractères `[A-Za-z0-9_-]`. Sans en-tête, l'espace `default` est utilisé. Le frontend génère un identifiant anonyme et le conserve dans `localStorage`.

- **Authentification SaaS** : en plus de l'espace de travail anonyme, les scénarios peuvent être rattachés à un compte. Un utilisateur authentifié voit uniquement ses propres scénarios ; l'espace de travail (`X-Workspace-Id`) n'a alors pas d'effet pour les routes protégées.
- Les modèles sont **stricts** : toute propriété inconnue est rejetée avec HTTP 422.
- Erreur de validation métier :

```json
{
  "detail": "La surface du site doit être strictement positive.",
  "errors": [
    { "field": "site_area_m2", "message": "doit être > 0" }
  ]
}
```

- Erreur Pydantic de corps :

```json
{
  "detail": [
    {
      "type": "missing",
      "loc": ["body", "inputs", "population"],
      "msg": "Field required",
      "input": {}
    }
  ]
}
```

## Santé et règles

### `GET /api/health`

```json
{
  "status": "ok",
  "profile": "zucchelli-1983",
  "version": "1.0.0",
  "sha256": "21405a9600f21f95616c27ce061257d6437d370023c3b4503e285988f9dd3696"
}
```

### `GET /api/rules`

Retourne le profil complet : métadonnées, source, normes, bornes de validation, unités, 23 formules, 10 règles de cohérence, hash et état du fournisseur IA (`ai_configured`, `ai_provider`, `ai_model`).

Chaque formule expose `id`, `label`, `expression`, les entrées attendues, les dépendances, `source_ref`, `source_note` et `explanation`. Chaque règle expose `id`, `engine_key`, `severity`, `params`, `message` et `remediation`.

## Calcul

### `POST /api/calculate`

Corps :

```json
{
  "inputs": {
    "population": 1000,
    "tol": 2.5,
    "site_area_m2": 100000,
    "cos": 1.0,
    "ces": 0.35,
    "green_m2_per_inhabitant": null,
    "facilities_m2_per_inhabitant": null,
    "allocations": {
      "green_space": { "mode": "norm", "manual_m2": null },
      "facilities": {
        "mode": "norm",
        "manual_m2": null,
        "ventilation": []
      },
      "roads": {
        "mode": "manual",
        "manual_m2": 15000,
        "ratio_of_site": null,
        "frame_grid": null
      },
      "other": { "enabled": false, "items": [] }
    }
  }
}
```

`green_m2_per_inhabitant` et `facilities_m2_per_inhabitant` à `null` appliquent les normes du profil. Une valeur non nulle surcharge la norme pour ce calcul.

Modes de voirie :

- `manual` : `manual_m2` requis ;
- `ratio_of_site` : `ratio_of_site` entre 0 et 1 ;
- `frame_grid` : `frame_grid` avec `block_width_m`, `block_depth_m`, `road_width_m` strictement positifs ; `orientation_deg` est une métadonnée non normative.

Réponse : `{ "result": CalculationResult }` avec :

- `rules` : `profile_id`, `version`, `sha256` ;
- `inputs` : entrées normalisées ;
- `norms` : normes effectivement appliquées ;
- `results` : dictionnaire d'indicateurs `{ value, unit, formula_id }` ;
- `balance` : catégories, total affecté, reste et dépassement ;
- `findings` : alertes de cohérence avec `severity`, `message`, `remediation`, `rule_ref`, `formula_refs`, `input_refs` ;
- `formula_traces` : expression, substitution, résultat, source.

### `POST /api/explain`

Même corps que `/api/calculate`, avec `scenario_name` optionnel. Calcule puis renvoie :

```json
{
  "result": { "...": "CalculationResult" },
  "commentary": {
    "title": "Note de lecture — Scénario de référence",
    "sections": [
      { "id": "programme", "title": "Lecture du programme", "text": "..." }
    ],
    "recommendations": [
      { "finding_code": "surface_remainder", "title": "...", "text": "..." }
    ],
    "source": "fallback",
    "verified": true,
    "model": null,
    "fallback_reason": "Aucun fournisseur LLM configuré."
  }
}
```

`source` vaut `llm` ou `fallback`. Un commentaire `llm` n'est renvoyé que si le vérificateur accepte tous les nombres, placeholders, longueurs et références de findings.

## Authentification

### `POST /api/auth/register`

```json
{
  "email": "urbaniste@example.com",
  "password": "supersecret1"
}
```

Réponse `201` :

```json
{
  "user": {
    "id": "9f1c...",
    "email": "urbaniste@example.com",
    "plan": "free",
    "created_at": "2026-12-03T09:12:00+00:00",
    "updated_at": "2026-12-03T09:12:00+00:00",
    "plan_started_at": null,
    "plan_expires_at": null,
    "email_verified": false
  },
  "token": {
    "access_token": "opaque-session-token",
    "token_type": "bearer",
    "expires_at": "2026-12-31T09:12:00+00:00"
  }
}
```

`409` si l'e-mail existe déjà. `422` si le format e-mail ou la longueur du mot de passe est invalide. Si SMTP est configuré, un e-mail de vérification est envoyé ; sinon le compte reste utilisable avec `email_verified: false`.

### `POST /api/auth/login`

Mêmes champs que l'inscription. Retour identique. `401` si l'e-mail ou le mot de passe est incorrect. `429` avec `Retry-After` au-delà de `CALC_AUTH_LOGIN_MAX` échecs par fenêtre.

### `POST /api/auth/logout`

Révoque le token courant. `204`. Aucun corps requis.

### `GET /api/auth/me`

Retourne l'utilisateur courant (`id`, `email`, `plan`, dates, `email_verified`). Le `plan` est le **plan effectif** : un abonnement Pro dont `plan_expires_at` est passé est renvoyé comme `free`, tout en conservant la date d'échéance. Protégé par bearer token. `401` si la session est absente ou expirée/révoquée.

### `POST /api/auth/password`

Change le mot de passe de l'utilisateur connecté.

```json
{ "current_password": "ancien", "new_password": "nouveau123" }
```

Réponse `200` avec un nouveau `AuthTokenResponse` : toutes les autres sessions sont révoquées, la session courante reçoit un token neuf. `401` si le mot de passe actuel est faux.

### `POST /api/auth/forgot-password`

```json
{ "email": "urbaniste@example.com" }
```

Réponse `202` générique (ne révèle pas si le compte existe). `503` si SMTP n'est pas configuré — l'administrateur peut alors générer un lien manuellement. `429` au-delà de `CALC_AUTH_RESET_MAX` demandes.

### `POST /api/auth/reset-password`

```json
{ "token": "lien-usage-unique", "password": "nouveau123" }
```

`204` en cas de succès. Le token est à usage unique, expire après 60 minutes et révoque toutes les sessions. `400` si le lien est invalide, déjà utilisé ou expiré.

### `POST /api/auth/verify-email`

```json
{ "token": "jeton-verification" }
```

Réponse `200` : `{ "email_verified": true }`. Lien valable 24 heures, usage unique. `POST /api/auth/resend-verification` (authentifié) renvoie `202`, ou `503` si SMTP n'est pas configuré.

## Administration

Toutes les routes `/api/admin/*` exigent un jeton de déploiement :

```http
Authorization: Bearer <CALC_ADMIN_TOKEN>
```

`403` si `CALC_ADMIN_TOKEN` est vide (administration désactivée) ou incorrect. Le jeton n'est jamais envoyé par le serveur : la console web le demande à l'administrateur et le conserve en `sessionStorage` jusqu'au verrouillage de l'onglet.

### `GET /api/admin/overview`

Indicateurs : `user_count`, `pro_count`, `payment_total_cents`, `currency` et les 8 derniers paiements (`recent_payments`).

### `GET /api/admin/users`

Liste des comptes (`UserResponse[]`), triés par création décroissante (limite 500).

### `PUT /api/admin/users/{user_id}/plan`

```json
{ "plan": "pro", "plan_expires_at": "2027-12-03T00:00:00Z" }
```

`plan` vaut `free` ou `pro`. Pour `free`, les dates sont effacées. Pour `pro`, `plan_expires_at` est optionnel : sans échéance, l'abonnement reste actif jusqu'à passage manuel en `free`. Réponse `200` avec l'utilisateur (plan effectif). `404` si l'utilisateur n'existe pas, `422` si le plan est inconnu.

### `POST /api/admin/users/{user_id}/payments`

Enregistre un paiement manuel (virement, espèces, facture…).

```json
{
  "amount_cents": 4900,
  "currency": "EUR",
  "period_start": "2026-12-03T00:00:00Z",
  "period_end": "2027-12-03T00:00:00Z",
  "method": "virement",
  "reference": "FAC-2026-001",
  "note": "Abonnement annuel",
  "activate_pro": true
}
```

Réponse `201` avec le paiement. `period_end` est obligatoire si `activate_pro` est vrai ; l'échéance Pro est prolongée sans jamais raccourcir une échéance existante. `422` si la période est incohérente.

### `GET /api/admin/users/{user_id}/payments`

Historique des paiements du compte, du plus récent au plus ancien.

### `DELETE /api/admin/payments/{payment_id}`

Supprime un enregistrement de paiement. `204`, ou `404` s'il n'existe pas. Le plan du compte n'est pas recalculé automatiquement.

### `POST /api/admin/users/{user_id}/reset-token`

Génère un lien de réinitialisation à usage unique (60 minutes) :

```json
{ "token": "…", "expires_at": "2026-12-04T10:00:00+00:00" }
```

L'interface le présente sous la forme `<CALC_APP_BASE_URL>/?reset=<token>`. Si SMTP est configuré, le lien est aussi envoyé par e-mail. À utiliser lorsque l'utilisateur a perdu son mot de passe et que l'e-mail automatique est indisponible.

> Sécurité : le jeton admin est un secret de déploiement. Servez l'application en HTTPS, ne le committez jamais dans `.env` et verrouillez la console après usage.

## Scénarios

### `GET /api/scenarios`

Liste triée par mise à jour décroissante. Chaque résumé contient `id`, `name`, `description`, `created_at`, `updated_at`, `share_token`, `rules` et un sous-ensemble de `metrics` (`dwellings_planned`, `built_footprint_m2`, `floor_area_m2`, `avg_levels`, `density_hab_per_ha`, `allocated_total_m2`, `balance_remainder_m2`).

### `POST /api/scenarios`

```json
{
  "name": "Variante 1 200 habitants",
  "description": "Hypothèse de travail",
  "inputs": { "...": "Inputs" }
}
```

Réponse `201` : `ScenarioDetail` (résumé + `inputs`, `result`, `commentary`).

### `GET /api/scenarios/{id}`

Retourne `ScenarioDetail`. `404` si le scénario n'appartient pas à l'espace de travail.

### `PUT /api/scenarios/{id}`

Champs modifiables : `name`, `description`, `inputs`. Si `inputs` est fourni, le résultat est recalculé et le commentaire stocké est effacé. Le hash du profil courant est enregistré avec le nouveau résultat.

### `DELETE /api/scenarios/{id}`

`204` en cas de succès, `404` sinon.

### `POST /api/scenarios/{id}/duplicate`

Crée une copie indépendante, renommée avec le suffixe `(copie)`. Réponse `201`.

### `POST /api/scenarios/{id}/explain`

Génère un commentaire pour le résultat stocké, le persiste et renvoie le `ScenarioDetail` mis à jour.

## Partage

### `POST /api/scenarios/{id}/share`

```json
{
  "token": "n5yb0x8A6X7f6bXxtX-KrZB6",
  "path": "/share/n5yb0x8A6X7f6bXxtX-KrZB6"
}
```

Le token est stable jusqu'à révocation. Aucune authentification n'est requise pour la lecture.

### `DELETE /api/scenarios/{id}/share`

Révoque le token. `204` en cas de succès.

### `GET /api/share/{token}`

Retourne `ShareDetail` : nom, description, entrées, résultat, commentaire éventuel et règles. `404` si le token est inconnu ou révoqué. Le frontend sert la vue `/share/{token}` en lecture seule.

## Exports

### `GET /api/scenarios/{id}/export.pdf`  
### `GET /api/scenarios/{id}/export.docx`  
### `GET /api/share/{token}/export.pdf`  
### `GET /api/share/{token}/export.docx`

Réponse binaire avec `Content-Disposition: attachment`. Le PDF est produit par `fpdf2`, le DOCX par `python-docx`. Contenu :

1. hypothèses et normes appliquées ;
2. indicateurs et bilan foncier ;
3. alertes de cohérence ;
4. formules et substitutions ;
5. lecture pédagogique (commentaire stocké ou fallback généré pour l'export) ;
6. avertissement méthodologique et hash du profil.

Si le scénario contient des alertes `error`, l'export reste disponible mais porte la mention « scénario non valide ».

## Interface servie par FastAPI

Toute route non-API retombe sur `web/dist/index.html` (SPA). Les assets sont servis sous `/assets`. Si `web/dist` est absent, l'API renvoie `404` avec le message invitant à lancer `npm run build`.

## Sécurité et limites

- **En-têtes** : toutes les réponses portent `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy` et une `Content-Security-Policy` stricte (`default-src 'self'`, `frame-ancestors 'none'`).
- **Authentification** : mots de passe hachés en PBKDF2 (100 000 itérations), jetons opaques de 32 octets, expiration à 30 jours, révocation à la déconnexion. Les jetons de session, de réinitialisation et de vérification sont stockés **hachés en SHA-256** : une fuite de la base ne donne pas de jeton utilisable.
- **Réinitialisation** : liens à usage unique (60 min) générés par e-mail ou par l'administrateur ; le changement de mot de passe révoque toutes les autres sessions.
- **Limitation de débit** : `POST /api/auth/login`, `/api/auth/register`, `/api/auth/forgot-password` et `/api/auth/reset-password` répondent `429` avec `Retry-After` au-delà des seuils configurés (`CALC_AUTH_*`). Les compteurs sont en mémoire, par adresse IP ; un redémarrage les remet à zéro et plusieurs workers ne les partagent pas.
- **Administration** : jeton unique `CALC_ADMIN_TOKEN` comparé en temps constant ; vide = endpoints désactivés. La console web ne le stocke qu'en `sessionStorage`.
- **Base** : SQLite en mode WAL avec `busy_timeout` de 10 s ; sauvegardes à chaud via `scripts\backup.cmd`.
- **Isolation** : chaque scénario appartient soit à un compte (`user:<id>`), soit à un espace anonyme (`X-Workspace-Id`). Les routes partagées restent publiques en lecture seule.

Voir [`docs/deployment.md`](deployment.md) pour l'exploitation (HTTPS, service, sauvegardes, mise à jour).
