#!/usr/bin/env bash
# =====================================================================
#  Démo Kubernetes de TaskFlow, étape par étape (idéal pour la prof
#  ou pour enregistrer une vidéo). Appuie sur Entrée entre chaque étape.
#  Fonctionne sur Killercoda, Docker Desktop (Git Bash), minikube, kind…
#  Utilisation : ./scripts/demo.sh
# =====================================================================
set -uo pipefail
cd "$(dirname "$0")/.."
NS=taskflow
K="kubectl -n $NS"

bold=$(tput bold 2>/dev/null || true); cyan=$(tput setaf 6 2>/dev/null || true); reset=$(tput sgr0 2>/dev/null || true)

step() { echo; echo "${bold}${cyan}━━━ $1 ━━━${reset}"; echo "$2"; read -rp "  [Entrée pour continuer]" _; }
run()  { echo "${bold}\$ $*${reset}"; eval "$@"; }

# Adresse pour accéder à l'appli (NodePort 30080)
if kubectl config current-context 2>/dev/null | grep -qE "docker-desktop|kind|minikube|rancher"; then
  URL="http://localhost:30080"
  command -v minikube >/dev/null && kubectl config current-context | grep -q minikube && URL="http://$(minikube ip):30080"
else
  NODE_IP=$(kubectl get nodes -o jsonpath='{.items[0].status.addresses[?(@.type=="InternalIP")].address}')
  URL="http://$NODE_IP:30080"
fi

step "1. Le cluster" "Les machines (nœuds) qui vont faire tourner l'application."
run kubectl get nodes -o wide

step "2. Déploiement" "On crée TOUTE l'application avec une seule commande, à partir des fichiers YAML du dossier k8s/."
run kubectl apply -f k8s/
run $K rollout status deploy/postgres --timeout=180s
run $K rollout status deploy/backend --timeout=180s
run $K rollout status deploy/frontend --timeout=180s

step "3. Ce qui a été créé" "Deployments → ReplicaSets → Pods, plus les Services, le PVC, la ConfigMap, le Secret et le HPA."
run $K get deploy,rs,pods -o wide
run $K get svc,pvc,configmap,secret,hpa

step "4. L'application" "Le frontend est exposé par un Service NodePort sur le port 30080.
   Ouvre ${bold}$URL${reset} dans le navigateur (Killercoda : menu Traffic / Ports → 30080).
   Crée une tâche, modifie-la, supprime-la : c'est le CRUD complet."
run "curl -s $URL/api/tasks/stats; echo"

step "5. Répartition de charge" "10 requêtes : on voit plusieurs Pods backend différents répondre."
run "for i in \$(seq 1 10); do curl -s $URL/api/info; echo; done"

step "6. Scaling manuel" "On passe le backend de 3 à 5 Pods, sans reconstruire l'image."
run $K scale deploy/backend --replicas=5
run $K rollout status deploy/backend
run $K get pods -l app=backend -o wide

step "7. Auto-réparation" "On supprime un Pod : le ReplicaSet en recrée un automatiquement."
POD=$($K get pods -l app=backend -o jsonpath='{.items[0].metadata.name}')
run $K delete pod "$POD" --wait=false
sleep 3
run $K get pods -l app=backend

step "8. Persistance des données" "On supprime le Pod PostgreSQL. Grâce au PVC, les tâches sont toujours là après son redémarrage."
run "curl -s $URL/api/tasks/stats; echo"
run $K delete pod -l app=postgres
run $K rollout status deploy/postgres --timeout=180s
sleep 5
run "curl -s $URL/api/tasks/stats; echo"

step "9. Rolling update v1 → v2" "On change la version de l'image : les Pods sont remplacés un par un, sans coupure.
   (Prérequis : l'image medmohamed/taskflow-backend:v2 existe sur Docker Hub.)"
run $K set image deploy/backend backend=medmohamed/taskflow-backend:v2
run $K rollout status deploy/backend --timeout=180s
run "curl -s $URL/api/info; echo"
run $K rollout history deploy/backend

step "10. Rollback" "Un problème avec la v2 ? On revient à la version précédente en une commande."
run $K rollout undo deploy/backend
run $K rollout status deploy/backend --timeout=180s
run "curl -s $URL/api/info; echo"

step "11. Configuration et logs" "La config vient de la ConfigMap et du Secret, pas de l'image. Et les logs d'un Pod :"
run $K describe configmap taskflow-config
run $K logs deploy/backend --tail=10

step "12. Autoscaling (HPA)" "Le HPA ajoute des Pods si le CPU dépasse 50 % (il faut metrics-server)."
run $K get hpa
echo "   Pour générer de la charge (dans un 2e terminal) :"
echo "   kubectl -n $NS run charge --rm -it --image=busybox --restart=Never -- sh -c \"while true; do wget -q -O- http://backend:3000/api/tasks >/dev/null; done\""
echo "   puis : kubectl -n $NS get hpa -w"

echo; echo "${bold}Fin de la démo.${reset} Pour tout supprimer : ./scripts/cleanup.sh"
