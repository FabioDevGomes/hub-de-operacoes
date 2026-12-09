function Resolve-RestartProductsRoot {
    param([string]$ConfigPath, [string]$PreviousRoot)
    if (Test-Path -LiteralPath $ConfigPath -PathType Leaf) {
        $configured = [IO.File]::ReadAllText($ConfigPath).Trim()
        if ([string]::IsNullOrWhiteSpace($configured)) { throw 'A configuração da pasta de produtos está vazia; reinício cancelado.' }
        return $configured
    }
    return $PreviousRoot
}
