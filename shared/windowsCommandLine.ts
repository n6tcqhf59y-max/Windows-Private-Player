/**
 * libuv's Windows argv quoting (src/win/process.c quote_cmd_arg).
 * Node uses this unless spawn is called with windowsVerbatimArguments.
 * A quote inside an argument becomes \", which makes cmd.exe /c hang on start.
 */
export function quoteCmdArg(source: string): string {
  if (source.length === 0) return '""'
  if (!/[\t "]/.test(source)) return source
  if (!/["\\]/.test(source)) return `"${source}"`

  let quoted = ''
  let quoteHit = true
  for (let index = source.length; index > 0; index -= 1) {
    const char = source[index - 1] ?? ''
    quoted = char + quoted
    if (quoteHit && char === '\\') quoted = `\\${quoted}`
    else if (char === '"') {
      quoteHit = true
      quoted = `\\${quoted}`
    } else quoteHit = false
  }
  return `"${quoted}"`
}

export function windowsCommandLine(args: readonly string[], verbatim: boolean): string {
  return args.map((arg) => (verbatim ? arg : quoteCmdArg(arg))).join(' ')
}

/** Node prepends the executable path before libuv builds the command line. */
export function nodeWindowsCommandLine(file: string, args: readonly string[], verbatim: boolean): string {
  return windowsCommandLine([file, ...args], verbatim)
}
