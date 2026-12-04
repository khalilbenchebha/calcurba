# Déploiement

Guide d'exploitation de l'instance **auto-hébergée** (Phase 4). L'application est un
service unique : FastAPI sert à la fois l'API `/api` et l'interface compilée, et
stocke comptes, sessions et scénarios dans une base SQLite locale.

## Topologie

```text
Navigateur ──HTTPS──> reverse proxy (Caddy / Nginx)
                          │ HTTP local
                          ▼
                    uvicorn 127.0.0.1:8000
                          │
        ┌─────────────────┼──────────────────┐
        ▼                 ▼                  ▼
   web/dist (SPA)    /api (FastAPI)    storage/*.sqlite3
```

Un seul processus uvicorn est recommandé. Le limiteur de tentatives
d'authentification vit en mémoire : plusieurs workers ou réplicas auraient chacun
leurs propres compteurs, et SQLite n'aime pas les écritures concurrentes
multi-processus (le mode WAL absorbe la lecture, pas une charge d'écriture élevée).

## Prérequis

- Python 3.12+
- Node.js 20+ (uniquement pour construire le frontend)
- Un nom de domaine et un reverse proxy pour HTTPS
- Sauvegardes régulières du fichier SQLite

## Installation

```powershell
$python = "$env:LOCALAPPDATA\Programs\Python\Python312\python.exe"
& $python -m pip install -e ".[api,export]"

$nodeDir = "$env:LOCALAPPDATA\Programs\nodejs"
$env:PATH = "$nodeDir;$env:PATH"
Push-Location web
npm install --no-audit --no-fund
npm run build
Pop-Location
```

`scripts\build-web.cmd` encapsule la partie frontend. Les dépendances `dev`
(`pytest`, `ruff`, `mypy`) ne sont pas nécessaires en production.

## Configuration

Copier `.env.example` vers `.env` (jamais versionné) et renseigner au minimum :

```dotenv
CALC_DB_PATH=storage/calculatrice.sqlite3
CALC_WEB_DIST=web/dist
CALC_ADMIN_TOKEN=<valeur aléatoire longue>
CALC_HOST=127.0.0.1
CALC_PORT=8000
```

Générer les secrets :

```powershell
$python = "$env:LOCALAPPDATA\Programs\Python\Python312\python.exe"
& $python -c "import secrets; print(secrets.token_urlsafe(48))"
```

| Variable | Défaut | Rôle |
|---|---|---|
| `CALC_RULES_PATH` | `rules/zucchelli-1983.yaml` | Profil de normes versionné |
| `CALC_DB_PATH` | `storage/calculatrice.sqlite3` | Base SQLite (comptes, sessions, scénarios, partages) |
| `CALC_WEB_DIST` | `web/dist` | Build frontend servi par FastAPI |
| `CALC_ADMIN_TOKEN` | vide | Jeton d'administration (plans, paiements, liens) ; vide = routes `/api/admin/*` désactivées |
| `CALC_HOST` | `127.0.0.1` | Écoute de `scripts\run-prod.cmd` |
| `CALC_PORT` | `8000` | Port de `scripts\run-prod.cmd` |
| `CALC_AUTH_LOGIN_MAX` | `10` | Échecs de connexion autorisés par fenêtre et par IP |
| `CALC_AUTH_LOGIN_WINDOW_S` | `300` | Durée de la fenêtre de connexion (s) |
| `CALC_AUTH_REGISTER_MAX` | `20` | Inscriptions autorisées par fenêtre et par IP |
| `CALC_AUTH_REGISTER_WINDOW_S` | `3600` | Durée de la fenêtre d'inscription (s) |
| `CALC_AUTH_RESET_MAX` | `5` | Demandes de réinitialisation par fenêtre et par IP |
| `CALC_AUTH_RESET_WINDOW_S` | `900` | Durée de la fenêtre de réinitialisation (s) |
| `CALC_SMTP_HOST` / `CALC_SMTP_FROM` | vide | SMTP optionnel ; vide = e-mails désactivés, liens générés par l'admin |
| `CALC_SMTP_PORT` | `587` | Port SMTP |
| `CALC_SMTP_USER` / `CALC_SMTP_PASSWORD` | vide | Identifiants SMTP |
| `CALC_SMTP_STARTTLS` | `true` | STARTTLS sur la connexion SMTP |
| `CALC_APP_BASE_URL` | `http://127.0.0.1:8000` | URL publique utilisée dans les liens e-mail |
| `CALC_AI_PROVIDER` | vide | `gemini`, `groq`, `openrouter`, `ollama`, `custom` ; vide = repli déterministe |

Les variables déjà définies dans l'environnement du service priment sur `.env`.
Le fichier `.env` doit rester lisible uniquement par le compte de service.

## Lancement

### Windows

```powershell
.\scripts\build-web.cmd
.\scripts\run-prod.cmd
```

`run-prod.cmd` démarre uvicorn sans rechargement, avec un worker et
`--proxy-headers` (adapté à un proxy local). Pour un test direct sur le réseau,
mettre `CALC_HOST=0.0.0.0` — mais l'accès public doit passer par HTTPS.

### Linux (systemd)

```ini
[Unit]
Description=Calculatrice de l'urbaniste
After=network.target

[Service]
Type=simple
User=calculatrice
WorkingDirectory=/opt/calculatrice
EnvironmentFile=/opt/calculatrice/.env
ExecStart=/opt/calculatrice/.venv/bin/python -m uvicorn api.main:app \
  --host 127.0.0.1 --port 8000 --workers 1 --proxy-headers
Restart=on-failure
RestartSec=3

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now calculatrice
sudo journalctl -u calculatrice -f
```

### Windows (service)

Avec [NSSM](https://nssm.cc/) :

```powershell
nssm install CalculatriceUrbaniste "C:\...\python.exe" `
  "-m uvicorn api.main:app --host 127.0.0.1 --port 8000 --workers 1 --proxy-headers"
nssm set CalculatriceUrbaniste AppDirectory "C:\Users\Lenovo\Desktop\Mehdi"
nssm set CalculatriceUrbaniste Start SERVICE_AUTO_START
nssm start CalculatriceUrbaniste
```

Le compte de service doit pouvoir écrire dans `storage/` et lire `.env`.

## Docker

Le dépôt fournit une image multi-étapes (build Vite puis runtime Python) et un
`docker-compose.yml` à un seul service.

```bash
cp .env.example .env
# éditer .env : CALC_ADMIN_TOKEN, SMTP éventuel, etc.
docker compose up -d --build
docker compose logs -f app
curl http://127.0.0.1:8000/api/health
```

La base est conservée dans le volume nommé `calc-data` monté sur `/data`
(`CALC_DB_PATH=/data/calculatrice.sqlite3`). Le port n'est publié que sur
`127.0.0.1` : placer Caddy/Nginx devant, comme ci-dessous, ou modifier la
section `ports` en connaissance de cause.

Sauvegarde à chaud depuis le conteneur :

```bash
docker compose exec app python -m api.backup --out /data/backups/manuelle.sqlite3
docker compose cp app:/data/backups/manuelle.sqlite3 ./manuelle.sqlite3
```

Mise à jour :

```bash
docker compose build --pull
docker compose up -d
```

Le conteneur tourne avec l'utilisateur non privilégié `appuser` (UID 10001). Si
vous remplacez le volume par un montage de répertoire hôte, donnez-lui les droits
d'écriture sur ce répertoire.

## HTTPS et reverse proxy

### Caddy (le plus simple)

```caddyfile
calc.example.org {
    encode zstd gzip

    header {
        Strict-Transport-Security "max-age=31536000; includeSubDomains"
        -Server
    }

    reverse_proxy 127.0.0.1:8000
}
```

Caddy obtient et renouvelle le certificat automatiquement.

### Nginx

```nginx
server {
    listen 443 ssl http2;
    server_name calc.example.org;

    ssl_certificate     /etc/letsencrypt/live/calc.example.org/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/calc.example.org/privkey.pem;

    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;

    location / {
        proxy_pass http://127.0.0.1:8000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
}

server {
    listen 80;
    server_name calc.example.org;
    return 301 https://$host$request_uri;
}
```

L'application ajoute elle-même les en-têtes `X-Content-Type-Options`,
`X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`,
`Cross-Origin-Opener-Policy` et une `Content-Security-Policy` stricte
(`default-src 'self'`). Ne pas ajouter d'iframe : `frame-ancestors 'none'` la
bloque volontairement.

## Sauvegardes

La commande utilise l'API de sauvegarde SQLite : elle produit un instantané
cohérent **sans arrêter le service**.

```powershell
.\scripts\backup.cmd
# -> storage\backups\calculatrice-20261204T101500Z.sqlite3

.\scripts\backup.cmd --out D:\sauvegardes\calculatrice-2026-12-04.sqlite3
```

Planification quotidienne (Task Scheduler) :

```powershell
schtasks /Create /SC DAILY /TN "Calculatrice backup" /ST 02:00 /TR "C:\Users\Lenovo\Desktop\Mehdi\scripts\backup.cmd"
```

Rétention simple (garder les 30 derniers fichiers) :

```powershell
Get-ChildItem storage\backups -Filter *.sqlite3 |
  Sort-Object LastWriteTime -Descending |
  Select-Object -Skip 30 |
  Remove-Item
```

Copier régulièrement les archives hors de la machine (disque externe, stockage
objet). Une sauvegarde jamais restaurée n'est pas une sauvegarde : tester la
procédure ci-dessous au moins une fois.

### Restauration

1. Arrêter le service.
2. Déplacer la base courante et ses compagnons WAL :
   `calculatrice.sqlite3`, `calculatrice.sqlite3-wal`, `calculatrice.sqlite3-shm`.
3. Copier la sauvegarde choisie vers `CALC_DB_PATH`.
4. Redémarrer le service.
5. Vérifier `GET /api/health`, puis une connexion et la liste des scénarios.

## Administration des comptes

La console **Paramètres → Administration auto-hébergée** demande
`CALC_ADMIN_TOKEN` puis permet de :

- consulter les comptes, les plans effectifs et les échéances ;
- activer Pro pour 12 mois, fixer une échéance, ou repasser en Free ;
- enregistrer un paiement manuel (montant, période, moyen, référence) qui
  prolonge l'abonnement sans jamais raccourcir une échéance existante ;
- générer un lien de réinitialisation à usage unique (60 min) lorsque SMTP
  n'est pas configuré, ou pour dépanner un utilisateur ;
- supprimer un paiement saisi par erreur (le plan n'est pas recalculé).

Un plan Pro expiré est automatiquement présenté comme `free` par l'API, tout en
conservant `plan_expires_at` pour l'historique. Aucun paiement n'est prélevé
automatiquement : la facturation reste manuelle.

## Supervision

- `GET /api/health` : statut, profil de règles, version, hash SHA-256.
- Journaux : sortie standard d'uvicorn (stdout) ; avec systemd, `journalctl`.
- Surveiller l'espace disque de `storage/` (base + sauvegardes) et la taille des
  journaux du reverse proxy.
- Un `429` sur `/api/auth/login` signale une limitation de tentatives ; l'en-tête
  `Retry-After` donne le délai en secondes.

## Mise à jour

```powershell
# 1. Sauvegarde préalable
.\scripts\backup.cmd

# 2. Dépendances et frontend
$python = "$env:LOCALAPPDATA\Programs\Python\Python312\python.exe"
& $python -m pip install -e ".[api,export]"
.\scripts\build-web.cmd

# 3. Vérifications (si les dépendances dev sont installées)
.\scripts\check.cmd

# 4. Redémarrage du service
```

Les schémas SQLite sont créés avec `CREATE TABLE IF NOT EXISTS` : un démarrage sur
une base existante est sans risque. Les évolutions de schéma destructives devront
être traitées par une migration explicite.

## Sécurité — liste de contrôle

- [ ] HTTPS actif, redirection HTTP → HTTPS.
- [ ] `CALC_ADMIN_TOKEN` long, aléatoire, stocké uniquement côté serveur.
- [ ] SMTP configuré, ou procédure de lien de réinitialisation manuel documentée.
- [ ] `.env` non versionné et permissions restreintes au compte de service.
- [ ] Limites d'authentification conservées (ou ajustées, pas désactivées).
- [ ] Sauvegardes quotidiennes + copie hors site + test de restauration.
- [ ] Service lancé avec un compte non administrateur.
- [ ] Journaux et espace disque surveillés.
- [ ] Reverse proxy à jour ; pas de `/docs` exposé publiquement si non souhaité
      (le bloquer au niveau du proxy).

## Limites connues

- **Un seul nœud** : SQLite et limiteur en mémoire. La montée en charge
  multi-instances demanderait PostgreSQL et un limiteur partagé (Redis).
- Pas de facturation automatisée : les paiements sont saisis manuellement dans la
  console d'administration. Les e-mails de vérification/réinitialisation
  nécessitent un serveur SMTP ; sinon l'administrateur génère les liens.
- Le jeton de session est conservé dans `localStorage` ; la CSP stricte réduit la
  surface XSS, mais un audit dédié reste recommandé avant exposition publique.
- Les exports PDF utilisent une police système ; vérifier le rendu sur la machine
  cible après déploiement.
