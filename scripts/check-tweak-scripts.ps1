[CmdletBinding()]
param([string]$ResourcesRoot = '')

# Parse every bundled script with Windows PowerShell. Never execute a tweak.
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
if (-not $ResourcesRoot) { $ResourcesRoot = Join-Path $PSScriptRoot '..\resources\tweaks' }
$findings = [Collections.Generic.List[string]]::new()
$configFiles = @(Get-ChildItem -LiteralPath (Join-Path $ResourcesRoot 'configs') -Filter '*.json')
$scriptFiles = @(Get-ChildItem -LiteralPath (Join-Path $ResourcesRoot 'scripts') -Recurse -Filter '*.ps1')
$checks = 0
$scripts = 0

function Test-CheckPath($Node, [bool]$ExcludeFunctions) {
  $child = $Node
  for ($parent = $Node.Parent; $null -ne $parent; $parent = $parent.Parent) {
    if ($parent -is [Management.Automation.Language.StatementBlockAst]) {
      foreach ($statement in $parent.Statements) {
        if ($statement -is [Management.Automation.Language.SwitchStatementAst] -and
          $statement.Condition.Extent.Text -eq '$State' -and $statement.Extent.EndOffset -lt $child.Extent.StartOffset) {
          foreach ($clause in $statement.Clauses) {
            if ($clause.Item1.Value -eq 'Check' -and $clause.Item2.Statements.Count -gt 0 -and
              $clause.Item2.Statements[-1] -is [Management.Automation.Language.ExitStatementAst]) { return $false }
          }
        }
      }
    }
    if ($ExcludeFunctions -and $parent -is [Management.Automation.Language.FunctionDefinitionAst]) { return $false }
    if ($parent -is [Management.Automation.Language.IfStatementAst]) {
      foreach ($clause in $parent.Clauses) {
        if ($clause.Item2 -eq $child -and (
          $clause.Item1.Extent.Text -match '^\s*\$State\s+-ne\s+[''"]Check[''"]\s*$' -or
          $clause.Item1.Extent.Text -match '^\s*\$State\s+-eq\s+[''"](?:On|Off|Daemon)[''"]\s*$'
        )) { return $false }
      }
    }
    if ($parent -is [Management.Automation.Language.SwitchStatementAst] -and $parent.Condition.Extent.Text -eq '$State') {
      foreach ($clause in $parent.Clauses) {
        if ($clause.Item2 -eq $child -and $clause.Item1.Value -ne 'Check') { return $false }
      }
    }
    $child = $parent
  }
  return $true
}

foreach ($configFile in $configFiles) {
  $config = Get-Content -LiteralPath $configFile.FullName -Raw | ConvertFrom-Json
  $scriptPath = Join-Path (Join-Path (Join-Path $ResourcesRoot 'scripts') $config.id) $config.execution.script
  if (-not (Test-Path -LiteralPath $scriptPath -PathType Leaf)) {
    $findings.Add("$($config.id): missing script")
    continue
  }
  $tokens = $null; $parseErrors = $null
  $ast = [Management.Automation.Language.Parser]::ParseFile($scriptPath, [ref]$tokens, [ref]$parseErrors)
  $bytes = [IO.File]::ReadAllBytes($scriptPath)
  $utf8 = [IO.File]::ReadAllText($scriptPath, [Text.Encoding]::UTF8)
  if ($utf8 -match '[^\x00-\x7f]' -and -not ($bytes.Length -ge 3 -and $bytes[0] -eq 239 -and $bytes[1] -eq 187 -and $bytes[2] -eq 191)) {
    $findings.Add("$($config.id): non-ASCII script requires UTF-8 BOM for Windows PowerShell")
  }
  $scripts++
  foreach ($parseError in $parseErrors) { $findings.Add("$($config.id): $($parseError.Message)") }
  if ($parseErrors.Count) { continue }
  $parameters = @($ast.ParamBlock.Parameters | ForEach-Object { $_.Name.VariablePath.UserPath })
  foreach ($action in $config.execution.actions.PSObject.Properties) {
    foreach ($argument in @($action.Value.args)) {
      if ($argument -match '^-[A-Za-z][A-Za-z0-9]*$' -and $parameters -notcontains $argument.Substring(1)) {
        $findings.Add("$($config.id): undeclared $argument parameter")
      }
    }
  }
  $checkClauses = @($ast.FindAll({ param($n) $n -is [Management.Automation.Language.SwitchStatementAst] }, $true) |
    ForEach-Object { $_.Clauses | Where-Object { $_.Item1.Value -eq 'Check' } })
  if ($checkClauses.Count -ne 1) { $findings.Add("$($config.id): expected exactly one Check branch") }
  if ($config.execution.supports_status_detection) { $checks++ }
  if ($ast.Extent.Text -match '(?i)[A-Z]:\\Users\\[^\s'']+' -or $ast.Extent.Text -match 'Current [AD]C Power Setting Index:') {
    $findings.Add("$($config.id): machine-specific path or localized power-setting parser")
  }

  $functions = @{}
  foreach ($function in $ast.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] }, $true)) {
    $functions[$function.Name] = $function.Body
  }
  $visited = @{}
  $queue = [Collections.Queue]::new()
  $queue.Enqueue($ast)
  while ($queue.Count) {
    $block = $queue.Dequeue()
    foreach ($command in $block.FindAll({ param($n) $n -is [Management.Automation.Language.CommandAst] }, $true)) {
      if (-not (Test-CheckPath $command ($block -eq $ast))) { continue }
      $name = $command.GetCommandName()
      if (-not $name) { continue } # Dynamic helper calls also require scenario tests.
      if ($functions.ContainsKey($name)) {
        if (-not $visited.ContainsKey($name)) { $visited[$name] = $true; $queue.Enqueue($functions[$name]) }
        continue
      }
      if ($name -match '^(Set-(?!StrictMode)|New-(?!Object)|Remove-|Clear-|Start-(?!Sleep)|Stop-|Restart-|Register-|Unregister-|Enable-|Disable-|Move-|Copy-|Add-Content|Set-Content|Export-|Invoke-Expression)') {
        $findings.Add("$($config.id): Check can reach $name at line $($command.Extent.StartLineNumber)")
      }
    }
  }
}
if ($scripts -ne $scriptFiles.Count) { $findings.Add('Script/config counts do not match.') }
@{ scripts = $scripts; checks = $checks; findings = @($findings.ToArray()) } | ConvertTo-Json -Depth 5 -Compress
if ($findings.Count) { exit 1 }
