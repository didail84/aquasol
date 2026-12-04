# AquaSol — installation sur Windows (sans droits administrateur)
$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ProgressPreference = "SilentlyContinue"
$racine = Split-Path -Parent $PSScriptRoot
Set-Location $racine

Write-Host "=============================================="
Write-Host "          Installation d'AquaSol"
Write-Host "   Analyses d'eau et de sol par chantier"
Write-Host "=============================================="
Write-Host ""

function Fin($code) { Write-Host ""; Read-Host "Appuie sur Entrée pour fermer cette fenêtre"; exit $code }

$base = Join-Path $env:LOCALAPPDATA "AquaSol"
$nodeDir = Join-Path $base "node"
New-Item -ItemType Directory -Force -Path $base | Out-Null

# 1. Node.js : celui de l'ordinateur s'il existe, sinon une copie portable (aucun droit admin nécessaire)
$node = Get-Command node -ErrorAction SilentlyContinue
if ($node) {
  Write-Host "1/4  Node.js déjà présent ($(node -v))"
} elseif (Test-Path (Join-Path $nodeDir "node.exe")) {
  Write-Host "1/4  Node.js portable déjà présent"
  $env:Path = "$nodeDir;$env:Path"
} else {
  Write-Host "1/4  Téléchargement de Node.js portable…"
  try {
    $liste = (Invoke-WebRequest -UseBasicParsing "https://nodejs.org/dist/latest-v22.x/").Content
    $zip = [regex]::Match($liste, 'node-v22\.\d+\.\d+-win-x64\.zip').Value
    $tmp = Join-Path $env:TEMP "node-aquasol.zip"
    Invoke-WebRequest -UseBasicParsing "https://nodejs.org/dist/latest-v22.x/$zip" -OutFile $tmp
    Expand-Archive -Path $tmp -DestinationPath $base -Force
    Remove-Item $tmp
    if (Test-Path $nodeDir) { Remove-Item $nodeDir -Recurse -Force }
    Rename-Item (Join-Path $base ($zip -replace '\.zip$','')) "node"
  } catch {
    Write-Host "Téléchargement impossible : $($_.Exception.Message)"
    Write-Host "Vérifie la connexion internet (ou le proxy de l'entreprise) puis relance."
    Fin 1
  }
  $env:Path = "$nodeDir;$env:Path"
}

# 2. Composants
Write-Host "2/4  Téléchargement des composants (quelques minutes la première fois)…"
& npm.cmd install --no-audit --no-fund --loglevel=error
if ($LASTEXITCODE -ne 0) { Write-Host "Échec du téléchargement des composants."; Fin 1 }

# 3. Construction
Write-Host "3/4  Construction de l'application AquaSol…"
& npx.cmd --no-install electron-packager . AquaSol --overwrite --platform=win32 --arch=x64 --icon=build/icon.ico --out=dist `
  "--ignore=^/dist" "--ignore=^/Installer" "--ignore=^/LISEZMOI" "--ignore=^/outils" | Out-Null
if ($LASTEXITCODE -ne 0) { Write-Host "La construction a échoué."; Fin 1 }

# 4. Installation dans le profil utilisateur + raccourcis
Write-Host "4/4  Installation et création des raccourcis…"
Get-Process AquaSol -ErrorAction SilentlyContinue | Stop-Process -Force
$dest = Join-Path $env:LOCALAPPDATA "Programs\AquaSol"
if (Test-Path $dest) { Remove-Item $dest -Recurse -Force }
New-Item -ItemType Directory -Force -Path (Split-Path $dest) | Out-Null
Copy-Item "dist\AquaSol-win32-x64" $dest -Recurse

$exe = Join-Path $dest "AquaSol.exe"
$shell = New-Object -ComObject WScript.Shell
foreach ($dossier in @([Environment]::GetFolderPath("Desktop"), (Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs"))) {
  $lnk = $shell.CreateShortcut((Join-Path $dossier "AquaSol.lnk"))
  $lnk.TargetPath = $exe; $lnk.WorkingDirectory = $dest; $lnk.IconLocation = "$exe,0"
  $lnk.Description = "AquaSol — analyses d'eau et de sol"
  $lnk.Save()
}

Write-Host ""
Write-Host "✅ AquaSol est installé (raccourci sur le Bureau et dans le menu Démarrer)."
Write-Host "   Tes données sont conservées lors des mises à jour."
Start-Process $exe
Fin 0
