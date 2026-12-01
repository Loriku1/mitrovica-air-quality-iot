#!/usr/bin/env bash
set -Eeuo pipefail

. "$(dirname "$0")/_lib.sh"

echo "${C_B}F3 - Containers and Kubernetes${C_Z}"

hdr "F3 - Dockerfiles"

for svc in ingestion-service storage-service alert-service; do
  D=$(dockerfile_of "$svc")

  if [ -n "$D" ]; then
    ok "$svc: Dockerfile ekziston"

    USER_NAME=$(dockerfile_user "$D")
    [ "$USER_NAME" = "node" ] && ok "$svc: USER node" || bad "$svc: USER node" "shtoni USER node në Dockerfile"

    if [ -z "$(dockerfile_latest "$D")" ]; then
      ok "$svc: imazhet bazë kanë versione fikse"
    else
      bad "$svc: imazhet bazë kanë versione fikse" "mos përdorni latest ose imazhe pa tag"
    fi
  else
    bad "$svc: Dockerfile ekziston" "krijoni services/$svc/Dockerfile"
  fi
done

ck ".dockerignore ekziston" "krijoni .dockerignore" nonempty .dockerignore

hdr "F3 - Docker Compose"

C=$(compose_file)

if [ -n "$C" ]; then
  ok "Compose file ekziston"

  for svc in ingestion-service storage-service alert-service database rabbitmq; do
    cks "$svc: healthcheck në Compose" "shtoni healthcheck në compose.yaml" service_healthcheck "$svc"
  done
else
  bad "compose.yaml ekziston" "krijoni compose.yaml"
fi

hdr "F3 - Kubernetes manifests"

ck "k8s/infrastructure.yaml ekziston" "krijoni manifestet e PostgreSQL dhe RabbitMQ" nonempty k8s/infrastructure.yaml
ck "k8s/services.yaml ekziston" "krijoni manifestet e mikroshërbimeve" nonempty k8s/services.yaml

for svc in ingestion-service storage-service alert-service; do
  DOC=$(k8s_find Deployment "$svc")

  if [ -n "$DOC" ]; then
    ok "$svc: Kubernetes Deployment ekziston"

    FLAGS=$(k8s_flag "$DOC" 1)
    [ "$FLAGS" = "1" ] && ok "$svc: readinessProbe" || bad "$svc: readinessProbe" "shtoni readinessProbe"

    FLAGS=$(k8s_flag "$DOC" 2)
    [ "$FLAGS" = "1" ] && ok "$svc: livenessProbe" || bad "$svc: livenessProbe" "shtoni livenessProbe"

    FLAGS=$(k8s_flag "$DOC" 3)
    [ "$FLAGS" = "1" ] && ok "$svc: resources requests" || bad "$svc: resources requests" "shtoni CPU dhe memory requests"

    FLAGS=$(k8s_flag "$DOC" 4)
    [ "$FLAGS" = "1" ] && ok "$svc: resources limits" || bad "$svc: resources limits" "shtoni CPU dhe memory limits"

    FLAGS=$(k8s_flag "$DOC" 5)
    [ "$FLAGS" = "1" ] && ok "$svc: runAsNonRoot" || warn "$svc: runAsNonRoot nuk u identifikua në manifest"
  else
    bad "$svc: Kubernetes Deployment" "shtoni Deployment për $svc në k8s/"
  fi

  ck "$svc: Kubernetes Service" "shtoni Service për $svc" k8s_find Service "$svc"
done

hdr "F3 - Deployment automation"

ck "scripts/deploy-kind.sh ekziston" "krijoni scripts/deploy-kind.sh" nonempty scripts/deploy-kind.sh

if [ -s scripts/deploy-kind.sh ]; then
  ck "deploy-kind.sh përdor KIND" "shtoni komandat kind" grep -q "kind" scripts/deploy-kind.sh
  ck "deploy-kind.sh aplikon manifestet" "shtoni kubectl apply" grep -q "kubectl apply" scripts/deploy-kind.sh
fi

hdr "F3 - Dokumentacioni"

ck "docs/rolling-update.md ekziston" "dokumentoni testin rolling update" nonempty docs/rolling-update.md
chk_journal f3

hdr "F3 - Dorëzimi"

tag_check f3

if [ -s docs/journal/f3-engineering-journal.pdf ]; then
  ok "PDF i engineering journal ekziston"
else
  bad "PDF i engineering journal ekziston" "krijoni docs/journal/f3-engineering-journal.pdf"
fi

hdr "F3 - Opsionet"

if [ "$BUILD" = 1 ]; then
  hdr "Docker build (--build)"

  if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
    if docker compose build; then
      ok "docker compose build përfundoi me sukses"
    else
      bad "docker compose build" "kontrolloni Dockerfile dhe log-et e build"
    fi
  else
    warn "Docker nuk është i disponueshëm"
  fi
fi

if [ "$CLUSTER" = 1 ]; then
  hdr "Kubernetes deployment (--cluster)"

  CTX=$(kubectl config current-context 2>/dev/null || true)

  if [ "$CTX" != "kind-mitrovica-iot" ]; then
    bad "Konteksti kind-mitrovica-iot është aktiv" "aktivizoni cluster-in e projektit"
  elif ! kubectl get namespace airquality >/dev/null 2>&1; then
    bad "Namespace airquality ekziston" "kontrolloni cluster-in KIND"
  else
    if kubectl apply -f k8s/infrastructure.yaml &&
       kubectl apply -f k8s/services.yaml; then
      ok "Manifestet Kubernetes u aplikuan"

      for deployment in postgres rabbitmq ingestion-service storage-service alert-service; do
        if kubectl rollout status "deployment/$deployment" -n airquality --timeout=180s; then
          ok "$deployment: rollout successful"
        else
          bad "$deployment: rollout failed" "kontrolloni kubectl get pods -n airquality"
        fi
      done
    else
      bad "Aplikimi i manifesteve Kubernetes" "kontrolloni YAML dhe kubectl"
    fi
  fi
fi

summary F3
