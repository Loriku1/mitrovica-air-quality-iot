# Kubernetes Rollback Strategy

## 1. Purpose

This document describes the rollback strategy for the Mitrovica Air Quality IoT platform.

The purpose is to restore the last known working application version when a new deployment fails.

## 2. Deployment Strategy

The application services use Kubernetes Deployments with the RollingUpdate strategy.

Configuration:
- maxSurge: 1
- maxUnavailable: 0
- Readiness probes
- Liveness probes

This configuration helps maintain application availability during updates.

## 3. Automated Rollback Verification

The GitHub Actions CI/CD pipeline includes an automated rollback test in a dedicated KIND cluster.

The test follows these steps:

1. Save the currently deployed ingestion image.
2. Deploy an intentionally invalid image.
3. Verify that Kubernetes detects the failed rollout.
4. Execute kubectl rollout undo.
5. Wait for the previous revision to become available.
6. Verify that the restored image matches the original image.
7. Run the end-to-end smoke test after rollback.

The test script is scripts/test-rollback.sh.

## 4. Manual Rollback

An operator can restore the previous Deployment revision using:

- kubectl rollout undo deployment/ingestion-service -n airquality
- kubectl rollout undo deployment/storage-service -n airquality
- kubectl rollout undo deployment/alert-service -n airquality

Check deployment status using kubectl rollout status.

Inspect rollout history using kubectl rollout history deployment/ingestion-service -n airquality.

## 5. Verification

A rollback is considered successful when:

- Kubernetes completes the previous Deployment revision.
- The restored image matches the previously deployed image.
- Application pods become Ready.
- The end-to-end smoke test passes.

The CI/CD pipeline reports failure if rollback verification or the final smoke test fails.

## 6. Scope and Limitations

The automated test verifies application Deployment rollback in an isolated KIND cluster.

It does not roll back PostgreSQL data, database schema migrations, or persistent volumes.

Database changes require a separate backup and migration strategy.