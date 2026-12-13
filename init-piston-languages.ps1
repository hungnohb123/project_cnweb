param(
    [string[]]$Only = @()
)

$PistonUrl = "http://localhost:2000"

$Languages = @(
    "python:*",
    "node:*",
    "typescript:*",
    "gcc:*",
    "java:*",
    "go:*",
    "rust:*",
    "php:*",
    "ruby:*",
    "mono:*",
    "swift:*",
    "kotlin:*",
    "scala:*"
)

if ($Only.Count -gt 0) {
    $Languages = $Only | ForEach-Object { if ($_ -match ":") { $_ } else { "${_}:*" } }
}

Write-Host "Waiting for Piston API to start..."
while ($true) {
    try {
        $runtimes = Invoke-RestMethod -Uri "$PistonUrl/api/v2/runtimes" -Method Get -TimeoutSec 5
        break
    } catch {
        Write-Host "Waiting..."
        Start-Sleep -Seconds 3
    }
}
Write-Host "Piston API is ready."

$installed = @($runtimes | ForEach-Object { $_.language })

foreach ($langSpec in $Languages) {
    $parts = $langSpec -split ":"
    $name = $parts[0]
    $version = $parts[1]

    if ($installed -contains $name -or ($name -eq "gcc" -and $installed -contains "c++") -or ($name -eq "node" -and $installed -contains "javascript")) {
        Write-Host "Skipping $name (already installed)."
        continue
    }

    Write-Host "Installing $name version $version (may take a few minutes)..."
    $body = @{
        language = $name
        version  = $version
    } | ConvertTo-Json

    try {
        $null = Invoke-RestMethod -Uri "$PistonUrl/api/v2/packages" -Method Post -ContentType "application/json" -Body $body -TimeoutSec 600
        Write-Host "Successfully installed $name"
    } catch {
        Write-Host "Error requesting installation for $name : $($_.Exception.Message)"
    }
    Start-Sleep -Seconds 1
}

Write-Host "Language installation requests finished."
Write-Host "Final list of installed runtimes:"
Invoke-RestMethod -Uri "$PistonUrl/api/v2/runtimes" -Method Get | ConvertTo-Json -Depth 5
