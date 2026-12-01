# Kubernetes Rolling Update Test

## Objective

The purpose of this test was to verify that the ingestion-service Kubernetes Deployment can perform a rolling update while HTTP health-check requests are being sent to the service.

## Environment

- Kubernetes: v1.32.2
- Cluster: KIND (`mitrovica-iot`)
- Namespace: `airquality`
- Deployment: `ingestion-service`
- Replicas: 1
- Update strategy: RollingUpdate
- `maxSurge`: 1
- `maxUnavailable`: 0
- Endpoint: `GET /health`

## Test procedure

1. Deploy the application to the KIND cluster.
2. Verify that the ingestion-service pod is Ready.
3. Start an HTTP test from a temporary Kubernetes pod.
4. Send 300 sequential GET requests to the ingestion-service health endpoint, with a 100 ms delay between requests.
5. Trigger a Deployment update while the test is running.
6. Collect the HTTP response and connection-error counters.
7. Verify that the Deployment becomes available after the update.

## Results

| Metric | Result |
|---|---:|
| Total HTTP requests | 300 |
| Successful requests | 300 |
| HTTP 5xx errors | 0 |
| Connection errors | 0 |
| Other errors | 0 |
| Successful request ratio | 100% |

The test completed with 300 successful responses and no observed HTTP 5xx or connection errors.

## Readiness probe verification

A separate readiness-probe test was performed by temporarily changing the ingestion-service readiness path to `/ready-demo-f3`, which does not exist.

The new pod remained Running but was not Ready (`0/1`), while the previous pod remained Ready (`1/1`). The Kubernetes Service continued routing traffic to the previous Ready pod.

After restoring the readiness path to `/health`, the rollout completed successfully.

## Limitations

This was a small functional availability test, not a production-scale performance benchmark. It used one application replica and measured the health endpoint rather than sustained measurement ingestion throughput.

The result does not establish a production zero-downtime guarantee under every workload. A larger test with concurrent clients, multiple replicas, and measurement POST requests would be needed for stronger performance conclusions.