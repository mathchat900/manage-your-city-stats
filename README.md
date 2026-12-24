# Statistiques de Manage Your City

Panel : https://mathchat900.github.io/manage-your-city-stats/

Chaque heure, GitHub relève les chiffres du jeu Roblox, de YouTube et de TikTok. Ils sont chiffrés avec ton mot de passe avant d'être enregistrés ici : sans lui, personne ne peut les lire.

## Les secrets

À créer dans **Settings > Secrets and variables > Actions**. Ne les écris jamais dans un fichier du dépôt.

| Nom | À quoi il sert | Obligatoire |
|---|---|---|
| `PANEL_PASSWORD` | Mot de passe du panel, 12 caractères au moins | Oui |
| `ROBLOX_API_KEY` | Statistiques détaillées : droit `universe.analytics:read`, sur ce jeu seulement | Non |
| `YOUTUBE_API_KEY` | Clé YouTube Data API v3 (et le lien de la chaîne dans `config.json`) | Non |
| `TIKTOK_CLIENT_SECRET` | Relevé TikTok automatique (et `tiktokClientKey` dans `config.json`) | Non |

## Saisir les chiffres TikTok

**Actions > Statistiques > Run workflow** : remplis les cases TikTok, puis valide.

## Changer de mot de passe

Les anciens chiffres restent dans l'historique, protégés par l'ancien mot de passe. Pour le changer, remplace `PANEL_PASSWORD` et supprime `data/donnees.json` : l'historique repart de zéro.
