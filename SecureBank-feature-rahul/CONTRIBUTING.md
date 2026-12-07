# Contributing to SecureBank

SecureBank is a secure, scalable and resilient cloud-native digital banking platform
built with a microservices architecture and DevSecOps practices.

## Project structure

```
SecureBank/
├── frontend/               # Web banking interface
├── backend/                # Microservices
│   ├── auth-service/
│   ├── account-service/
│   ├── transaction-service/
│   ├── payment-service/
│   ├── fraud-detection-service/
│   ├── notification-service/
│   └── admin-service/
├── api-gateway/            # API gateway / ingress routing
├── database/               # Migrations and schemas
├── tests/                  # Unit, integration, API, E2E, performance
├── docker/                 # Dockerfiles per service
├── jenkins/                # Jenkinsfile and CI config
├── terraform/              # AWS infrastructure as code
├── kubernetes/             # K8s manifests
├── helm/                   # Helm charts
├── argocd/                 # GitOps configuration
├── monitoring/             # Prometheus, Grafana, Alertmanager
├── logging/                # Loki, Fluent Bit config
├── security/               # Security policies and scans
├── scripts/                # Helper and setup scripts
├── docs/                   # Additional documentation
└── README.md
```

## Technology stack

- Version control: Git, GitHub
- Containerization: Docker
- Orchestration: Kubernetes, Helm
- CI/CD: Jenkins, Argo CD
- Cloud: AWS (EKS, RDS, ECR)
- IaC: Terraform
- Security: Gitleaks, SonarQube, Trivy, OWASP Dependency-Check
- Testing: Postman, Newman, Selenium, Playwright, k6
- Monitoring: Prometheus, Grafana, Alertmanager, OpenTelemetry
- Logging: Loki, Fluent Bit

## Getting started

1. Fork the repository and clone your fork.
2. Create a feature branch from `main`: `git checkout -b feature/your-feature`.
3. Make your changes within the appropriate service or platform folder.
4. Commit with a clear message and push to your branch.
5. Open a pull request against `main`.

## Security

Never commit secrets, passwords, JWT signing keys, or payment credentials to the
repository. Use environment variables and a secrets manager. Report security issues
privately to the project maintainers.

## License

This project is maintained for educational and demonstration purposes.