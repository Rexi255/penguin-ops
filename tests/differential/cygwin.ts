// Git for Windows brings GNU's tools built for Cygwin's C library, whose getopt words its messages
// differently from glibc's. This is the only text that a recording changes (ADR 0189).

/** `text` with the messages of Cygwin's getopt written like glibc's. */
export function withGlibcOptionMessages(text: string): string {
  return text
    .replace(/^(\S+): unknown option -- (.)$/gmu, "$1: invalid option -- '$2'")
    .replace(/^(\S+): unknown option -- (\S+)$/gmu, "$1: unrecognized option '--$2'")
    .replace(
      /^(\S+): option requires an argument -- (.)$/gmu,
      "$1: option requires an argument -- '$2'",
    );
}
