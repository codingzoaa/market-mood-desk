& {
    $ErrorActionPreference = 'Stop'
    function Get-Data($response) {
        if ($null -ne $response.data) { return ,$response.data }
        if ($null -ne $response.result) { return ,$response.result }
        return ,$response
    }
    $id = Read-Host 'Client ID'
    $secret = Read-Host 'Client Secret' -AsSecureString
    $credential = [pscredential]::new($id, $secret)
    $base = 'https://openapi.tossinvest.com'
    $syncSecret = Read-Host 'Marketnote upload key' -AsSecureString
    $syncKey = [pscredential]::new('marketnote', $syncSecret).GetNetworkCredential().Password
    if ($syncKey -cnotmatch '^[a-f0-9]{64}$') { throw 'Upload key must be 64 lowercase hex characters.' }
    while ($true) {
        $timer = [Diagnostics.Stopwatch]::StartNew()
        try {
            if ($null -eq $refreshAt -or [DateTimeOffset]::UtcNow -ge $refreshAt) {
                Write-Host 'Requesting access token...'
                $token = Invoke-RestMethod -Method Post -Uri "$base/oauth2/token" -TimeoutSec 15 -MaximumRedirection 0 `
                    -ContentType 'application/x-www-form-urlencoded' -Body @{
                        grant_type = 'client_credentials'
                        client_id = $id
                        client_secret = $credential.GetNetworkCredential().Password
                    }
                if (-not $token.access_token) { throw 'No access token returned.' }
                $headers = @{ Authorization = "Bearer $($token.access_token)" }
                $refreshAt = [DateTimeOffset]::UtcNow.AddSeconds([Math]::Max(1, [double]$token.expires_in - 60))
            }
            if ($null -eq $seq) {
                $reply = Get-Data (Invoke-RestMethod -Uri "$base/api/v1/accounts" -Headers $headers -TimeoutSec 15 -MaximumRedirection 0)
                $accounts = @($reply)
                if ($null -ne $reply.accounts) { $accounts = @($reply.accounts) }
                $seqs = @($accounts | ForEach-Object { $_.accountSeq } | Where-Object { $null -ne $_ })
                if (!$seqs.Count) { throw 'No available account.' }
                $seq = $seqs[0]
                if ($seqs.Count -gt 1) {
                    Write-Host ('Account sequence options: ' + ($seqs -join ', '))
                    $seq = Read-Host 'Account sequence'
                    if ($seqs -notcontains $seq) { throw 'Invalid account sequence.' }
                }
            }
            $headers['X-Tossinvest-Account'] = [string]$seq
            Write-Host 'Reading holdings and fills...'
            $holdings = Get-Data (Invoke-RestMethod -Uri "$base/api/v1/holdings" -Headers $headers -TimeoutSec 15 -MaximumRedirection 0)
            $orders = Get-Data (Invoke-RestMethod -Uri "$base/api/v1/orders?status=CLOSED&limit=30" -Headers $headers -TimeoutSec 15 -MaximumRedirection 0)
            if ($holdings.items -isnot [array] -or $orders.orders -isnot [array]) { throw 'Unexpected account response.' }
            $data = @{
                asOf = [DateTimeOffset]::UtcNow.ToString('o')
                holdings = @($holdings.items | ForEach-Object {
                    @{
                        symbol = $_.symbol; name = $_.name; currency = $_.currency
                        quantity = [string]$_.quantity
                        averagePurchasePrice = if ($null -ne $_.averagePurchasePrice) { [string]$_.averagePurchasePrice }
                    }
                })
                fills = @($orders.orders | Where-Object { [decimal]$_.execution.filledQuantity -gt 0 } | ForEach-Object {
                    @{
                        symbol = $_.symbol; side = $_.side; currency = $_.currency
                        quantity = [string]$_.execution.filledQuantity
                        price = [string]$_.execution.averageFilledPrice
                        at = $_.execution.filledAt
                    }
                })
                hasMore = $orders.hasNext -eq $true
            }
            $json = $data | ConvertTo-Json -Depth 5 -Compress
            $saved = Invoke-RestMethod -Method Post -TimeoutSec 15 -MaximumRedirection 0 `
                -Uri 'https://market-note-account.kby0991.workers.dev/api/toss-pc-sync' `
                -Headers @{ Authorization = "Bearer $syncKey" } `
                -ContentType 'application/json; charset=utf-8' `
                -Body ([Text.Encoding]::UTF8.GetBytes($json))
            if ($saved.saved -ne $true) { throw 'Upload was not confirmed.' }
            Write-Host ('Synced at ' + (Get-Date -Format 'HH:mm:ss'))
        } catch {
            $code = $_.Exception.Response.StatusCode
            if ([int]$code -eq 401) { $refreshAt = $null }
            if ($code) { Write-Host ('Sync failed. HTTP ' + [int]$code) }
            else { Write-Host 'Sync failed. Check your connection and try again.' }
        }
        Start-Sleep -Seconds ([int][Math]::Max(1, [Math]::Ceiling(300 - $timer.Elapsed.TotalSeconds)))
    }
}
