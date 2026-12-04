#!/bin/bash
# AquaSol — installation sur Mac
# Double-clique ce fichier (ou, dans le Terminal : bash Installer_Mac.command)
cd "$(dirname "$0")" || exit 1
clear
echo "=============================================="
echo "          Installation d'AquaSol"
echo "   Analyses d'eau et de sol par chantier"
echo "=============================================="
echo
fin() { echo; read -r -p "Appuie sur Entrée pour fermer cette fenêtre." _; exit "$1"; }

export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"

# 1. Node.js (outil qui construit l'application), installé une seule fois
if ! command -v node >/dev/null 2>&1; then
  echo "1/4  Node.js n'est pas installé : téléchargement…"
  PKG=$(curl -fsSL https://nodejs.org/dist/latest-v22.x/ | grep -oE 'node-v22\.[0-9]+\.[0-9]+\.pkg' | head -1)
  if [ -z "$PKG" ] || ! curl -fL --progress-bar "https://nodejs.org/dist/latest-v22.x/$PKG" -o /tmp/node-aquasol.pkg; then
    echo "Téléchargement impossible. Vérifie la connexion internet, ou installe Node.js depuis https://nodejs.org puis relance ce fichier."
    fin 1
  fi
  echo "     Le Mac va demander ton mot de passe (il ne s'affiche pas quand tu le tapes) :"
  sudo installer -pkg /tmp/node-aquasol.pkg -target / || { echo "Installation de Node.js annulée."; fin 1; }
  rm -f /tmp/node-aquasol.pkg
  export PATH="/usr/local/bin:$PATH"
else
  echo "1/4  Node.js déjà présent ($(node -v))"
fi

# 2. Composants (Electron 43, compatible macOS 12 Monterey)
echo "2/4  Téléchargement des composants (quelques minutes la première fois)…"
npm install --no-audit --no-fund --loglevel=error || { echo "Échec du téléchargement des composants. Vérifie la connexion internet et relance."; fin 1; }

# 3. Construction de l'application
echo "3/4  Construction de l'application AquaSol…"
ARCH=$(uname -m); [ "$ARCH" = "arm64" ] || ARCH="x64"
npx --no-install electron-packager . AquaSol --overwrite --platform=darwin --arch="$ARCH" \
  --icon=build/icon.icns --out=dist --app-bundle-id=fr.compagniedesforestiers.aquasol \
  --ignore='^/dist' --ignore='^/Installer' --ignore='^/LISEZMOI' --ignore='^/outils' >/dev/null \
  || { echo "La construction a échoué."; fin 1; }

# 4. Copie dans Applications
echo "4/4  Installation dans le dossier Applications…"
APP="dist/AquaSol-darwin-$ARCH/AquaSol.app"
if [ -d "/Applications/AquaSol.app" ]; then
  osascript -e 'tell application "AquaSol" to quit' >/dev/null 2>&1
  rm -rf "/Applications/AquaSol.app" 2>/dev/null || sudo rm -rf "/Applications/AquaSol.app"
fi
cp -R "$APP" /Applications/ 2>/dev/null || sudo cp -R "$APP" /Applications/
xattr -dr com.apple.quarantine "/Applications/AquaSol.app" 2>/dev/null

echo
echo "✅ AquaSol est installé dans Applications."
echo "   Tes données sont conservées lors des mises à jour."
open "/Applications/AquaSol.app"
fin 0
