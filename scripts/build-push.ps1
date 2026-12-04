# Construire les images et les envoyer sur Docker Hub (Windows / PowerShell)
# Utilisation :  .\scripts\build-push.ps1            (version v1)
#                .\scripts\build-push.ps1 -Version v2
param(
  [string]$Version = "v1",
  [string]$User = "medmohamed"
)
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")

Write-Host "==> Connexion à Docker Hub" -ForegroundColor Cyan
docker login

Write-Host "==> Build de l'API ($Version)" -ForegroundColor Cyan
docker build --build-arg APP_VERSION=$Version -t "$User/taskflow-backend:$Version" ./backend

Write-Host "==> Build du frontend ($Version)" -ForegroundColor Cyan
docker build -t "$User/taskflow-frontend:$Version" ./frontend

Write-Host "==> Push sur Docker Hub" -ForegroundColor Cyan
docker push "$User/taskflow-backend:$Version"
docker push "$User/taskflow-frontend:$Version"

Write-Host "Terminé : https://hub.docker.com/u/$User" -ForegroundColor Green
