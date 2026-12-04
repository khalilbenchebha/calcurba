# Profils de règles

Le fichier `zucchelli-1983.yaml` est la **source de vérité versionnée** pour :

- les normes et leurs unités ;
- les paramètres de conversion ;
- les métadonnées des formules et leur référence ;
- les modes d'allocation (norme, saisie manuelle, trame) ;
- les seuils et règles de cohérence.

Le moteur Python ne lit **aucune expression exécutable arbitraire** depuis ce fichier. Il associe chaque `formula.id` et chaque `coherence.rules[].engine_key` à une fonction pure testée. Le YAML configure les paramètres, active/désactive les contrôles et fournit les textes ; il ne remplace pas le code de calcul.

## Règles d'édition

1. **Ne jamais modifier un profil publié en place.** Créer une nouvelle version (`version: "1.0.1"`, `"1.1.0"`, etc.).
2. **Toute valeur numérique doit avoir une provenance.** Utiliser `source_ref` et, si nécessaire, `source_note`. Ne pas inventer de page ni de citation.
3. **Ne pas ajouter de ventilation sectorielle par défaut** pour les équipements sans source. Le profil Zucchelli laisse `ventilation.items: []` ; les sous-catégories sont définies par l'utilisateur ou par un profil local.
4. **La voirie sur trame est une estimation de l'outil**, pas une norme. Le mode par défaut est `manual`.
5. **Les unités canoniques sont le m², l'habitant, le logement et le niveau.** Les conversions (ha → m²) se font à la frontière de l'API, jamais dans les formules.
6. **Le bilan foncier utilise l'emprise bâtie, pas la SDP.** La SDP est un indicateur de programme, pas une surface consommée au sol.

## Validation

Le chargement du profil est validé par Pydantic. La commande de vérification est disponible :

```bash
python -m engine.rules_loader rules/zucchelli-1983.yaml
```

Contrôles effectués :

- identifiants uniques pour les formules et les règles ;
- dépendances de formules connues ;
- schéma strict : toute clé inconnue est rejetée ;
- bornes de validation et types vérifiés ;
- hash sémantique stable du profil.

## Profils locaux

Créer `rules/profiles/<id>.yaml` en copiant le profil de référence, puis modifier uniquement :

- `profile.id`, `profile.version`, `profile.label`, `profile.source` ;
- les normes locales ;
- les seuils de cohérence ;
- éventuellement les parts de ventilation des équipements.

Un scénario enregistre toujours `profile_id`, `profile_version` et le hash du fichier de règles utilisés. Un scénario ne doit jamais être recalculé silencieusement avec un profil différent.
