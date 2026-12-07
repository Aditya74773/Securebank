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
    $startedByCi = $false
    $healthUri = 'http://localhost:8085/health'

    try {
      $healthy = $false
      try {
        $response = Invoke-WebRequest -UseBasicParsing -Uri $healthUri -TimeoutSec 5
        $healthy = $response.StatusCode -eq 200
      }
      catch {
        $healthy = $false
      }

      if (-not $healthy) {
        $startedByCi = $true
        Invoke-Docker @('compose', 'up', '-d', '--build')
        for ($attempt = 0; $attempt -lt 60; $attempt++) {
          try {
            $response = Invoke-WebRequest -UseBasicParsing -Uri $healthUri -TimeoutSec 5
            if ($response.StatusCode -eq 200) {
              $healthy = $true
              break
            }
          }
          catch {
            Start-Sleep -Seconds 5
          }
        }
        if (-not $healthy) { throw "API gateway did not become healthy at $healthUri." }
      }

      Invoke-Checked -Executable 'node.exe' -Arguments @('tests/integration/run.mjs')

      $apiMount = Get-DockerMountPath (Join-Path $projectRoot 'tests/api')
      Invoke-Docker @(
        'run', '--rm', '--network', 'securebank-net',
        '--mount', "type=bind,source=$apiMount,target=/etc/newman,readonly",
        'postman/newman:alpine', 'run',
        '/etc/newman/securebank.postman_collection.json',
        '-e', '/etc/newman/local.postman_environment.json',
        '--env-var', 'baseUrl=http://api-gateway:8080'
      )
    }
    finally {
      if ($startedByCi) {
        Invoke-Docker @('compose', 'down', '--remove-orphans')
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
    $projectMount = Get-DockerMountPath $projectRoot
    $reportsPath = Join-Path $projectRoot 'reports'
    New-Item -ItemType Directory -Force -Path $reportsPath | Out-Null
    $reportsMount = Get-DockerMountPath $reportsPath
    Invoke-Docker @(
      'run', '--rm',
      '--mount', "type=bind,source=$projectMount,target=/src,readonly",
      '--mount', "type=bind,source=$reportsMount,target=/report",
      'owasp/dependency-check:latest',
      '--scan', '/src/backend', '--scan', '/src/frontend',
      '--format', 'HTML', '--format', 'JSON', '--out', '/report', '--project', 'SecureBank'
    )
  }

  'BuildImages' {
    foreach ($service in ($env:SERVICES -split '\s+' | Where-Object { $_ })) {
      $image = "$($env:ECR_REGISTRY)/securebank/${service}:$($env:IMAGE_TAG)"
      Invoke-Docker @('build', '-f', "backend/$service/Dockerfile", '-t', $image, 'backend/')
    }
    foreach ($service in @('frontend', 'api-gateway')) {
      $image = "$($env:ECR_REGISTRY)/securebank/${service}:$($env:IMAGE_TAG)"
      Invoke-Docker @('build', '-t', $image, "$service/")
    }
  }

  'Trivy' {
    $cachePath = Join-Path $projectRoot '.trivy-cache'
    New-Item -ItemType Directory -Force -Path $cachePath | Out-Null
    $cacheMount = Get-DockerMountPath $cachePath
    Invoke-Docker @(
      'run', '--rm', '--mount', "type=bind,source=$cacheMount,target=/root/.cache",
      'aquasec/trivy:latest', 'image', '--timeout', '10m',
      '--db-repository', 'mirror.gcr.io/aquasec/trivy-db:2,ghcr.io/aquasecurity/trivy-db:2',
      '--download-db-only'
    )

    $imageTar = Join-Path $projectRoot 'trivy-image.tar'
    $tarMount = $imageTar.Replace('\', '/')
    try {
      foreach ($image in Get-ImageNames) {
        Write-Output "Checking $image with Trivy..."
        Invoke-Docker @('save', '--output', $imageTar, $image)
        Invoke-Docker @(
          'run', '--rm', '--mount', "type=bind,source=$cacheMount,target=/root/.cache",
          '--mount', "type=bind,source=$tarMount,target=/tmp/image.tar,readonly",
          'aquasec/trivy:latest', 'image', '--input', '/tmp/image.tar', '--timeout', '10m',
          '--skip-db-update', '--exit-code', '1', '--severity', 'CRITICAL', '--ignore-unfixed'
        )
        Remove-Item -LiteralPath $imageTar -Force
      }
    }
    finally {
      if (Test-Path -LiteralPath $imageTar) { Remove-Item -LiteralPath $imageTar -Force }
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
