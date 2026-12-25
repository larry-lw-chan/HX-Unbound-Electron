# Notes techniques — le runtime Python embarqué

Cette note décrit la construction du backend Python de l'application Electron actuelle. Elle remplace les anciennes
notes sur les installeurs SFX/Inno et les lanceurs `start.ps1` : ces scripts n'existent plus dans le dépôt.

## Ce que contient un paquet

L'application installée contient deux parties distinctes :

- **Electron** : la fenêtre, les menus, les dialogues de fichiers et le protocole `hxapp://app/` qui sert
  `frontend/src/renderer/` ;
- **le backend Python** : les sources de `backend/src/`, les neuf fichiers convertisseurs de `backend/lib/nam/`, les
  outils HX Unbound Floor de `backend/lib/hx-unbound-floor/` (sous-module git) et, dans un paquet normal, un interpréteur
  Python autonome.

`scripts/bundle-backend.py` prépare `frontend/build/backend/` :

```text
frontend/build/backend/
  runtime/       Python 3.13.7 (python-build-standalone, installé par uv)
                msgpack, Pillow, pyusb, numpy, sounddevice, soundfile, libusb-package
  src/           les modules Python de backend/src
  lib/nam/       nam2ir.py, hx_ctl.py, hx_dfu_reboot.py, nam_lite.py, nam_pack.py,
                 sasm.py, ssim.py, recips_table.json, LICENSE
  lib/hx-unbound-floor/  le sous-module HX Unbound Floor (helix-floor, LICENSE, NOTICE)
  art/           pack d'images facultatif (--with-art)
  manifest.json
```

Le renderer n'est **pas** copié dans le paquet Python. Electron l'extrait de son `app.asar` vers
`app.asar.unpacked/src/renderer/` et transmet ce chemin au backend via `HX_EDIT_UNBOUND_RENDERER` ; Python lit les
images et métadonnées par `ui_assets.UI`.

Dans l'application installée, le backend est une ressource externe :

- macOS : `Contents/Resources/backend/` ;
- Windows : `resources\backend\`.

Le script `scripts/bundle-backend.py` gère les entrées qu'il possède (`src`, `ui`, `platform`, `lib`, `runtime`, `art`)
et commence par les supprimer. Enchaîner un build complet puis un build `--skip-runtime` **retire le runtime** du
premier : l'application devra alors trouver un Python du système ou un `.venv`.

## Pourquoi un runtime autonome, pas un `.venv` copié

Un `.venv` Windows contient des lanceurs qui lisent `pyvenv.cfg`; leur champ `home` pointe vers l'installation Python
qui a servi à créer le venv. Copier ce dossier sur une autre machine ne le rend pas autonome. Un paquet ne doit donc
jamais embarquer le `.venv` du poste de développement.

Le paquet utilise un interpréteur `python-build-standalone` placé dans `runtime/` et installe directement les paquets
dedans avec `uv pip install`. C'est ce runtime qui est préféré au démarrage. Un `--skip-runtime` produit volontairement
un paquet plus léger qui dépend d'un Python déjà présent ; ce n'est pas la configuration distribuée aux joueurs.

`numpy`, `sounddevice` et `soundfile` servent à la mesure des niveaux et à l'écoute A/B ; ils sont dans le runtime
du paquet. PyTorch, Neural Amp Modeler et les scripts helix-lt-nam ne sont **pas** dans ce runtime : l'optimisation
et les versions Light les téléchargent à la première utilisation dans `<HX Edit NAM>/train-venv` (environ 1,4 Go).
`HX_EDIT_NAM_TRAIN_PYTHON` peut pointer vers un Python d'entraînement déjà installé.

## Ordre de recherche du Python (développement)

`frontend/src/main/services/paths.js` essaie, dans cet ordre :

1. `HX_EDIT_UNBOUND_PYTHON` ;
2. le runtime du paquet installé (ou `frontend/build/backend/runtime` dans une copie de travail) ;
3. un `.venv` du dépôt, du dossier `backend`, ou d'une installation existante ;
4. `python3`/`python` du `PATH` (ou `py`/`python` sous Windows).

Chaque candidat doit pouvoir exécuter `import msgpack, PIL`. Sans cela l'application s'arrête avec la liste des
chemins essayés. `pyusb` est en plus nécessaire au Workbench USB en direct ; sous Windows, le DLL `libusb-package`
doit être présent.

## Variables utiles

| Variable | Effet |
|---|---|
| `HX_EDIT_UNBOUND_PYTHON` | Interpréteur à essayer en premier |
| `HX_EDIT_UNBOUND_RESOURCES` | Dossier `res` de HX Edit 3.82 ; prioritaire sur le choix mémorisé |
| `HX_EDIT_UNBOUND_BACKEND` | Dossier du backend à utiliser à la place de ceux prévus |
| `HX_EDIT_UNBOUND_DEVTOOLS=1` | Outils de développement et Recharger dans un build empaqueté |
| `HX_EDIT_UNBOUND_RENDERER` | Chemin réel du renderer, posé par le processus principal Electron |

## Reconstruire et vérifier

```bash
# dépendances et environnement de développement
npm install

# les deux suites
.venv/bin/python -m pytest -q --tb=no
npm test

# paquets (sur la machine cible)
bash scripts/build-macos.sh
python scripts/build-windows.py
```

Un build sans runtime, utile pour un poste de développement sans `uv` ou sans réseau :

```bash
python3 scripts/bundle-backend.py --skip-runtime
```

Ne commitez jamais `frontend/build/backend/`, `node_modules`, un instalteur, un firmware ou une clé personnelle.
Les gros instalteurs sont publiés dans les GitHub Releases ; le dépôt ne contient que le code et les ressources de
l'application.
