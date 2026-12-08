[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [ValidateSet('VerifyEcr', 'InstallAndBuild', 'UnitTests', 'Integration', 'Sonar', 'Gitleaks', 'Owasp', 'BuildImages', 'Trivy', 'PushEcr', 'UpdateGitOps')]
  [string]$Action
)

$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location $projectRoot

function Invoke-Checked {
  param(
    [Parameter(Mandatory = $true)][string]$Executable,
    [Parameter(Mandatory = $true)][string[]]$Arguments
  )

  & $Executable @Arguments
  if ($LASTEXITCODE -ne 0) {
    throw "$Executable failed with exit code $LASTEXITCODE."
  }
}

function Invoke-Npm {
  param([string[]]$Arguments)
  Invoke-Checked -Executable 'npm.cmd' -Arguments $Arguments
}

function Invoke-Docker {
  param([string[]]$Arguments)
  Invoke-Checked -Executable 'docker.exe' -Arguments $Arguments
}

function Get-ImageNames {
  $services = @($env:SERVICES -split '\s+' | Where-Object { $_ })
  return @($services + 'frontend' + 'api-gateway' | ForEach-Object {
    "$($env:ECR_REGISTRY)/securebank/${_}:$($env:IMAGE_TAG)"
  })
}

function Get-DockerMountPath {
  param([string]$Path)
  return (Resolve-Path $Path).Path.Replace('\', '/')
}

switch ($Action) {
  'VerifyEcr' {
    $env:AWS_DEFAULT_REGION = $env:AWS_REGION
    $env:AWS_PAGER = ''
    $actualAccount = & aws.exe sts get-caller-identity --query Account --output text
    if ($LASTEXITCODE -ne 0) { throw 'Unable to verify the configured AWS credentials.' }
    if ($actualAccount.Trim() -ne $env:AWS_ACCOUNT_ID) {
      throw 'AWS credential account does not match configured AWS_ACCOUNT_ID. No secret values were printed.'
    }

    $missing = $false
    foreach ($repository in @('auth-service', 'account-service', 'transaction-service', 'payment-service', 'fraud-detection-service', 'notification-service', 'admin-service', 'frontend', 'api-gateway')) {
      & aws.exe ecr describe-repositories --registry-id $env:AWS_ACCOUNT_ID --repository-names "securebank/$repository" --query 'repositories[0].repositoryName' --output text *> $null
      if ($LASTEXITCODE -ne 0) {
        Write-Error "ECR repository missing or access denied: securebank/$repository" -ErrorAction Continue
        $missing = $true
      }
      else {
        Write-Output "ECR repository available: securebank/$repository"
      }
    }
    if ($missing) {
      throw 'Create the listed ECR repositories or grant ecr:DescribeRepositories, then rerun this read-only check.'
    }
    Write-Output 'Read-only AWS/ECR verification passed. No images were pushed.'
  }

  'InstallAndBuild' {
    Push-Location (Join-Path $projectRoot 'backend/shared')
    try { Invoke-Npm @('ci', '--no-audit', '--no-fund') } finally { Pop-Location }

    foreach ($service in ($env:SERVICES -split '\s+' | Where-Object { $_ })) {
      Push-Location (Join-Path $projectRoot "backend/$service")
      try { Invoke-Npm @('ci', '--no-audit', '--no-fund') } finally { Pop-Location }
    }

    Push-Location (Join-Path $projectRoot 'frontend')
    try {
      Invoke-Npm @('ci', '--no-audit', '--no-fund')
      Invoke-Npm @('run', 'build')
    }
    finally { Pop-Location }
  }

  'UnitTests' {
    foreach ($service in ($env:SERVICES -split '\s+' | Where-Object { $_ })) {
      Push-Location (Join-Path $projectRoot "backend/$service")
      try { Invoke-Npm @('test') } finally { Pop-Location }
    }
    $unitTestFiles = @(Get-ChildItem -Path (Join-Path $projectRoot 'tests/unit') -Filter '*.test.js' -File | ForEach-Object { $_.FullName })
    if ($unitTestFiles.Count -eq 0) { throw 'No root unit-test files were found.' }
    Invoke-Checked -Executable 'node.exe' -Arguments (@('--test') + $unitTestFiles)
  }

  'Integration' {
    $env:GATEWAY_PORT = '8085'
    $env:API_BASE_URL = 'http://localhost:8085'
    $startedByCi = $true
    $healthUri = 'http://localhost:8085/health'
    $composeArgs = @(
      '--project-name', 'securebank-jenkins-ci',
      '--file', 'docker-compose.yml', '--file', 'docker-compose.jenkins.yml'
    )

    try {
      Invoke-Docker (@('compose') + $composeArgs + @('--parallel', '1', 'up', '-d', '--build'))

      $servicePorts = @{
        'auth-service' = 3001
        'account-service' = 3002
        'transaction-service' = 3003
        'payment-service' = 3004
        'fraud-detection-service' = 3005
        'notification-service' = 3006
        'admin-service' = 3007
      }
      $healthy = $false
      for ($attempt = 0; $attempt -lt 60; $attempt++) {
        $allServicesReady = $true
        foreach ($service in $servicePorts.Keys) {
          $port = $servicePorts[$service]
          $readyCheck = "fetch('http://127.0.0.1:$port/ready').then(response => process.exit(response.ok ? 0 : 1)).catch(() => process.exit(1))"
          & docker.exe compose @composeArgs exec -T $service node -e $readyCheck *> $null
          if ($LASTEXITCODE -ne 0) { $allServicesReady = $false }
        }

        if ($allServicesReady) {
          try {
            $response = Invoke-WebRequest -UseBasicParsing -Uri $healthUri -TimeoutSec 5
            $healthy = $response.StatusCode -eq 200
          }
          catch {
            $healthy = $false
          }
          if ($healthy) { break }
        }
        Start-Sleep -Seconds 5
      }
      if (-not $healthy) { throw 'Application services did not become ready within five minutes.' }

      Invoke-Checked -Executable 'node.exe' -Arguments @('tests/integration/run.mjs')

      $apiMount = Get-DockerMountPath (Join-Path $projectRoot 'tests/api')
      Invoke-Docker @(
        'run', '--rm', '--network', 'securebank-jenkins-ci-net',
        '--mount', "type=bind,source=$apiMount,target=/etc/newman,readonly",
        'postman/newman:alpine', 'run',
        '/etc/newman/securebank.postman_collection.json',
        '-e', '/etc/newman/local.postman_environment.json',
        '--env-var', 'baseUrl=http://api-gateway:8080'
      )
    }
    finally {
      if ($startedByCi) {
        Invoke-Docker (@('compose') + $composeArgs + @('down', '-v', '--remove-orphans'))
      }
    }
  }

  'Sonar' {
    $projectMount = Get-DockerMountPath $projectRoot
    $sonarHost = if ($env:SONAR_HOST_URL) { $env:SONAR_HOST_URL } else { 'http://host.docker.internal:9000' }
    Invoke-Docker @(
      'run', '--rm', '--mount', "type=bind,source=$projectMount,target=/usr/src",
      '--env', "SONAR_HOST_URL=$sonarHost", '--env', "SONAR_TOKEN=$($env:SONAR_TOKEN)",
      'sonarsource/sonar-scanner-cli:latest',
      '-Dproject.settings=security/sonar-project.properties'
    )
  }

  'Gitleaks' {
    $projectMount = Get-DockerMountPath $projectRoot
    Invoke-Docker @(
      'run', '--rm', '--mount', "type=bind,source=$projectMount,target=/repo",
      'zricethezav/gitleaks:latest', 'detect',
      '--source=/repo', '--config=/repo/security/.gitleaks.toml', '--no-git', '--exit-code', '1'
    )
  }

  'Owasp' {
    if ([string]::IsNullOrWhiteSpace($env:NVD_API_KEY)) {
      throw "Configure the Jenkins secret-text credential 'nvd-api-key' before running OWASP Dependency-Check."
    }

    $projectMount = Get-DockerMountPath $projectRoot
    $reportsPath = Join-Path $projectRoot 'reports'
    New-Item -ItemType Directory -Force -Path $reportsPath | Out-Null
    $reportsMount = Get-DockerMountPath $reportsPath
    $owaspArguments = @(
      'run', '--rm', '--network', 'host',
      '--mount', "type=bind,source=$projectMount,target=/src,readonly",
      '--mount', "type=bind,source=$reportsMount,target=/report",
      '--mount', 'type=volume,source=securebank-jenkins-owasp-data,target=/usr/share/dependency-check/data',
      'owasp/dependency-check:latest',
      '--scan', '/src/backend', '--scan', '/src/frontend',
      '--exclude', '**/node_modules/**',
      '--nvdApiDelay', '1000', '--nvdApiResultsPerPage', '2000',
      '--disableRetireJs', '--nvdApiKey', $env:NVD_API_KEY,
      '--format', 'HTML', '--format', 'JSON', '--out', '/report', '--project', 'SecureBank'
    )
    Invoke-Docker $owaspArguments
  }

  'BuildImages' {
    foreach ($service in ($env:SERVICES -split '\s+' | Where-Object { $_ })) {
      $image = "$($env:ECR_REGISTRY)/securebank/${service}:$($env:IMAGE_TAG)"
      Invoke-Docker @('build', '--pull', '-f', "backend/$service/Dockerfile", '-t', $image, 'backend/')
    }
    foreach ($service in @('frontend', 'api-gateway')) {
      $image = "$($env:ECR_REGISTRY)/securebank/${service}:$($env:IMAGE_TAG)"
      Invoke-Docker @('build', '--pull', '-t', $image, "$service/")
    }
  }

  'Trivy' {
    $cacheMount = 'type=volume,source=securebank-jenkins-trivy-cache,target=/root/.cache'
    Invoke-Docker @(
      'run', '--rm', '--network', 'host', '--mount', $cacheMount,
      'aquasec/trivy:latest', 'image', '--timeout', '30m',
      '--db-repository', 'mirror.gcr.io/aquasec/trivy-db:2,ghcr.io/aquasecurity/trivy-db:2',
      '--download-db-only'
    )

    $imageTar = Join-Path $projectRoot 'trivy-image.tar'
    $tarMount = $imageTar.Replace('\', '/')
    $trivyFailures = @()
    try {
      foreach ($image in Get-ImageNames) {
        Write-Output "Checking $image with Trivy..."
        try {
          & docker.exe save --output $imageTar $image
          $saveExitCode = $LASTEXITCODE
          if ($saveExitCode -ne 0) {
            $trivyFailures += "$image (image export failed with exit code $saveExitCode)"
            continue
          }

          & docker.exe run --rm --mount $cacheMount `
            --mount "type=bind,source=$tarMount,target=/tmp/image.tar,readonly" `
            aquasec/trivy:latest image --input /tmp/image.tar --timeout 10m --scanners vuln `
            --skip-db-update --exit-code 1 --severity CRITICAL --ignore-unfixed
          $scanExitCode = $LASTEXITCODE
          if ($scanExitCode -ne 0) {
            $trivyFailures += "$image (Trivy exit code $scanExitCode)"
          }
        }
        finally {
          if (Test-Path -LiteralPath $imageTar) { Remove-Item -LiteralPath $imageTar -Force }
        }
      }
    }
    finally {
      if (Test-Path -LiteralPath $imageTar) { Remove-Item -LiteralPath $imageTar -Force }
    }
    if ($trivyFailures.Count -gt 0) {
      throw "Trivy reported findings or scan errors for: $($trivyFailures -join '; ')"
    }
  }

  'PushEcr' {
    $env:AWS_DEFAULT_REGION = $env:AWS_REGION
    $env:AWS_PAGER = ''
    $password = & aws.exe ecr get-login-password --region $env:AWS_REGION
    if ($LASTEXITCODE -ne 0) { throw 'Unable to get an ECR login token.' }
    $password | & docker.exe login --username AWS --password-stdin $env:ECR_REGISTRY
    if ($LASTEXITCODE -ne 0) { throw 'Docker login to ECR failed.' }
    foreach ($image in Get-ImageNames) {
      Invoke-Docker @('push', $image)
    }
  }

  'UpdateGitOps' {
    $manifest = Join-Path $projectRoot 'helm/securebank/values-prod.yaml'
    $content = Get-Content -LiteralPath $manifest -Raw
    $updated = [regex]::Replace($content, '(?m)^tag:.*$', "tag: `"$($env:IMAGE_TAG)`"")
    Set-Content -LiteralPath $manifest -Value $updated -NoNewline
    Invoke-Checked -Executable 'git.exe' -Arguments @('config', 'user.name', 'jenkins-ci')
    Invoke-Checked -Executable 'git.exe' -Arguments @('config', 'user.email', 'ci@securebank.local')
    Invoke-Checked -Executable 'git.exe' -Arguments @('add', 'helm/securebank/values-prod.yaml')

    & git.exe diff --cached --quiet
    if ($LASTEXITCODE -eq 1) {
      Invoke-Checked -Executable 'git.exe' -Arguments @('commit', '-m', "chore(gitops): bump SecureBank image tag to $($env:IMAGE_TAG)")
    }
    elseif ($LASTEXITCODE -ne 0) {
      throw 'Unable to inspect staged GitOps changes.'
    }

    $encodedUser = [uri]::EscapeDataString($env:GIT_USER)
    $encodedToken = [uri]::EscapeDataString($env:GIT_TOKEN)
    $remote = "https://${encodedUser}:${encodedToken}@github.com/nandanaShaji77/SecureBank.git"
    Invoke-Checked -Executable 'git.exe' -Arguments @('push', $remote, "HEAD:$($env:GITOPS_BRANCH)")
  }
}
