# Brancher un LLM gratuit

La « Lecture pédagogique » peut être rédigée par un LLM, puis vérifiée nombre par nombre par le moteur. Le LLM reste **facultatif** : sans fournisseur configuré, le repli déterministe fonctionne hors ligne.

## Principe

```text
Navigateur ──► API FastAPI ──► LLM (clé côté serveur uniquement)
                   │
                   └──► moteur déterministe = seule source des chiffres
```

- La clé n'est **jamais** envoyée au navigateur.
- Le fichier `.env` est ignoré par Git.
- Les variables déjà présentes dans le shell priment sur `.env`.
- Un échec réseau, une limite de débit ou une sortie non conforme déclenche le **repli déterministe** : l'application reste utilisable.

## Démarrage rapide — Gemini (recommandé)

Gemini dispose d'un palier gratuit sans carte bancaire et d'un endpoint compatible OpenAI.

1. Créer une clé sur <https://aistudio.google.com/apikey>.
2. Copier `.env.example` vers `.env`.
3. Renseigner les trois lignes suivantes :

```dotenv
CALC_AI_PROVIDER=gemini
CALC_AI_API_KEY=AIza...
CALC_AI_MODEL=gemini-3.5-flash-lite
```

4. Redémarrer le serveur :

```powershell
.\scripts\dev.cmd
```

5. Dans l'application, cliquer sur **Générer la lecture**. Le badge doit afficher **Lecture IA vérifiée** et le nom du modèle.

> Les noms de modèles et les quotas changent. Si `gemini-3.5-flash-lite` n'est plus disponible, choisir un modèle gratuit dans AI Studio et le reporter dans `CALC_AI_MODEL`.

## Fournisseurs gratuits pris en charge

| `CALC_AI_PROVIDER` | Endpoint | Modèle par défaut | Clé | Remarques |
|---|---|---|---|---|
| `gemini` | `https://generativelanguage.googleapis.com/v1beta/openai` | `gemini-3.5-flash-lite` | <https://aistudio.google.com/apikey> | Palier gratuit, sans carte. Quotas variables selon le projet. |
| `groq` | `https://api.groq.com/openai/v1` | `llama-3.3-70b-versatile` | <https://console.groq.com/keys> | Palier gratuit, sans carte. Très rapide. |
| `openrouter` | `https://openrouter.ai/api/v1` | `openrouter/free` | <https://openrouter.ai/keys> | Routeur vers des modèles gratuits. Quota gratuit indicatif : 20 req/min et 50 req/jour. |
| `ollama` | `http://127.0.0.1:11434/v1` | `llama3.2` | aucune | 100 % local et hors ligne. |

Les valeurs ci-dessus sont des **valeurs par défaut** : `CALC_AI_BASE_URL` et `CALC_AI_MODEL` les surchargent toujours.

Exemple Groq :

```dotenv
CALC_AI_PROVIDER=groq
CALC_AI_API_KEY=gsk_...
CALC_AI_MODEL=llama-3.3-70b-versatile
```

Exemple OpenRouter :

```dotenv
CALC_AI_PROVIDER=openrouter
CALC_AI_API_KEY=sk-or-v1-...
CALC_AI_MODEL=openrouter/free
```

## Ollama — gratuit, local, sans clé

1. Installer Ollama : <https://ollama.com>.
2. Télécharger un modèle :

```powershell
ollama pull llama3.2
```

3. Configurer `.env` :

```dotenv
CALC_AI_PROVIDER=ollama
CALC_AI_MODEL=llama3.2
```

4. Laisser Ollama tourner, puis relancer `.\scripts\dev.cmd`.

Aucune donnée ne quitte la machine. C'est l'option à privilégier pour des données sensibles ou une démonstration hors ligne.

## Autre endpoint compatible OpenAI

```dotenv
CALC_AI_PROVIDER=custom
CALC_AI_BASE_URL=https://mon-fournisseur.example/v1
CALC_AI_API_KEY=...
CALC_AI_MODEL=mon-modele
```

Le client appelle `POST {CALC_AI_BASE_URL}/chat/completions`. Il envoie `response_format: {"type": "json_object"}` ; si le fournisseur le refuse (HTTP 400/422), il réessaie une fois sans ce paramètre, car le prompt impose déjà un JSON strict.

## Vérifier que le branchement fonctionne

```powershell
# Dans le navigateur ou avec curl
curl http://127.0.0.1:8000/api/rules
```

Champs utiles de la réponse :

```json
{
  "ai_configured": true,
  "ai_provider": "gemini",
  "ai_model": "gemini-3.5-flash-lite"
}
```

Puis générer une lecture. Trois cas possibles :

| Affichage | Signification |
|---|---|
| **Lecture IA vérifiée** | Le LLM a répondu, tous les nombres et références ont passé le vérificateur. |
| **Repli déterministe** avec un motif | Le fournisseur a échoué, ou sa sortie a été rejetée. Le motif est affiché. |
| Aucun fournisseur configuré | `CALC_AI_PROVIDER` est vide et aucun `CALC_AI_BASE_URL` n'est défini. |

## Dépannage

| Symptôme | Cause probable | Action |
|---|---|---|
| `ai_configured: false` | `.env` non lu, ou variable vide | Vérifier que `.env` est à la racine du projet, puis redémarrer le serveur. |
| `provider error 401` | Clé invalide ou révoquée | Régénérer la clé chez le fournisseur. |
| `provider error 404` | Modèle inexistant ou endpoint incorrect | Vérifier `CALC_AI_MODEL` et `CALC_AI_BASE_URL`. |
| `provider error 429` | Quota gratuit atteint | Attendre, changer de modèle ou passer à un autre fournisseur. |
| `Vérification échouée : nombres non approuvés` | Le modèle a écrit un chiffre au lieu d'un placeholder | Regénérer, ou choisir un modèle plus rigoureux. Le repli reste affiché. |
| `invalid JSON` | Le modèle n'a pas respecté le schéma | Regénérer ; le client réessaie déjà sans `response_format` si nécessaire. |

## Confidentialité et limites

- Les paliers gratuits peuvent utiliser les prompts pour améliorer leurs produits. Ne pas y envoyer de données confidentielles.
- Les prompts contiennent uniquement les entrées du calcul, les normes, les résultats et les alertes : aucune donnée personnelle n'est collectée par l'application.
- Un LLM ne calcule jamais : tous les chiffres affichés viennent du moteur et sont revérifiés.
- Les quotas gratuits sont indicatifs et peuvent changer sans préavis.
- Le commentaire reste **pédagogique et non prescriptif**.
