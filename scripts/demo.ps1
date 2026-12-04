# Démo Kubernetes de TaskFlow pour Windows / PowerShell (Kubernetes de Docker Desktop)
# Utilisation : .\scripts\demo.ps1     — Entrée entre chaque étape
Set-Location (Join-Path $PSScriptRoot "..")
$URL = "http://localhost:30080"

function Step($title, $text) {
  Write-Host ""; Write-Host "━━━ $title ━━━" -ForegroundColor Cyan; Write-Host $text
  Read-Host "  [Entrée pour continuer]" | Out-Null
}
function Run($cmd) { Write-Host "> $cmd" -ForegroundColor Yellow; Invoke-Expression $cmd }

Step "1. Le cluster" "Les nœuds qui font tourner l'application."
Run "kubectl get nodes -o wide"

Step "2. Déploiement" "Toute l'application avec une seule commande."
Run "kubectl apply -f k8s/"
Run "kubectl -n taskflow rollout status deploy/postgres --timeout=180s"
Run "kubectl -n taskflow rollout status deploy/backend --timeout=180s"
Run "kubectl -n taskflow rollout status deploy/frontend --timeout=180s"

Step "3. Ce qui a été créé" "Deployments, ReplicaSets, Pods, Services, PVC, ConfigMap, Secret, HPA."
Run "kubectl -n taskflow get deploy,rs,pods -o wide"
Run "kubectl -n taskflow get svc,pvc,configmap,secret,hpa"

Step "4. L'application" "Ouvre $URL dans le navigateur et fais le CRUD (créer, modifier, supprimer)."
Start-Process $URL

Step "5. Répartition de charge" "10 requêtes : plusieurs Pods différents répondent."
1..10 | ForEach-Object { (Invoke-RestMethod "$URL/api/info").hostname }

Step "6. Scaling" "Backend de 3 à 5 Pods."
Run "kubectl -n taskflow scale deploy/backend --replicas=5"
Run "kubectl -n taskflow rollout status deploy/backend"
Run "kubectl -n taskflow get pods -l app=backend -o wide"

Step "7. Auto-réparation" "On supprime un Pod, Kubernetes en recrée un."
$pod = kubectl -n taskflow get pods -l app=backend -o jsonpath='{.items[0].metadata.name}'
Run "kubectl -n taskflow delete pod $pod --wait=false"
Start-Sleep 3
Run "kubectl -n taskflow get pods -l app=backend"

Step "8. Persistance" "On supprime le Pod PostgreSQL : les données restent grâce au PVC."
Invoke-RestMethod "$URL/api/tasks/stats"
Run "kubectl -n taskflow delete pod -l app=postgres"
Run "kubectl -n taskflow rollout status deploy/postgres --timeout=180s"
Start-Sleep 5
Invoke-RestMethod "$URL/api/tasks/stats"

Step "9. Rolling update v1 -> v2" "Mise à jour sans coupure (l'image v2 doit être sur Docker Hub)."
Run "kubectl -n taskflow set image deploy/backend backend=medmohamed/taskflow-backend:v2"
Run "kubectl -n taskflow rollout status deploy/backend --timeout=180s"
Invoke-RestMethod "$URL/api/info"
Run "kubectl -n taskflow rollout history deploy/backend"

Step "10. Rollback" "Retour à la version précédente."
Run "kubectl -n taskflow rollout undo deploy/backend"
Run "kubectl -n taskflow rollout status deploy/backend --timeout=180s"
Invoke-RestMethod "$URL/api/info"

Step "11. Config et logs" "ConfigMap + logs d'un Pod."
Run "kubectl -n taskflow describe configmap taskflow-config"
Run "kubectl -n taskflow logs deploy/backend --tail=10"

Write-Host "`nFin de la démo. Pour tout supprimer : kubectl delete -f k8s/" -ForegroundColor Green
