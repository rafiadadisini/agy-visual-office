#Requires -Version 5.1
[CmdletBinding()]
param(
    [string]$EnvFile = "",
    [switch]$Help
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ProjectRoot = Split-Path -Parent $ScriptDir
$EnvExample = Join-Path $ProjectRoot ".env.example"

if ([string]::IsNullOrWhiteSpace($EnvFile)) {
    $EnvFile = Join-Path $ProjectRoot ".env"
}

$DockerScryptScript = "const fs=require('fs'),c=require('crypto');const p=fs.readFileSync(0,'utf8').replace(/\r?\n$/,'');if(!p)process.exit(1);const s=c.randomBytes(16).toString('hex');c.scrypt(p,s,64,{N:65536,r:8,p:1,maxmem:134217728},(e,k)=>{if(e)process.exit(1);console.log('scrypt`$'+s+'`$'+k.toString('hex'));});"
$DockerSecretScript = "console.log(require('crypto').randomBytes(32).toString('hex'));"

# Menampilkan panduan penggunaan skrip pembaruan kredensial untuk Windows PowerShell.
function Show-SetPasswordHelp {
    Write-Host "Penggunaan: set-password.ps1 [parameter]"
    Write-Host ""
    Write-Host "Parameter:"
    Write-Host "  -EnvFile <path>   Menentukan lokasi file .env target (default: $ProjectRoot\.env)"
    Write-Host "  -Help             Menampilkan bantuan ini"
}

# Memeriksa ketersediaan perintah eksternal di PATH sistem.
function Test-CommandExists {
    param([Parameter(Mandatory = $true)][string]$CommandName)
    return $null -ne (Get-Command $CommandName -ErrorAction SilentlyContinue)
}

# Memastikan target file .env bukan direktori dan bukan reparse point (symlink atau junction).
function Assert-SafeEnvTarget {
    param([Parameter(Mandatory = $true)][string]$TargetPath)
    if (Test-Path -LiteralPath $TargetPath) {
        $item = Get-Item -LiteralPath $TargetPath -Force
        if ($item.PSIsContainer) {
            throw "Target '$TargetPath' adalah direktori, bukan file."
        }
        if (($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) {
            throw "Kesalahan keamanan: Target '$TargetPath' adalah reparse point atau symlink."
        }
    }
}

# Menerapkan NTFS ACL ketat pada file sementara agar hanya dapat diakses pemilik saat ini dan SYSTEM.
function Set-RestrictedTempFileAcl {
    param([Parameter(Mandatory = $true)][string]$FilePath)
    $acl = Get-Acl -LiteralPath $FilePath
    $acl.SetAccessRuleProtection($true, $false)
    foreach ($rule in @($acl.GetAccessRules($true, $true, [System.Security.Principal.SecurityIdentifier]))) {
        [void]$acl.RemoveAccessRule($rule)
    }
    $currentUserSid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User
    $systemAccount = New-Object System.Security.Principal.NTAccount("NT AUTHORITY", "SYSTEM")
    $rights = [System.Security.AccessControl.FileSystemRights]::FullControl
    $inheritance = [System.Security.AccessControl.InheritanceFlags]::None
    $propagation = [System.Security.AccessControl.PropagationFlags]::None
    $allow = [System.Security.AccessControl.AccessControlType]::Allow
    $acl.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($currentUserSid, $rights, $inheritance, $propagation, $allow)))
    $acl.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($systemAccount, $rights, $inheritance, $propagation, $allow)))
    Set-Acl -LiteralPath $FilePath -AclObject $acl
}

# Membaca nilai variabel tertentu dari daftar baris file .env tanpa mengubah isinya.
function Get-EnvValueFromLines {
    param(
        [Parameter(Mandatory = $true)][string[]]$Lines,
        [Parameter(Mandatory = $true)][string]$Key
    )
    $result = ""
    $prefix = "$Key="
    foreach ($rawLine in $Lines) {
        $line = $rawLine.TrimEnd("`r")
        if ($line.StartsWith($prefix, [System.StringComparison]::Ordinal)) {
            $val = $line.Substring($prefix.Length).Trim()
            if (($val.StartsWith("'") -and $val.EndsWith("'")) -or ($val.StartsWith('"') -and $val.EndsWith('"'))) {
                if ($val.Length -ge 2) {
                    $val = $val.Substring(1, $val.Length - 2)
                }
            }
            $result = $val
        }
    }
    return $result
}

# Meminta username login dengan validasi pola karakter ketat dan nilai default aman.
function Read-TargetUsername {
    param([Parameter(Mandatory = $true)][string]$DefaultUser)
    if ($DefaultUser -cnotmatch '^[A-Za-z0-9._@-]+$') {
        $DefaultUser = "admin"
    }
    while ($true) {
        $inputUser = Read-Host "Username login (AUTH_USERNAME) [$DefaultUser]"
        if ([string]::IsNullOrWhiteSpace($inputUser)) {
            $inputUser = $DefaultUser
        } else {
            $inputUser = $inputUser.Trim()
        }
        if ($inputUser -cmatch '^[A-Za-z0-9._@-]+$') {
            return $inputUser
        }
        Write-Host "Username tidak valid. Gunakan hanya karakter [A-Za-z0-9._@-] tanpa spasi." -ForegroundColor Yellow
    }
}

# Mengonversi SecureString menjadi string plaintext sementara di memori.
function ConvertFrom-SecureStringToPlain {
    param([Parameter(Mandatory = $true)][System.Security.SecureString]$SecureValue)
    $bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($SecureValue)
    try {
        return [System.Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
    } finally {
        [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
    }
}

# Meminta kata sandi tersembunyi beserta konfirmasi dan memvalidasi kecocokannya.
function Read-ConfirmedSecurePassword {
    while ($true) {
        $sec1 = Read-Host "Kata sandi login baru (tidak ditampilkan)" -AsSecureString
        if ($null -eq $sec1 -or $sec1.Length -eq 0) {
            if ($null -ne $sec1) { $sec1.Dispose() }
            Write-Host "Kata sandi tidak boleh kosong." -ForegroundColor Yellow
            continue
        }
        $sec2 = Read-Host "Konfirmasi kata sandi login baru" -AsSecureString
        $matched = $false
        try {
            $plain1 = ConvertFrom-SecureStringToPlain -SecureValue $sec1
            $plain2 = ConvertFrom-SecureStringToPlain -SecureValue $sec2
            $matched = ($plain1 -ceq $plain2)
        } finally {
            $plain1 = $null
            $plain2 = $null
            if ($null -ne $sec2) { $sec2.Dispose() }
            [System.GC]::Collect()
        }

        if (-not $matched) {
            $sec1.Dispose()
            Write-Host "Konfirmasi kata sandi tidak cocok. Silakan ulangi." -ForegroundColor Yellow
            continue
        }
        return $sec1
    }
}

# Menjalankan proses eksternal dengan input stdin UTF-8 tanpa mengekspos data di argumen.
function Invoke-ProcessWithStdin {
    param(
        [Parameter(Mandatory = $true)][string]$FileName,
        [Parameter(Mandatory = $true)][string[]]$Arguments,
        [string]$StdinText = ""
    )
    $escapedArgs = $Arguments | ForEach-Object {
        if ($_ -match '[\s"]') {
            '"' + ($_ -replace '"', '\"') + '"'
        } else {
            $_
        }
    }

    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $FileName
    $psi.Arguments = ($escapedArgs -join " ")
    $psi.UseShellExecute = $false
    $psi.RedirectStandardInput = $true
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.StandardOutputEncoding = [System.Text.Encoding]::UTF8
    $psi.StandardErrorEncoding = [System.Text.Encoding]::UTF8

    $proc = New-Object System.Diagnostics.Process
    $proc.StartInfo = $psi
    if (-not $proc.Start()) {
        throw "Gagal memulai proses $FileName."
    }

    if ($StdinText -ne "") {
        $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
        $writer = New-Object System.IO.StreamWriter($proc.StandardInput.BaseStream, $utf8NoBom)
        $writer.Write($StdinText)
        $writer.Flush()
        $writer.Close()
    } else {
        $proc.StandardInput.Close()
    }

    $stdout = $proc.StandardOutput.ReadToEnd()
    $stderr = $proc.StandardError.ReadToEnd()
    $proc.WaitForExit()

    if ($proc.ExitCode -ne 0) {
        throw "Eksekusi $FileName gagal (kode $($proc.ExitCode)): $stderr"
    }
    return $stdout.Trim()
}

# Menghasilkan hash scrypt kata sandi melalui stdin menggunakan Node.js lokal atau fallback Docker.
function New-PasswordHashFromSecureString {
    param([Parameter(Mandatory = $true)][System.Security.SecureString]$SecurePassword)
    $hashScript = Join-Path $ProjectRoot "scripts\hash-password.mjs"
    $plain = ConvertFrom-SecureStringToPlain -SecureValue $SecurePassword
    try {
        $stdinPayload = $plain + "`n"
        if ((Test-CommandExists -CommandName "node") -and (Test-Path -LiteralPath $hashScript -PathType Leaf)) {
            return Invoke-ProcessWithStdin -FileName "node" -Arguments @($hashScript, "--stdin", "--hash-only") -StdinText $stdinPayload
        }
        if (Test-CommandExists -CommandName "docker") {
            return Invoke-ProcessWithStdin -FileName "docker" -Arguments @("run", "--rm", "-i", "node:20-alpine", "node", "-e", $DockerScryptScript) -StdinText $stdinPayload
        }
        throw "Node.js maupun Docker tidak tersedia untuk membangkitkan hash kata sandi."
    } finally {
        $plain = $null
        [System.GC]::Collect()
    }
}

# Menghasilkan kunci rahasia AUTH_SECRET acak sepanjang 64 karakter heksadesimal.
function New-AuthSecret {
    $hashScript = Join-Path $ProjectRoot "scripts\hash-password.mjs"
    if ((Test-CommandExists -CommandName "node") -and (Test-Path -LiteralPath $hashScript -PathType Leaf)) {
        return Invoke-ProcessWithStdin -FileName "node" -Arguments @($hashScript, "--secret-only")
    }
    if (Test-CommandExists -CommandName "docker") {
        return Invoke-ProcessWithStdin -FileName "docker" -Arguments @("run", "--rm", "-i", "node:20-alpine", "node", "-e", $DockerSecretScript)
    }
    throw "Node.js maupun Docker tidak tersedia untuk membangkitkan AUTH_SECRET."
}

# Memperbarui hanya AUTH_USERNAME, AUTH_PASSWORD_HASH, dan AUTH_SECRET opsional dengan temp file eksklusif dan ACL NTFS ketat.
function Save-UpdatedEnvCredentials {
    param(
        [Parameter(Mandatory = $true)][string[]]$SourceLines,
        [Parameter(Mandatory = $true)][string]$TargetPath,
        [Parameter(Mandatory = $true)][string]$NewUsername,
        [Parameter(Mandatory = $true)][string]$NewPasswordHash,
        [string]$NewSecret = ""
    )
    Assert-SafeEnvTarget -TargetPath $TargetPath

    $parentDir = Split-Path -Parent $TargetPath
    if ([string]::IsNullOrWhiteSpace($parentDir)) {
        $parentDir = (Get-Location).Path
    } elseif (-not (Test-Path -LiteralPath $parentDir -PathType Container)) {
        New-Item -ItemType Directory -Path $parentDir -Force | Out-Null
    }

    $seenUser = $false
    $seenHash = $false
    $seenSecret = $false
    $updatedLines = New-Object System.Collections.Generic.List[string]

    foreach ($rawLine in $SourceLines) {
        $line = $rawLine.TrimEnd("`r")
        if ($line.StartsWith("AUTH_USERNAME=", [System.StringComparison]::Ordinal)) {
            $updatedLines.Add("AUTH_USERNAME=$NewUsername")
            $seenUser = $true
        } elseif ($line.StartsWith("AUTH_PASSWORD_HASH=", [System.StringComparison]::Ordinal)) {
            $updatedLines.Add("AUTH_PASSWORD_HASH='$NewPasswordHash'")
            $seenHash = $true
        } elseif ($line.StartsWith("AUTH_SECRET=", [System.StringComparison]::Ordinal)) {
            if ($NewSecret -ne "") {
                $updatedLines.Add("AUTH_SECRET=$NewSecret")
            } else {
                $updatedLines.Add($line)
            }
            $seenSecret = $true
        } else {
            $updatedLines.Add($line)
        }
    }

    if (-not $seenUser) {
        $updatedLines.Add("AUTH_USERNAME=$NewUsername")
    }
    if (-not $seenHash) {
        $updatedLines.Add("AUTH_PASSWORD_HASH='$NewPasswordHash'")
    }
    if (-not $seenSecret -and $NewSecret -ne "") {
        $updatedLines.Add("AUTH_SECRET=$NewSecret")
    }

    $content = ($updatedLines -join "`n") + "`n"
    $tempPath = Join-Path $parentDir (".env.tmp." + [System.IO.Path]::GetRandomFileName())

    $createStream = [System.IO.File]::Open($tempPath, [System.IO.FileMode]::CreateNew, [System.IO.FileAccess]::Write, [System.IO.FileShare]::None)
    $createStream.Dispose()

    Set-RestrictedTempFileAcl -FilePath $tempPath

    $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
    $writeStream = [System.IO.File]::Open($tempPath, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Write, [System.IO.FileShare]::None)
    try {
        $writer = New-Object System.IO.StreamWriter($writeStream, $utf8NoBom)
        try {
            $writer.Write($content)
            $writer.Flush()
        } finally {
            $writer.Dispose()
        }
    } finally {
        $writeStream.Dispose()
    }

    Move-Item -LiteralPath $tempPath -Destination $TargetPath -Force
}

# Mengorkestrasi pembacaan template atau file .env serta pembaruan kredensial autentikasi.
function Invoke-SetPassword {
    if ($Help) {
        Show-SetPasswordHelp
        return
    }

    Assert-SafeEnvTarget -TargetPath $EnvFile

    $sourcePath = $EnvFile
    if (-not (Test-Path -LiteralPath $sourcePath -PathType Leaf)) {
        if (-not (Test-Path -LiteralPath $EnvExample -PathType Leaf)) {
            throw "File $EnvFile dan template $EnvExample tidak ditemukan."
        }
        Write-Host "File $EnvFile belum ada; struktur awal disalin dari $EnvExample."
        $sourcePath = $EnvExample
    }

    $sourceLines = [System.IO.File]::ReadAllLines($sourcePath)
    $existingUser = Get-EnvValueFromLines -Lines $sourceLines -Key "AUTH_USERNAME"
    $existingSecret = Get-EnvValueFromLines -Lines $sourceLines -Key "AUTH_SECRET"
    $defaultUser = if ([string]::IsNullOrWhiteSpace($existingUser)) { "admin" } else { $existingUser }

    $newUser = Read-TargetUsername -DefaultUser $defaultUser
    $securePassword = Read-ConfirmedSecurePassword
    $newHash = ""
    try {
        $newHash = New-PasswordHashFromSecureString -SecurePassword $securePassword
    } finally {
        if ($null -ne $securePassword) {
            $securePassword.Dispose()
        }
    }

    $newSecret = ""
    if ([string]::IsNullOrWhiteSpace($existingSecret)) {
        $newSecret = New-AuthSecret
    }

    Save-UpdatedEnvCredentials `
        -SourceLines $sourceLines `
        -TargetPath $EnvFile `
        -NewUsername $newUser `
        -NewPasswordHash $newHash `
        -NewSecret $newSecret

    Write-Host "Kredensial autentikasi berhasil diperbarui pada: $EnvFile (UTF-8 tanpa BOM)."
    if ($newSecret -ne "") {
        Write-Host "AUTH_SECRET baru telah dibangkitkan karena sebelumnya kosong."
    } else {
        Write-Host "AUTH_SECRET yang sudah ada dipertahankan."
    }
}

Invoke-SetPassword
