# QualitAce — Application de bureau (Electron)

Ce dossier contient une vraie application de bureau autour de l'outil QualitAce :
une fenêtre dédiée (sans barre d'adresse de navigateur), une icône, un raccourci
bureau, et surtout — un stockage sur de **vrais fichiers du disque** au lieu du
stockage limité du navigateur. Plus de limite de 5-10 Mo pour l'historique, le
dépôt ou le répertoire : la seule limite est l'espace disque disponible.

Je ne peux pas compiler l'exécutable moi-même depuis cette conversation (il faut
un outil de compilation qui tourne sur un vrai ordinateur), mais tout est prêt :
il ne reste que quelques commandes à lancer.

## Ce qu'il te faut avant de commencer

- **Node.js** installé sur l'ordinateur qui va compiler (téléchargeable sur
  https://nodejs.org — prends la version « LTS »). Ça installe aussi `npm`,
  l'outil qui va lire ce projet.
- Environ 5 minutes et une connexion internet (pour télécharger Electron la
  première fois).

Tu n'as besoin de faire ça qu'**une seule fois**, sur un seul ordinateur — même
si c'est pour ACE-TRANS et pas pour ton PC personnel. Une fois l'exécutable
généré, tu peux le copier et le donner à n'importe qui, sans que la personne
qui le reçoit n'ait besoin d'installer quoi que ce soit.

## Étapes

1. Dézippe ce dossier `QualitAce-Desktop` quelque part sur ton PC (n'importe où).
2. Ouvre une invite de commande (PowerPoint... pardon, PowerShell ou l'Invite
   de commandes Windows) dans ce dossier :
   - Ouvre le dossier dans l'explorateur Windows
   - Clique dans la barre d'adresse en haut, tape `cmd`, appuie sur Entrée
3. Installe les dépendances (une seule fois) :
   ```
   npm install
   ```
   Ça télécharge Electron et l'outil de compilation — ça peut prendre 2-3
   minutes selon la connexion.
4. Compile l'application :
   ```
   npm run build
   ```
5. Résultat dans le dossier `dist/` qui vient d'apparaître :
   - `QualitAce Setup 1.0.0.exe` — un installeur classique (avec raccourci
     bureau et menu Démarrer), c'est celui à donner aux collègues qui doivent
     "installer" l'appli normalement.
   - Un dossier `win-unpacked/` contenant `QualitAce.exe` — la version
     "portable", à copier-coller où tu veux (clé USB, réseau...) et à lancer
     directement sans installation.

## Tester avant de compiler (optionnel)

Pour juste vérifier que ça marche sans encore générer l'exécutable final :
```
npm start
```
Ça ouvre directement la fenêtre de l'application.

## Où sont stockées les données

Une fois installée, l'application stocke l'historique, le dépôt et le
répertoire dans :
```
C:\Users\<ton nom d'utilisateur>\AppData\Roaming\QualitAce\qualitace-data
```
Un fichier `.json` par catégorie (historique fournisseur, dépôt client, etc.).
Tu peux sauvegarder ce dossier (copier-coller) pour garder une copie de
sécurité, ou le supprimer pour repartir de zéro.

## Mettre à jour l'application plus tard

Si je te redonne une nouvelle version de l'outil (`index.html`), il suffit de
remplacer le fichier `app/index.html` de ce dossier par le nouveau, puis de
relancer `npm run build`. Les données déjà enregistrées ne sont pas touchées
(elles vivent dans le dossier `AppData`, pas dans le projet).

## Changer l'icône

Un logo simple par défaut est déjà en place (`build/icon.png`). Pour mettre le
vrai logo QualitAce, remplace ce fichier par une image carrée d'au moins
256×256 pixels (PNG), puis recompile.
