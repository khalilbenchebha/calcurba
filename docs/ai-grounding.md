# Ancrage de la couche IA

La couche IA rédige une **lecture pédagogique** du résultat. Elle ne calcule pas et ne constitue jamais la source de vérité. Tous les nombres affichés proviennent du moteur déterministe.

## Principe

```text
Entrées canoniques
      │
      ▼
Moteur déterministe ──► CalculationResult (vérité unique)
      │
      ├──► Interface, exports PDF/DOCX
      │
      ▼
Contexte fermé (prompt) ──► LLM ──► JSON structuré
                                      │
                                      ▼
                        Substitution des placeholders
                                      │
                                      ▼
                        Vérificateur numérique et structurel
                           │                     │
                         valide                invalide
                           │                     │
                           ▼                     ▼
                    Commentaire « llm »     Fallback Jinja2
                       `verified: true`      `source: fallback`
```

## Contexte fermé

`ai/prompt_builder.py` construit deux messages :

- un **system prompt** qui interdit de calculer, d'inventer une norme, de citer une page non fournie et impose le schéma JSON ;
- un **user prompt** qui contient uniquement : profil et source, entrées, normes appliquées, résultats, bilan, findings et codes de findings autorisés.

Le modèle ne reçoit ni fonction de calcul, ni accès base de données, ni clé d'API côté navigateur.

## Placeholders

Le modèle ne doit pas écrire de nombres nouveaux. Il insère des placeholders :

```text
Le programme porte sur {{ dwellings_planned }} pour {{ population }}.
```

`result_substitutions()` fournit les seules substitutions autorisées : tous les résultats, les entrées, les normes, les catégories du bilan, les messages de findings, la source et le libellé du profil. Les placeholders sont remplacés **côté serveur** avant vérification.

Un placeholder inconnu ou non résolu déclenche le fallback.

## Vérificateur

`ai/verifier.py` applique les contrôles suivants sur le commentaire final :

1. **Nombres** : chaque token numérique doit correspondre à un nombre approuvé, avec une tolérance liée au nombre de décimales affichées. Les nombres approuvés comprennent les résultats, entrées, normes, bilan, valeurs des findings, paramètres de règles et l'année de la source.
2. **Placeholders** : aucun placeholder inconnu ou non résolu.
3. **Structure** : 1 à 4 sections, au plus 5 recommandations.
4. **Longueur** : limite de mots du profil (`ai.limits.max_words`).
5. **Recommandations** : chaque `finding_code` doit exister dans les findings du calcul, et le titre/texte doit être non vide.

Si un seul contrôle échoue, le service renvoie le fallback et conserve le motif dans `fallback_reason`. Il n'y a pas de « réparation » silencieuse d'un nombre inventé.

## Fallback déterministe

`ai/fallback.py` rend `ai/templates/fallback_fr.jinja2` à partir du même `CalculationResult`. Il produit toujours :

- une lecture du programme ;
- un bilan foncier ;
- les points de cohérence ;
- une section méthode et limites ;
- des recommandations pour les findings.

Le fallback est utilisé quand :

- aucun fournisseur n'est configuré (`CALC_AI_BASE_URL` vide) ;
- l'appel réseau échoue ou dépasse le délai ;
- la réponse n'est pas un JSON valide ;
- le schéma Pydantic est violé ;
- un nombre, un placeholder ou une référence de finding est invalide.

L'export PDF/DOCX génère un fallback à la volée si le scénario n'a pas encore de commentaire stocké.

## Configuration

| Variable | Effet |
|---|---|
| `CALC_AI_PROVIDER` | Preset : `gemini`, `groq`, `openrouter`, `ollama` ou `custom` ; vide = fallback |
| `CALC_AI_BASE_URL` | Endpoint OpenAI-compatible ; surcharge le preset |
| `CALC_AI_API_KEY` | En-tête `Authorization: Bearer ...` |
| `CALC_AI_MODEL` | Nom du modèle ; surcharge le preset |
| `CALC_AI_TIMEOUT_S` | Délai maximal de l'appel |

Le fichier `.env` à la racine est chargé automatiquement ; les variables du shell priment. Le client appelle `POST {base_url}/chat/completions` avec `temperature: 0.2`, `response_format: json_object` et le schéma attendu. Si le fournisseur refuse `response_format` (HTTP 400/422), un second appel est tenté sans ce paramètre. Les clés restent côté serveur.

Guide de branchement gratuit (Gemini, Groq, OpenRouter, Ollama) : [`free-llm.md`](free-llm.md).

## Garanties

- Aucun chiffre du commentaire n'est produit par le modèle : il provient d'un placeholder ou d'un token vérifié.
- Aucune norme n'est inventée : les normes viennent du profil YAML.
- Aucune page n'est citée si elle n'est pas dans la source du profil.
- Une recommandation est toujours rattachée à un finding réel du calcul.
- Le fallback est disponible hors ligne et testé.
- Le PDF indique si le commentaire est « vérifié » ou « déterministe ».

## Limites

- Le vérificateur contrôle les nombres, pas la vérité sémantique d'une phrase. Un commentaire peut rester maladroit même si tous ses nombres sont corrects.
- Les recommandations sont pédagogiques et non prescriptives.
- Le profil déclare `page_citations_verified: false` : les références de page doivent être vérifiées avant usage académique.

## Tests

`ai/tests/` couvre :

- les placeholders autorisés et les substitutions ;
- le rejet d'un nombre inventé ;
- le rejet d'un placeholder inconnu ;
- le rejet d'une recommandation sans finding ;
- le rejet d'une sortie trop longue ou mal structurée ;
- le fallback sans fournisseur ;
- le fallback sur erreur réseau ou JSON invalide ;
- la conservation d'un commentaire valide avec `verified: true`.

Lancer :

```powershell
$python = "$env:LOCALAPPDATA%\Programs\Python\Python312\python.exe"
& $python -m pytest -q ai/tests
```
