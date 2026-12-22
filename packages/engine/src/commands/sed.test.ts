import { describe, expect, test } from "vitest";

import { nodeAtCanonicalPath } from "../lookup";
import { splitPath } from "../path";
import { findHost } from "../world";
import { cat } from "./cat";
import { echo } from "./echo";
import { sed } from "./sed";
import { type ShellOutcome, testShell } from "./test-shell";

const run = testShell([sed, cat, echo], {
  "/home/alice/abc": "a\nb\nc\n",
  "/home/alice/n": "1\n2\n3\n4\n5\n",
  "/home/alice/nonl": "a\nb",
  "/home/alice/o1": "1\n",
  "/home/alice/o2": "2\n",
  "/home/alice/e": "",
  "/home/alice/s.sed": "k\n",
  "/home/alice/s2.sed": "#n\np\n1i\\\ntop\n",
  "/home/alice/s3.sed": "p\n{\n",
  "/home/alice/c.conf": "# comment\nPort 22\nHost  a.b\n\nport 80\n  indented x\n",
  "/home/alice/w": "one two\nfoo bar baz\nä ö\n",
  "/home/alice/s4.sed": "#!/bin/sed -f\n# c\ns/1/x/\n/2/{\n  p\n  d\n}\n",
  "/home/alice/d/f": "x\n",
  "/home/alice/secret": { content: "s\n", mode: 0o000 },
  "/home/alice/tool": { content: "a\n", mode: 0o755 },
  "/home/alice/closed/": { mode: 0o555 },
  "/home/alice/closed/f": "a\n",
  "/srv/shared/": { mode: 0o1777 },
  "/srv/shared/root-file": { content: "a\n", mode: 0o666, owner: "root" },
  "/srv/open/": { mode: 0o777 },
  "/srv/open/bob-file": { content: "a\n", mode: 0o644, owner: "bob" },
});

/** What an input writes and its exit status, both compared with GNU sed 4.10. */
const OUTPUT: readonly (readonly [input: string, out: string, status: number])[] = [
  ["sed -n '#n' n", "", 0],
  ["sed -n 's/(/x/' n", "", 0],
  ["sed -n '1,+p' n", "1\n", 0],
  ["sed -n 'b' n", "", 0],
  ["sed -n 's/*/x/' n", "", 0],
  ["sed -n '2,~2p' n", "2\n3\n4\n", 0],
  ["sed -n 'a\\' n", "", 0],
  ["sed -n '5,2p' n", "5\n", 0],
  ["sed -n '1~0p' n", "1\n", 0],
  ["sed -n '2~3p' n", "2\n5\n", 0],
  ["sed -n 's/a/b/ g' n", "", 0],
  ["sed -n ':a b' n", "", 0],
  ["sed -n 'b a;p;:a' n", "", 0],
  ["sed -n 'y/a\\bc/xyz/' n", "", 0],
  ["sed -n 'y/123/\\n\\\\x/;p' n", "\n\n\\\nx\n4\n5\n", 0],
  ["sed -n 's/\\q/x/' n", "", 0],
  ["sed -n 'v 4.2' n", "", 0],
  ["sed -E 's/(a|ab)(c|bcd)(d*)/[\\1][\\2][\\3]/' n", "1\n2\n3\n4\n5\n", 0],
  ["sed -E 's/(|a)/b/' n", "b1\nb2\nb3\nb4\nb5\n", 0],
  ["sed -E 's/()/b/' n", "b1\nb2\nb3\nb4\nb5\n", 0],
  ["sed -E 's/a**/b/' n", "b1\nb2\nb3\nb4\nb5\n", 0],
  ["sed -E 's/a|/b/' n", "b1\nb2\nb3\nb4\nb5\n", 0],
  ["sed -E 's/a{1,2}{2}/b/' n", "1\n2\n3\n4\n5\n", 0],
  ["sed -E 's/a+?/b/' n", "b1\nb2\nb3\nb4\nb5\n", 0],
  ["sed -E 's/([0-9])/<\\1>/' n", "<1>\n<2>\n<3>\n<4>\n<5>\n", 0],
  ["sed -E 's/^(.)$/\\1\\1/;/3/s/3/&&/2' n", "11\n22\n333\n44\n55\n", 0],
  ["sed -E 's/(1)|2/[\\1]/' n", "[1]\n[]\n3\n4\n5\n", 0],
  ["echo 'AbC ä' | sed 's/a*/x/g'", "xAxbxCx xäx\n", 0],
  ["echo 'user@host' | sed 's/x*/-/g'", "-u-s-e-r-@-h-o-s-t-\n", 0],
  ["echo 'a.b^c a+b a|b' | sed 's/x*/-/2'", "a-.b^c a+b a|b\n", 0],
  ["echo 'a,b\\n' | sed 's/a*/x/2'", "a,xb\\n\n", 0],
  ["echo 'a/b]c' | sed 's/\\b./\\u&/g'", "A/B]C\n", 0],
  ["echo 'foo bar aXbXc' | sed 's/l*/<&>/g'", "<>f<>o<>o<> <>b<>a<>r<> <>a<>X<>b<>X<>c<>\n", 0],
  ["echo 'hello world' | sed 's/./\\u&\\l&/;s/l/\\U&x\\E&/'", "HheLXllo world\n", 0],
  ["echo 'abc' | sed 's/\\w\\+/\\L\\u&/g;s/\\(o\\)/\\u\\1/2'", "Abc\n", 0],
  ["echo 'baaac' | sed 's/\\s/_/;s/\\S$/&&/;s/\\w\\W/x/'", "baaacc\n", 0],
  ["echo 'aab' | sed 's/\\s/_/;s/\\S$/&&/;s/\\w\\W/x/'", "aabb\n", 0],
  ["echo 'AbC ä' | sed 's/[/]/x/'", "AbC ä\n", 0],
  ["echo 'user@host' | sed 's/[]/]/x/g'", "user@host\n", 0],
  ["echo 'a.b^c a+b a|b' | sed 's,[,],x,'", "a.b^c a+b a|b\n", 0],
  ["echo 'a,b\\n' | sed 's/[\\/]/x/g'", "a,bxn\n", 0],
  ["echo 'a/b]c' | sed 's/[\\n]/_/g'", "a/b]c\n", 0],
  ["echo 'foo bar aXbXc' | sed 's/[\\t]/_/'", "foo bar aXbXc\n", 0],
  ["echo 'hello world' | sed 's/\\x2e/X/;s/\\d046/Y/'", "Yello world\n", 0],
  ["echo 'abc' | sed 's/\\x5e/b/'", "babc\n", 0],
  ["echo 'baaac' | sed 's/a/b/2g'", "babbc\n", 0],
  ["echo 'aab' | sed 's/a/b/2g'", "abb\n", 0],
  ["echo 'AbC ä' | sed 's/a/b/3;s/a/c/g'", "AbC ä\n", 0],
  ["echo 'user@host' | sed '\\,b,s,b,\\,,'", "user@host\n", 0],
  ["echo 'a.b^c a+b a|b' | sed '/b/ s//X/'", "a.X^c a+b a|b\n", 0],
  ["echo 'a,b\\n' | sed 's|a\\|b|X|'", "a,b\\n\n", 0],
  ["echo 'a/b]c' | sed 's+a\\+b+X+'", "a/b]c\n", 0],
  ["echo 'foo bar aXbXc' | sed 's.a\\.b.X.'", "foo bar XXc\n", 0],
  ["echo 'hello world' | sed 's*a\\*b*X*'", "hello world\n", 0],
  ["echo 'abc' | sed 's/X/\\n/2;P;D'", "abc\n", 0],
  ["echo 'baaac' | sed 's/\\(.*\\)@\\(.*\\)/\\2 at \\1/'", "baaac\n", 0],
  ["echo 'aab' | sed 's/\\(.*\\)@\\(.*\\)/\\2 at \\1/'", "aab\n", 0],
  ["echo 'AbC ä' | sed 's/\\(.\\)\\1/<\\1>/g'", "AbC ä\n", 0],
  ["echo 'user@host' | sed 's/[[:upper:]]/(&)/g'", "user@host\n", 0],
  ["echo 'a.b^c a+b a|b' | sed 's/[^[:alnum:]]//g'", "abcabab\n", 0],
  ["echo 'a,b\\n' | sed 's/\\<./[&]/g'", "[a],[b]\\[n]\n", 0],
  ["echo 'a/b]c' | sed 's/o\\>/0/'", "a/b]c\n", 0],
  ["echo 'foo bar aXbXc' | sed 's/A/x/I;s/B/y/i'", "foo yxr aXbXc\n", 0],
  ["echo 'hello world' | sed 'l'", "hello world$\nhello world\n", 0],
  ["echo 'abc' | sed 'l 5'", "abc$\nabc\n", 0],
  ["echo 'baaac' | sed 'y/abc/ABC/'", "BAAAC\n", 0],
  ["echo 'aab' | sed 'y/abc/ABC/'", "AAB\n", 0],
  ["echo 'AbC ä' | sed 's/.$//'", "AbC \n", 0],
  ["echo 'user@host' | sed 's/^/> /;s/$/ </'", "> user@host <\n", 0],
  ["echo 'a.b^c a+b a|b' | sed 's/\\(foo\\|a\\)/<\\1>/g'", "<a>.b^c <a>+b <a>|b\n", 0],
  ["echo 'a,b\\n' | sed 's/a\\{2,\\}/#/'", "a,b\\n\n", 0],
  ["echo 'a/b]c' | sed 's/\\B/-/g'", "a/b]c\n", 0],
  ["echo 'foo bar aXbXc' | sed 's/$/\\r/;l'", "foo bar aXbXc\\r$\nfoo bar aXbXc\r\n", 0],
  ["echo 'hello world' | sed -E 's/a|b/X/g'", "hello world\n", 0],
  ["echo 'abc' | sed -E 's/(\\w+) (\\w+)/\\U\\1\\E \\u\\2/'", "abc\n", 0],
  ["echo 'baaac' | sed -E 's/(\\w+) (\\w+)/\\u\\L\\1 \\U\\l\\2/'", "baaac\n", 0],
  ["echo 'aab' | sed -E 's/(\\w+) (\\w+)/\\u\\L\\1 \\U\\l\\2/'", "aab\n", 0],
  ["echo 'AbC ä' | sed -E 's/foo|foobar|foo b/X/'", "AbC ä\n", 0],
  ["echo 'user@host' | sed -E 's/((a)|b)*y/[\\1][\\2]/'", "user@host\n", 0],
  ["echo 'a.b^c a+b a|b' | sed -E 's/(o)(x)?/[\\2\\1]/g'", "a.b^c a+b a|b\n", 0],
  ["echo 'a,b\\n' | sed -E 's|a\\|b|X|'", "X,b\\n\n", 0],
  ["echo 'a/b]c' | sed -E 's+a\\+b+X+'", "a/b]c\n", 0],
  ["echo 'foo bar aXbXc' | sed -E 's/([a-z]+) *([a-z]*)/\\2 \\1/'", "bar foo aXbXc\n", 0],
  ["echo 'hello world' | sed -E 's/(^|[^a-z])a/\\1_/g'", "hello world\n", 0],
  ["echo 'abc' | sed -E 's/(a|ab)*/[\\1]/'", "[ab]c\n", 0],
  ["echo 'baaac' | sed -E 's/(a*)(ab)*(b*)/[\\1][\\2][\\3]/'", "[][][b]aaac\n", 0],
  ["echo 'aab' | sed -E 's/(a*)(ab)*(b*)/[\\1][\\2][\\3]/'", "[aa][][b]\n", 0],
  ["sed '2a\\  hello' n", "1\n2\n  hello\n3\n4\n5\n", 0],
  ["sed '2a  hello' n", "1\n2\nhello\n3\n4\n5\n", 0],
  ["sed '2a\\thello' n", "1\n2\nthello\n3\n4\n5\n", 0],
  ["sed '2a hello\\tw\\\\x\\y' n", "1\n2\nhello\tw\\xy\n3\n4\n5\n", 0],
  ["sed '2a foo\\nbar' n", "1\n2\nfoo\nbar\n3\n4\n5\n", 0],
  ["sed -e '2a\\' -e '  text' n", "1\n2\n  text\n3\n4\n5\n", 0],
  ["sed '2,3c new' n", "1\nnew\n4\n5\n", 0],
  ["sed '2,3!c new' n", "new\n2\n3\nnew\nnew\n", 0],
  ["sed '$!N;2c new' n", "new\n3\n4\n5\n", 0],
  ["sed '2i\\' n", "1\n2\n3\n4\n5\n", 0],
  ["sed '$a x' nonl", "a\nb\nx\n", 0],
  ["sed '$i x' nonl", "a\nx\nb", 0],
  ["sed p nonl n", "a\na\nb\nb\n1\n1\n2\n2\n3\n3\n4\n4\n5\n5\n", 0],
  ["sed -n '$=' n nonl", "7\n", 0],
  ["sed '2q5' n", "1\n2\n", 5],
  ["sed 2Q n", "1\n", 0],
  ["sed N n", "1\n2\n3\n4\n5\n", 0],
  ["sed '$!N;P;D' n", "1\n2\n3\n4\n5\n", 0],
  ["sed -s -n '$p;1F' n nonl", "n\n5\nnonl\nb", 0],
  ["sed -n '2{=;p}' n", "2\n2\n", 0],
  ["sed '0~2d' n", "1\n3\n5\n", 0],
  ["sed '2,~2d' n", "1\n5\n", 0],
  ["sed '2,+1d' n", "1\n4\n5\n", 0],
  ["sed '/2/,/2/d' n", "1\n", 0],
  ["sed '0,/1/d' n", "2\n3\n4\n5\n", 0],
  ["sed '1,/1/d' n", "", 0],
  ["sed '2,1d' n", "1\n3\n4\n5\n", 0],
  ["sed '1~0d' n", "2\n3\n4\n5\n", 0],
  ["sed G n", "1\n\n2\n\n3\n\n4\n\n5\n\n", 0],
  ["sed -n 'H;${x;s/\\n/,/g;p}' n", ",1,2,3,4,5\n", 0],
  ["sed ':a;N;$!ba;s/\\n/ /g' n", "1 2 3 4 5\n", 0],
  ["sed ':a;$!{N;ba};s/\\n/ /g' n", "1 2 3 4 5\n", 0],
  ["sed ':a b;p;b a b;' nonl", "a\nb", 0],
  ["sed '{:a}' nonl", "a\nb", 0],
  ["sed '{bx};:x' nonl", "a\nb", 0],
  ["sed 'bx;:x;p;d' nonl", "a\nb", 0],
  ["cat abc | sed 'N;N;s/^./X/Mg;s/$/E/Mg'", "XE\nXE\nXE\n", 0],
  ["cat abc | sed 'N;N;s/^b/X/;s/\\`a/Y/M'", "Y\nb\nc\n", 0],
  ["sed -i '1d;$s/$/!/' n nonl; cat n nonl", "2\n3\n4\n5!\nb!", 0],
  ["sed -i.bak '2q' n; cat n n.bak", "1\n2\n1\n2\n3\n4\n5\n", 0],
  [
    "sed -i'b_*' '1F;1=;$a end' n nonl; cat n nonl b_n b_nonl",
    "n\n1\n1\n2\n3\n4\n5\nend\nnonl\n1\na\nb\nend\n1\n2\n3\n4\n5\na\nb",
    0,
  ],
  ["sed -i '1F;2w out' n nonl; cat n nonl out", "n\n1\n2\n3\n4\n5\nnonl\na\nb2\nb", 0],
  ["sed -n '2{n;p}' n", "3\n", 0],
  ["sed '5n;5s/5/x/' n", "1\n2\n3\n4\n5\n", 0],
  ["sed '$!n;s/./x/' n", "1\nx\n3\nx\nx\n", 0],
  ["sed '1r nonl' n", "1\na\nb2\n3\n4\n5\n", 0],
  ["sed '1r nofile' n", "1\n2\n3\n4\n5\n", 0],
  ["sed '2{h;d};${G;x;p}' n", "1\n3\n4\n2\n2\n", 0],
  ["sed -e 1d -e '$d' n", "2\n3\n4\n", 0],
  ["sed --expression=1d --quiet -e p n", "2\n3\n4\n5\n", 0],
  ["sed '3!d' n", "3\n", 0],
  ["sed '3 ! {d}' n", "3\n", 0],
  ["sed -z 's/\\n/,/g' n", "1,2,3,4,5,", 0],
  ["sed 's/\\(1\\)\\|2/<\\1>/' n", "<1>\n<>\n3\n4\n5\n", 0],
  ["sed -n '\\%3%p' n", "3\n", 0],
  ["sed '1,3{/2/!d}' n", "2\n4\n5\n", 0],
  ["sed '2,/9/d;=' n", "1\n1\n", 0],
  ["sed '0,/3/{//d}' n", "1\n2\n4\n5\n", 0],
  ["sed '1c\\' n", "2\n3\n4\n5\n", 0],
  ["sed 1z n", "\n2\n3\n4\n5\n", 0],
  ['sed "2{s/2/a/;t;s/a/b/};3{s/3/c/;T;s/c/d/}" n', "1\na\nd\n4\n5\n", 0],
  ["sed '1{x;p;x}' n", "\n1\n2\n3\n4\n5\n", 0],
  ["sed -n '/2/,+1{=}' n", "2\n3\n", 0],
  ["sed -n '2,4!p' n", "1\n5\n", 0],
  ["sed -s '1d;$=' n nonl", "2\n3\n4\n5\n5\n2\nb", 0],
  ["sed -s N o1 o2", "1\n2\n", 0],
  ["sed -s 'N;s/^/x/' o1 o2", "1\n2\n", 0],
  ["sed p - < n", "1\n1\n2\n2\n3\n3\n4\n4\n5\n5\n", 0],
  ["sed -f s2.sed n", "1\ntop\n2\n3\n4\n5\n", 0],
  ["sed -f s4.sed n", "x\n2\n3\n4\n5\n", 0],
  ["sed '#n' n", "", 0],
  ["sed '#np' o1", "1\n", 0],
  ["sed -e 'a foo\\' -e bar o1", "1\nfoo\nbar\n", 0],
  ["sed -e '1{a foo' -e '}' o1", "1\nfoo\n", 0],
  ["sed -n '$p' o1 e", "1\n", 0],
  ["sed '$d' o1 o2", "1\n", 0],
  ["sed 'n;d' o1 o2", "1\n", 0],
  ["sed '1!G;h;$!d' n", "5\n4\n3\n2\n1\n", 0],
  ["sed -n '2{p;q}' n", "2\n", 0],
  ["sed 'N;P;D' n", "1\n2\n3\n4\n5\n", 0],
  ["sed '$!{h;d};x;G' n", "4\n5\n", 0],
  ["sed = n | sed 'N;s/\\n/ /'", "1 1\n2 2\n3 3\n4 4\n5 5\n", 0],
  ["sed '/^#/d;/^$/d' c.conf", "Port 22\nHost  a.b\nport 80\n  indented x\n", 0],
  ["sed -n '/^Port/s/[^0-9]*//p' c.conf", "22\n", 0],
  [
    "sed -E 's/^(#?)(P|p)ort .*/Port 2222/' c.conf",
    "# comment\nPort 2222\nHost  a.b\n\nPort 2222\n  indented x\n",
    0,
  ],
  [
    "sed 's/^[ \\t]*//;s/[ \\t]*$//' c.conf",
    "# comment\nPort 22\nHost  a.b\n\nport 80\nindented x\n",
    0,
  ],
  ["sed -n '/Host/,/port/p' c.conf", "Host  a.b\n\nport 80\n", 0],
  ["sed '/Host/{n;d}' c.conf", "# comment\nPort 22\nHost  a.b\nport 80\n  indented x\n", 0],
  ["sed '/^$/,$d' c.conf", "# comment\nPort 22\nHost  a.b\n", 0],
  ["sed 's/ä/ae/;s/ö/&&/' w", "one two\nfoo bar baz\nae öö\n", 0],
  ["sed -n '$!{x;H};${x;l}' n", "4\\n3\\n2\\n1\\n$\n", 0],
  ["sed 'y/äö/aö/' w", "one two\nfoo bar baz\na ö\n", 0],
  ["sed -n l w", "one two$\nfoo bar baz$\n\\303\\244 \\303\\266$\n", 0],
  [
    "sed -l 5 -n l w",
    "one \\\ntwo$\nfoo \\\nbar \\\nbaz$\n\\303\\\n\\244\\\n \\\n\\303\\\n\\266$\n",
    0,
  ],
  ["sed 's/o/0/2;s/\\(b\\)\\(a\\)/\\2\\1/g' w", "one tw0\nfo0 abr abz\nä ö\n", 0],
  ["sed -s F n nonl", "n\n1\nn\n2\nn\n3\nn\n4\nn\n5\nnonl\na\nnonl\nb", 0],
  ["sed '$F' o1 o2", "1\no2\n2\n", 0],
  ["sed 'F;$d' o1 o2", "o1\n1\no2\n", 0],
  ["sed '1R nonl' o1 o2", "1\na\n2\n", 0],
  ["sed '1~2R nonl' n", "1\na\n2\n3\nb4\n5\n", 0],
  ["sed 's/1/a\\nb/;s/a/&&/;P;D' n", "aa\nb\n2\n3\n4\n5\n", 0],
  ["sed '2!{s/^/-/}' n", "-1\n2\n-3\n-4\n-5\n", 0],
  ["sed '2,4{=;s/./<&>/;}' n", "1\n2\n<2>\n3\n<3>\n4\n<4>\n5\n", 0],
  ["sed 2,3d\\;4q n", "1\n4\n", 0],
  ["sed '1,2s/^/#/' n", "#1\n#2\n3\n4\n5\n", 0],
  ["sed 's/a/x/w /dev/stdout' nonl", "x\nx\nb", 0],
  ["sed 'x;$G' nonl", "\na\nb", 0],
  ["sed 'h;G' nonl", "a\na\nb\nb", 0],
  ["sed '$!d' nonl", "b", 0],
  ["sed -n 'H;${x;p}' nonl", "\na\nb", 0],
  ["sed -n 'H;x;G;p' nonl", "\na\na\na\nb\nb", 0],
  ["sed -n 'h;n;H;x;p' nonl", "a\nb", 0],
  ["sed 'G;x' nonl", "\na\n\n", 0],
  ["sed -n 'x;p' nonl", "\na\n", 0],
  ["sed 1d -n -- n", "", 0],
  ["sed '' nonl", "a\nb", 0],
  ["sed -E 's/(1)/\\1\\1/;ta;s/$/ no/;:a' n", "11\n2 no\n3 no\n4 no\n5 no\n", 0],
  ["sed 'a\\' n", "1\n2\n3\n4\n5\n", 0],
  ["sed '$s/5/x\\\ny/' n", "1\n2\n3\n4\nx\ny\n", 0],
  ["sed '1i\\\nx\\\ny' n", "x\ny\n1\n2\n3\n4\n5\n", 0],
  ["sed '1i\\   \\\nfoo' o1", "   \nfoo\n1\n", 0],
  ["sed 'a\nb' o1", "1\n\n", 0],
];

/** Inputs with a message on standard error; the usage text after it is left out. */
const ERRORS: readonly (readonly [input: string, err: string, out: string, status: number])[] = [
  ["sed -n 's/a/b' n", "sed: -e expression #1, char 5: unterminated `s' command\n", "", 1],
  ["sed -n 'k' n", "sed: -e expression #1, char 1: unknown command: `k'\n", "", 1],
  ["sed -n '3' n", "sed: -e expression #1, char 1: missing command\n", "", 1],
  ["sed -n 'pp' n", "sed: -e expression #1, char 2: extra characters after command\n", "", 1],
  ["sed -n '3,p' n", "sed: -e expression #1, char 3: unexpected `,'\n", "", 1],
  ["sed -n '0p' n", "sed: -e expression #1, char 2: invalid usage of line address 0\n", "", 1],
  ["sed -n '0,3p' n", "sed: -e expression #1, char 4: invalid usage of line address 0\n", "", 1],
  ["sed -n '1!!p' n", "sed: -e expression #1, char 3: multiple `!'s\n", "", 1],
  ["sed -n '{p' n", "sed: -e expression #1, char 0: unmatched `{'\n", "", 1],
  ["sed -n 'p}' n", "sed: -e expression #1, char 2: unexpected `}'\n", "", 1],
  ["sed -n '1}' n", "sed: -e expression #1, char 2: unexpected `}'\n", "", 1],
  ["sed -n ':' n", 'sed: -e expression #1, char 1: ":" lacks a label\n', "", 1],
  ["sed -n '1,2=x' n", "sed: -e expression #1, char 5: extra characters after command\n", "", 1],
  ["sed -n 's/a/b/k' n", "sed: -e expression #1, char 7: unknown option to `s'\n", "", 1],
  [
    "sed -n 's/a/b/pp' n",
    "sed: -e expression #1, char 8: multiple `p' options to `s' command\n",
    "",
    1,
  ],
  [
    "sed -n 's/a/b/gg' n",
    "sed: -e expression #1, char 8: multiple `g' options to `s' command\n",
    "",
    1,
  ],
  [
    "sed -n 's/a/b/0' n",
    "sed: -e expression #1, char 7: number option to `s' command may not be zero\n",
    "",
    1,
  ],
  [
    "sed -n 's/a/b/2 3' n",
    "sed: -e expression #1, char 9: multiple number options to `s' command\n",
    "",
    1,
  ],
  [
    "sed -n 'y/ab/c/' n",
    "sed: -e expression #1, char 7: strings for `y' command are different lengths\n",
    "",
    1,
  ],
  ["sed -n 'y/a/' n", "sed: -e expression #1, char 4: unterminated `y' command\n", "", 1],
  [
    "sed -n 's/a/\\1/' n",
    "sed: -e expression #1, char 7: invalid reference \\1 on `s' command's RHS\n",
    "",
    1,
  ],
  ["sed -n 's/\\(/x/' n", "sed: -e expression #1, char 7: Unmatched ( or \\(\n", "", 1],
  ["sed -n 's/a\\)/x/' n", "sed: -e expression #1, char 8: Unmatched ) or \\)\n", "", 1],
  ["sed -n 'a' n", "sed: -e expression #1, char 1: expected \\ after `a', `c' or `i'\n", "", 1],
  ["sed -n '/x' n", "sed: -e expression #1, char 2: unterminated address regex\n", "", 1],
  ["sed -n 'ba' n", "sed: can't find label for jump to `a'\n", "", 4],
  ["sed -n 's//x/' n", "sed: -e expression #1, char 0: no previous regular expression\n", "", 1],
  ["sed -n '//p' n", "sed: -e expression #1, char 0: no previous regular expression\n", "", 1],
  ["sed -n 's/[/x/' n", "sed: -e expression #1, char 6: unterminated `s' command\n", "", 1],
  ["sed -n 'r' n", "sed: -e expression #1, char 1: missing filename in r/R/w/W commands\n", "", 1],
  ["sed -n 'w' n", "sed: -e expression #1, char 1: missing filename in r/R/w/W commands\n", "", 1],
  ["sed -n '1:a' n", "sed: -e expression #1, char 2: : doesn't want any addresses\n", "", 1],
  ["sed -n '1,2q' n", "sed: -e expression #1, char 4: command only uses one address\n", "", 1],
  ["sed -n 's/a\\{2/x/' n", "sed: -e expression #1, char 9: Unmatched \\{\n", "", 1],
  ["sed -n '1#x' n", "sed: -e expression #1, char 2: comments don't accept any addresses\n", "", 1],
  [
    "sed -n '~2p' n",
    "sed: -e expression #1, char 2: invalid usage of +N or ~N as first address\n",
    "",
    1,
  ],
  ["sed -n '$!{$!N' n", "sed: -e expression #1, char 0: unmatched `{'\n", "", 1],
  ["sed -n 'q5x' n", "sed: -e expression #1, char 3: extra characters after command\n", "", 1],
  [
    "sed -n 's/a/b/w' n",
    "sed: -e expression #1, char 7: missing filename in r/R/w/W commands\n",
    "",
    1,
  ],
  ["sed -n '}' n", "sed: -e expression #1, char 1: unexpected `}'\n", "", 1],
  ["sed -n ',2p' n", "sed: -e expression #1, char 1: unknown command: `,'\n", "", 1],
  [
    "sed -n '+1p' n",
    "sed: -e expression #1, char 2: invalid usage of +N or ~N as first address\n",
    "",
    1,
  ],
  [
    "sed -n 's/[:space:]/x/' n",
    "sed: character class syntax is [[:space:]], not [:space:]\n",
    "",
    4,
  ],
  ["sed -n 'c' n", "sed: -e expression #1, char 1: expected \\ after `a', `c' or `i'\n", "", 1],
  ["sed -n '1i' n", "sed: -e expression #1, char 2: expected \\ after `a', `c' or `i'\n", "", 1],
  ["sed -n 'l 5 x' n", "sed: -e expression #1, char 5: extra characters after command\n", "", 1],
  ["sed -n '2{p}p' n", "sed: -e expression #1, char 5: extra characters after command\n", "", 1],
  ["sed -n 't x' n", "sed: can't find label for jump to `x'\n", "", 4],
  ["sed -n 's/\\' n", "sed: -e expression #1, char 3: unterminated `s' command\n", "", 1],
  ["sed -n '1M' n", "sed: -e expression #1, char 2: unknown command: `M'\n", "", 1],
  ["sed -n 'v 9.0' n", "sed: -e expression #1, char 5: expected newer version of sed\n", "", 1],
  ["sed -n '1,3p;5' n", "sed: -e expression #1, char 6: missing command\n", "", 1],
  ["sed -n '/a/,p' n", "sed: -e expression #1, char 5: unexpected `,'\n", "", 1],
  ["sed -n '/a/K' n", "sed: -e expression #1, char 4: unknown command: `K'\n", "", 1],
  ["sed -n 'p;p k' n", "sed: -e expression #1, char 5: extra characters after command\n", "", 1],
  ["sed -n 's/ä/k/;k' n", "sed: -e expression #1, char 9: unknown command: `k'\n", "", 1],
  [
    "sed -n 's/[[:foo:]]/X/' n",
    "sed: -e expression #1, char 14: Invalid character class name\n",
    "",
    1,
  ],
  ["sed -n 's/[b-a]/X/' n", "sed: -e expression #1, char 10: Invalid range end\n", "", 1],
  ["sed -n 's/\\1/X/' n", "sed: -e expression #1, char 7: Invalid back reference\n", "", 1],
  [
    "sed -n 's/[[.xx.]]/X/' n",
    "sed: -e expression #1, char 13: Invalid collation character\n",
    "",
    1,
  ],
  [
    "sed -n 's/x\\{1a\\}/X/' n",
    "sed: -e expression #1, char 12: Invalid content of \\{\\}\n",
    "",
    1,
  ],
  [
    "sed -n 's/\\(a\\)\\(b\\)/\\3/' n",
    "sed: -e expression #1, char 16: invalid reference \\3 on `s' command's RHS\n",
    "",
    1,
  ],
  [
    "sed -n 's/[(]/\\1/' n",
    "sed: -e expression #1, char 9: invalid reference \\1 on `s' command's RHS\n",
    "",
    1,
  ],
  ["sed -n 'i   ' n", "sed: -e expression #1, char 4: expected \\ after `a', `c' or `i'\n", "", 1],
  [
    "sed -E 's/*a/x/' n",
    "sed: -e expression #1, char 7: Invalid preceding regular expression\n",
    "",
    1,
  ],
  ["sed -E 's/)/x/' n", "sed: -e expression #1, char 6: Unmatched ) or \\)\n", "", 1],
  ["sed -E 's/a{2,1}/x/' n", "sed: -e expression #1, char 11: Invalid content of \\{\\}\n", "", 1],
  [
    "sed -E 's/{2}/x/' n",
    "sed: -e expression #1, char 8: Invalid preceding regular expression\n",
    "",
    1,
  ],
  [
    "sed -E 's/a|*b/x/' n",
    "sed: -e expression #1, char 9: Invalid preceding regular expression\n",
    "",
    1,
  ],
  ["sed -E 's/a{x/b/' n", "sed: -e expression #1, char 8: Unmatched \\{\n", "", 1],
  ["sed -E 's/a{/b/' n", "sed: -e expression #1, char 7: Unmatched \\{\n", "", 1],
  ["sed -E 's/a{1/b/' n", "sed: -e expression #1, char 8: Unmatched \\{\n", "", 1],
  [
    "sed -E 's/^*a/b/' n",
    "sed: -e expression #1, char 8: Invalid preceding regular expression\n",
    "",
    1,
  ],
  ["sed -E 's/(a/b/' n", "sed: -e expression #1, char 7: Unmatched ( or \\(\n", "", 1],
  ["sed -E 's/a\\/b/' n", "sed: -e expression #1, char 7: unterminated `s' command\n", "", 1],
  [
    "sed -E 's/{/b/' n",
    "sed: -e expression #1, char 6: Invalid preceding regular expression\n",
    "",
    1,
  ],
  ["sed -E 's/x{1a}/b/' n", "sed: -e expression #1, char 10: Invalid content of \\{\\}\n", "", 1],
  [
    "sed -E 's/|{1}/b/' n",
    "sed: -e expression #1, char 9: Invalid preceding regular expression\n",
    "",
    1,
  ],
  [
    "sed -E 's/+/b/' n",
    "sed: -e expression #1, char 6: Invalid preceding regular expression\n",
    "",
    1,
  ],
  [
    "sed -E 's/[(](x)/\\2/' n",
    "sed: -e expression #1, char 12: invalid reference \\2 on `s' command's RHS\n",
    "",
    1,
  ],
  ["sed p d", "sed: read error on d: Is a directory\n", "", 4],
  [
    "sed p nofile n",
    "sed: can't read nofile: No such file or directory\n",
    "1\n1\n2\n2\n3\n3\n4\n4\n5\n5\n",
    2,
  ],
  ["sed -i p nofile", "sed: can't read nofile: No such file or directory\n", "", 2],
  ["sed -i p d", "sed: couldn't edit d: not a regular file\n", "", 4],
  ["sed -f nofile", "sed: couldn't open file nofile: No such file or directory\n", "", 4],
  ["sed ':a }' nonl", "sed: -e expression #1, char 4: unexpected `}'\n", "", 1],
  [
    "sed '1W out2;2w out2' n; cat out2",
    "cat: out2: No such file or directory\n",
    "1\n2\n3\n4\n5\n",
    1,
  ],
  ["sed p < d", "sed: read error on stdin: Is a directory\n", "", 4],
  ["sed -f s.sed n", "sed: file s.sed line 1: unknown command: `k'\n", "", 1],
  ["sed -f s3.sed n", "sed: file s3.sed line 2: unmatched `{'\n", "", 1],
  ["sed '1{a foo' -e '}' o1", "sed: -e expression #1, char 1: unexpected `}'\n", "", 1],
  ["sed i o1", "sed: -e expression #1, char 1: expected \\ after `a', `c' or `i'\n", "", 1],
  ["sed '1w d' o1", "sed: couldn't open file d: Is a directory\n", "", 4],
  ["sed 'r d' o1", "sed: read error on d: Is a directory\n", "1\n", 4],
  ["sed -n '$p' o1 nofile", "sed: can't read nofile: No such file or directory\n", "1\n", 2],
  ["sed -n -e p -e k o1", "sed: -e expression #2, char 1: unknown command: `k'\n", "", 1],
];

function withoutUsage(err: string): string {
  return err.replace(/Usage: [^]*/u, "");
}

/** The node at `path` in the world after an input. */
function nodeAfter({ world }: ShellOutcome, path: string) {
  const host = findHost(world, "ws01");
  return host && nodeAtCanonicalPath(host.root, splitPath(path).components);
}

describe("scripts", () => {
  test.each(OUTPUT)("%s", (input, out, status) => {
    expect(run(input)).toMatchObject({ out, err: "", status, notice: undefined });
  });

  test.each(ERRORS)("%s fails", (input, err, out, status) => {
    const outcome = run(input);
    expect({ ...outcome, err: withoutUsage(outcome.err) }).toMatchObject({ out, err, status });
  });
});

describe("options", () => {
  test("without a script, sed writes its usage", () => {
    const { err, status } = run("sed");
    expect(err).toMatch(/^Usage: sed \[OPTION\]\.\.\. \{script-only-if-no-other-script\}/u);
    expect(err).toMatch(/General help using GNU software: <.*>\.\n$/u);
    expect(status).toBe(1);
  });

  test("an unknown option and a missing argument are usage errors", () => {
    expect(run("sed --nix p n").err).toMatch(/^sed: unrecognized option '--nix'\nUsage: sed /u);
    expect(run("sed -e").err).toMatch(/^sed: option requires an argument -- 'e'\nUsage: sed /u);
    expect(run("sed -e").status).toBe(1);
  });

  test.each([
    ["--debug", "sed --debug p n"],
    ["--posix", "sed --posix p n"],
    ["--sandbox", "sed --sandbox p n"],
    ["--version", "sed --version"],
    ["--help", "sed --help"],
    ["e", "sed '1e ls' n"],
    ["s///e", "sed 's/1/ls/e' n"],
  ])("%s is not simulated", (option, input) => {
    expect(run(input).notice).toEqual({ key: "option-not-simulated", option });
  });

  test("scripts come from standard input too", () => {
    expect(run("echo 1d | sed -f - o1 o2").out).toBe("2\n");
    expect(run("sed -f - o1 < d")).toMatchObject({
      err: "sed: read error on stdin: Is a directory\n",
      status: 4,
    });
    expect(run("sed -f d o1")).toMatchObject({
      err: "sed: read error on d: Is a directory\n",
      status: 4,
    });
  });
});

describe("input", () => {
  test("reading the terminal stops with a notice", () => {
    const notice = { key: "terminal-input-not-simulated" };
    expect(run("sed p").notice).toEqual(notice);
    expect(run("sed -f - n").notice).toEqual(notice);
  });

  test("a directory cannot be read", () => {
    expect(run("sed p < d")).toMatchObject({
      err: "sed: read error on stdin: Is a directory\n",
      status: 4,
    });
    expect(run("sed '1r d' o1").err).toBe("sed: read error on d: Is a directory\n");
  });

  test("a file without read permission is skipped", () => {
    expect(run("sed p secret o1")).toMatchObject({
      out: "1\n1\n",
      err: "sed: can't read secret: Permission denied\n",
      status: 2,
    });
  });

  test("sed works in a pipe", () => {
    expect(run("cat n | sed -n 2,3p | sed 's/$/!/'").out).toBe("2!\n3!\n");
  });
});

describe("limits", () => {
  test.each([
    ["echo a | sed ':a;ba'", "endless-command-not-simulated"],
    ["echo a | sed ':a;s/a/aa/;ta'", "endless-command-not-simulated"],
    ["echo a | sed ':a;p;ba'", "endless-command-not-simulated"],
    ["echo a | sed ':a;H;G;ba'", "large-output-not-simulated"],
  ])("%s does not hang the game", (input, key) => {
    expect(run(input).notice).toEqual({ key });
  });

  test("a pattern that is too large stops with a notice", () => {
    expect(run("echo a | sed -E 's/((a{1,200}){1,200}){1,200}/x/'").notice).toEqual({
      key: "complex-pattern-not-simulated",
    });
  });
});

describe("editing in place", () => {
  test("-i replaces the file and keeps its mode", () => {
    const outcome = run("sed -i s/a/b/ tool");
    expect(outcome).toMatchObject({ out: "", err: "", status: 0 });
    expect(nodeAfter(outcome, "/home/alice/tool")).toMatchObject({ content: "b\n", mode: 0o755 });
    expect(nodeAfter(outcome, "/home/alice")).not.toHaveProperty("entries.sedPENGUIN");
  });

  test("a suffix keeps a backup, also in another directory", () => {
    const outcome = run("sed -i.bak 1d n; sed -i'd/*.old' 1d o1");
    expect(nodeAfter(outcome, "/home/alice/n.bak")).toMatchObject({ content: "1\n2\n3\n4\n5\n" });
    expect(nodeAfter(outcome, "/home/alice/n")).toMatchObject({ content: "2\n3\n4\n5\n" });
    expect(nodeAfter(outcome, "/home/alice/d/o1.old")).toMatchObject({ content: "1\n" });
  });

  test("every file is edited on its own", () => {
    const outcome = run("sed -i '1s/^/x/;$s/$/y/' o1 n; cat o1 n");
    expect(outcome.out).toBe("x1y\nx1\n2\n3\n4\n5y\n");
  });

  test("w /dev/stdout writes to standard output, not to the file", () => {
    expect(run("sed -i 'w /dev/stdout' o1; cat o1").out).toBe("1\n1\n");
  });

  test("the directory must be writable", () => {
    expect(run("sed -i s/a/b/ closed/f").err).toMatch(
      /^sed: couldn't open temporary file closed\/sed\w+: Permission denied\n$/u,
    );
    expect(run("sed -i s/a/b/ closed/f").status).toBe(4);
  });

  test("a directory and a missing file cannot be edited", () => {
    expect(run("sed -i p d")).toMatchObject({
      err: "sed: couldn't edit d: not a regular file\n",
      status: 4,
    });
    expect(run("sed -i p nofile")).toMatchObject({
      err: "sed: can't read nofile: No such file or directory\n",
      status: 2,
    });
  });

  test("the new file belongs to the user, but not in a directory with the sticky bit", () => {
    const outcome = run("sed -i s/a/b/ /srv/open/bob-file");
    expect(nodeAfter(outcome, "/srv/open/bob-file")).toMatchObject({ content: "b\n", owner: 1000 });
    const sticky = run("sed -i s/a/b/ /srv/shared/root-file");
    expect(sticky.err).toMatch(/^sed: cannot rename .*: Operation not permitted\n$/u);
    expect(sticky.status).toBe(4);
    expect(nodeAfter(sticky, "/srv/shared/root-file")).toMatchObject({ content: "a\n" });
    expect(nodeAfter(sticky, "/srv/shared")).toHaveProperty("entries.size", 1);
  });

  test("root keeps the owner of the file", () => {
    const outcome = run("sed -i s/a/b/ /srv/open/bob-file", { user: "root" });
    expect(nodeAfter(outcome, "/srv/open/bob-file")).toMatchObject({ content: "b\n", owner: 1001 });
  });
});

describe("the command w", () => {
  test("writes lines to a file, which is empty without any", () => {
    const outcome = run("sed -n -e '/[24]/w even' -e '/x/w none' n; cat even none");
    expect(outcome.out).toBe("2\n4\n");
    expect(nodeAfter(outcome, "/home/alice/none")).toMatchObject({ content: "" });
  });

  test("writes to standard error", () => {
    expect(run("sed -n 'w /dev/stderr' o1").err).toBe("1\n");
  });

  test("a file that cannot be written ends sed", () => {
    expect(run("sed 'w closed/x' o1")).toMatchObject({
      err: "sed: couldn't open file closed/x: Permission denied\n",
      status: 4,
    });
    expect(run("sed 'w d' o1").err).toBe("sed: couldn't open file d: Is a directory\n");
  });
});
