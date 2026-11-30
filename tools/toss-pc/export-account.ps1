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
    Write-Host 'Requesting access token...'
    $token = Invoke-RestMethod -Method Post -Uri "$base/oauth2/token" -TimeoutSec 15 `
        -ContentType 'application/x-www-form-urlencoded' -Body @{
            grant_type = 'client_credentials'
            client_id = $id
            client_secret = $credential.GetNetworkCredential().Password
        }
    if (-not $token.access_token) { throw 'No access token returned.' }
    $headers = @{ Authorization = "Bearer $($token.access_token)" }
    $reply = Get-Data (Invoke-RestMethod -Uri "$base/api/v1/accounts" -Headers $headers -TimeoutSec 15)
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
    $headers['X-Tossinvest-Account'] = [string]$seq
    Write-Host 'Reading holdings and fills...'
    $holdings = Get-Data (Invoke-RestMethod -Uri "$base/api/v1/holdings" -Headers $headers -TimeoutSec 15)
    $orders = Get-Data (Invoke-RestMethod -Uri "$base/api/v1/orders?status=CLOSED&limit=30" -Headers $headers -TimeoutSec 15)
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
    $file = Join-Path ([Environment]::GetFolderPath('Desktop')) 'marketnote-toss-account.json'
    $data | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $file -Encoding UTF8
    Write-Host "Saved: $file"
}
