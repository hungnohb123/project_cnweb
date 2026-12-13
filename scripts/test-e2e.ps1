$ErrorActionPreference = "Stop"

$UserUrl = "http://localhost:8001"
$MatchingUrl = "http://localhost:8002"
$QuestionUrl = "http://localhost:8003"
$CollabUrl = "http://localhost:8004"
$VideoUrl = "http://localhost:8011"
$PistonUrl = "http://localhost:2000"
$FrontendUrl = "http://localhost:3000"

$results = @()
function Add-Result($name, $passed, $detail) {
    $status = if ($passed) { "PASS" } else { "FAIL" }
    Write-Host "[$status] $name - $detail" -ForegroundColor $(if ($passed) { "Green" } else { "Red" })
    $script:results += [PSCustomObject]@{ Test = $name; Status = $status; Detail = $detail }
}

# 1. Health checks
$endpoints = @(
    @{ Name = "Frontend (3000)"; Url = $FrontendUrl },
    @{ Name = "User Service (8001)"; Url = "$UserUrl/" },
    @{ Name = "Matching Service (8002)"; Url = "$MatchingUrl/" },
    @{ Name = "Question Service (8003)"; Url = "$QuestionUrl/" },
    @{ Name = "Collaboration Service (8004)"; Url = "$CollabUrl/" },
    @{ Name = "Piston API (2000)"; Url = "$PistonUrl/api/v2/runtimes" }
)

foreach ($ep in $endpoints) {
    try {
        $null = Invoke-WebRequest -Uri $ep.Url -UseBasicParsing -TimeoutSec 5
        Add-Result $ep.Name $true "Reachable"
    } catch {
        Add-Result $ep.Name $false $_.Exception.Message
    }
}

# 2. Seed questions
try {
    $questions = Invoke-RestMethod -Uri "$QuestionUrl/v1/questions/active" -Method Get -TimeoutSec 5
    if (-not $questions -or $questions.Count -eq 0) {
        $seedRes = Invoke-RestMethod -Uri "$QuestionUrl/v1/questions/seed" -Method Post -TimeoutSec 10
        Add-Result "Question Seed" $true "Inserted $($seedRes.inserted) questions"
    } else {
        Add-Result "Question Bank" $true "$($questions.Count) active questions available"
    }
} catch {
    Add-Result "Question Bank" $false $_.Exception.Message
}

# 3. Register & Verify 2 users (Demo Mode)
$suffix = [int](Get-Date -UFormat %s)
$users = @()
foreach ($label in @("a", "b")) {
    $username = "e2e_${label}_$suffix"
    $email = "${username}@example.com"
    $password = "TestPass@123!"
    try {
        $regBody = @{ username = $username; email = $email; password = $password } | ConvertTo-Json
        $regRes = Invoke-RestMethod -Uri "$UserUrl/v1/register" -Method Post -ContentType "application/json" -Body $regBody -TimeoutSec 10
        if (-not $regRes.devVerificationCode) {
            throw "No devVerificationCode returned"
        }
        $verBody = @{ verificationToken = $regRes.verificationToken; verificationCode = [int]$regRes.devVerificationCode } | ConvertTo-Json
        $verRes = Invoke-RestMethod -Uri "$UserUrl/v1/verify" -Method Post -ContentType "application/json" -Body $verBody -TimeoutSec 10
        $users += @{ Username = $username; Token = $verRes.accessToken }
        Add-Result "Register & Verify ($label)" $true "User $username verified"
    } catch {
        Add-Result "Register & Verify ($label)" $false $_.Exception.Message
    }
}

if ($users.Count -lt 2) {
    Write-Host "Cannot continue room tests without 2 verified users." -ForegroundColor Yellow
    exit 1
}

$headersA = @{ Authorization = "Bearer $($users[0].Token)" }
$headersB = @{ Authorization = "Bearer $($users[1].Token)" }

# 4. Create Private Room (User A)
$roomId = $null
try {
    $roomBody = @{ topic = "Array"; difficulty = "Easy"; programmingLanguage = "python" } | ConvertTo-Json
    $roomRes = Invoke-RestMethod -Uri "$CollabUrl/api/v1/rooms/private" -Method Post -Headers $headersA -ContentType "application/json" -Body $roomBody -TimeoutSec 10
    $roomId = $roomRes.room.roomId
    Add-Result "Create Private Room" ([bool]$roomId) "RoomId: $roomId"
} catch {
    Add-Result "Create Private Room" $false $_.Exception.Message
}

if ($roomId) {
    # 5. Join Private Room (User B)
    try {
        $joinRes = Invoke-RestMethod -Uri "$CollabUrl/api/v1/rooms/$roomId/join" -Method Post -Headers $headersB -TimeoutSec 10
        $inRoom = $joinRes.room.userIds.Count -ge 2
        Add-Result "Join Private Room" $inRoom "Users in room: $($joinRes.room.userIds.Count)"
    } catch {
        Add-Result "Join Private Room" $false $_.Exception.Message
    }

    # 6. Room Text Chat
    try {
        $chatBody = @{ text = "Hello from automated test!"; senderName = $users[0].Username } | ConvertTo-Json
        $null = Invoke-RestMethod -Uri "$CollabUrl/api/v1/rooms/$roomId/chat" -Method Post -Headers $headersA -ContentType "application/json" -Body $chatBody -TimeoutSec 10
        $chatList = Invoke-RestMethod -Uri "$CollabUrl/api/v1/rooms/$roomId/chat" -Method Get -Headers $headersB -TimeoutSec 10
        $hasMsg = $chatList.messages.Count -ge 1
        Add-Result "Room Text Chat" $hasMsg "Messages count: $($chatList.messages.Count)"
    } catch {
        Add-Result "Room Text Chat" $false $_.Exception.Message
    }

    # 7. Code Execution (stdin + testCases)
    try {
        $execBody = @{
            room_id = $roomId
            language = "python"
            source_code = "print('Hi ' + input())"
            stdin = "PeerPrep"
        } | ConvertTo-Json
        $execRes = Invoke-WebRequest -Uri "$CollabUrl/api/v1/code/submit-code" -Method Post -ContentType "application/json" -Body $execBody -UseBasicParsing -TimeoutSec 10
        Add-Result "Submit Code (stdin)" ($execRes.StatusCode -eq 202) "HTTP $($execRes.StatusCode)"
    } catch {
        Add-Result "Submit Code (stdin)" $false $_.Exception.Message
    }

    try {
        $tcBody = @{
            room_id = $roomId
            language = "python"
            source_code = "print(int(input()) * 2)"
            testCases = @(
                @{ input = "2"; output = "4" },
                @{ input = "5"; output = "10" }
            )
        } | ConvertTo-Json -Depth 4
        $tcRes = Invoke-WebRequest -Uri "$CollabUrl/api/v1/code/submit-code" -Method Post -ContentType "application/json" -Body $tcBody -UseBasicParsing -TimeoutSec 10
        Add-Result "Submit Code (Test Cases)" ($tcRes.StatusCode -eq 202) "HTTP $($tcRes.StatusCode)"
    } catch {
        Add-Result "Submit Code (Test Cases)" $false $_.Exception.Message
    }

    # 8. Video Call Token
    try {
        $vidRes = Invoke-RestMethod -Uri "$VideoUrl/v1/video/$roomId/$($users[0].Username)" -Method Get -TimeoutSec 5
        Add-Result "Video Call Token" ([bool]$vidRes.rtcToken) "Token generated"
    } catch {
        Add-Result "Video Call Token" $false $_.Exception.Message
    }
}

Write-Host "`n=== SUMMARY ==="
$results | Format-Table -AutoSize
