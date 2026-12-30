mkdir -p docs src
touch a.txt b.txt docs/one.md src/main.c

echo a{b,c}d

echo {a,b}{1,2}

echo {1..5} {5..1} {a..e} {e..a}

echo {1..10..3} {10..1..3} {1..10..-3} {a..k..2}

echo {01..10} {1..010} {01..10..4} {-05..5..5} {1..3..0}

echo {-2..2} {+1..3} {1..1}

echo {a{b,c}} {a{b,c} {a,b}} {{a,b}

echo {a,b{c,d},e} {a,{b,c}}

echo {} {a} a{}b {a,} x{,} {,}

echo {a}b,c} {a}{b,c} {a..c}{1,2}

echo {1..a} {aa..c} {1..} {..3} {1...3} {1.5..3} {1..2..3..4}

echo {99999999999999999999..1} {1..3..x}

echo "{a,b}" '{a,b}' \{a,b} {a\,b} {a","b} {"a,b",c}

echo {"",a}x {"a b",c}

echo {*.txt,docs/*}

echo {a.txt,nofile}

x=1; echo {$x,b}/c ${x}{a,b} {${x},2}

echo {$(echo a b),c}

echo {~,/tmp} | tr ' ' '\n' | wc -l

echo ~{nouser1,nouser2}

y={a,b}; echo $y

export z={a,b}; echo $z

echo n={a,b}

mkdir -p p/{x,y}/{1,2}; find p | sort

cp a.txt{,.bak}; ls

echo hi > {a,b}; echo $?

for i in {1..3}; do echo $i; done

echo {a..c}.{txt,md}

cat <<< {a,b}

echo {{a,b},{c,d}}

echo {A..C}{x..z}

echo pre{one,two}post{3..4}

case ab in a{b,c}) echo yes ;; *) echo no ;; esac

echo $'a\tb' $'it\'s' $'\x41\102\u0043\U00000044' $'\e[0m' | cat -A

echo $'a\nb'

echo $'\a\b\f\v\r\\\"\?' | cat -A

echo $'\q\z\8' $'\cA' | cat -A

echo $'a\0b' x

echo $'\xc3\xa4' $'\u00e4'

echo "$'a\tb'" a$'b'c $''x

echo $'$HOME `date`'

echo $"hello $((1+1))"

echo $'unterminated

IFS=$'\n'; for l in $(printf 'a b\nc\n'); do echo "[$l]"; done

x=hello; echo ${#x} ${#nosuch} ${#}

x=größe; echo ${#x}

set -- a bb ccc; echo ${#3} ${#@} ${#*} ${#}

echo ${x:-default} ${x-default}

x=; echo "[${x:-default}]" "[${x-default}]"

x=1; echo ${x:-default} ${x-default} ${x:+other} ${x+other}

echo "[${x:+other}]" "[${x+other}]"

x=; echo "[${x:+other}]" "[${x+other}]"

echo ${x:=new} $x

x=; echo "[${x=new}]" "[$x]"

echo ${x:=a b}; echo "$x"

echo ${1:=a}; echo after

echo ${x:?}; echo after

echo ${x?}; echo after

x=; echo ${x:?is empty}; echo after

echo ${x:?is not set}; echo after

(echo ${x:?gone}); echo $?

x=1; echo ${x:?} ${x?}

for i in ${x:-a b c}; do echo "[$i]"; done

for i in "${x:-a b c}"; do echo "[$i]"; done

for i in ${x:-"a b" c}; do echo "[$i]"; done

for i in ${x:-'a  b'} "${x:-'a  b'}"; do echo "[$i]"; done

echo ${x:-$(echo sub)} ${x:-$((1+2))} ${x:-${y:-deep}} "${x:-"q u"}"

echo ${x:-~} | grep -c /

echo "${x:-~}" ${x:-\}} "${x:-\}}" "${x:-a\b\$}"

echo ${x:-*.txt} "${x:-*.txt}"

set --; echo "${1:-none}" "${@:-none}" "$#"

set -- a b; echo "${1:-none}" "${3:-none}" "${@:-none}"

f=archive.tar.gz; echo ${f%.gz} ${f%.*} ${f%%.*} ${f#*.} ${f##*.}

p=/usr/local/bin/tool; echo ${p##*/} ${p%/*} ${p#/} ${p#/usr} ${p%nosuch} ${p#x}

x=aXbXc; echo ${x#*X} ${x##*X} ${x%X*} ${x%%X*} ${x#?} ${x%?} ${x##*} "[${x%%*}]"

x='a*b*c'; echo "${x#*\*}" "${x#*"*"}" "${x%'*'*}"

x=abc123; echo ${x%%[0-9]*} ${x##[a-z]} ${x##*[a-z]} ${x%[!0-9]*}

x=foo; p='f*'; echo "[${x#$p}]" "[${x#"$p"}]" "[${x##$p}]"

set -- one.txt two.txt; echo ${@%.txt} "${@#*o}"

x='a b c'; echo ${x% *} "${x%% *}"

x=banana; echo ${x/a/o} ${x//a/o} ${x/#b/B} ${x/%a/A} ${x/#a/X} ${x/n*/N} ${x//an}

x=banana; echo ${x/a} ${x//a/} ${x//[an]/.} ${x/nosuch/y} "[${x//*/y}]" ${x//?/-}

x=a/b/c; echo ${x//\//-} ${x////-} "${x//\//:}" ${x/\/b/}

x='a b  c'; echo "${x// /_}" "${x/ /}" ${x// /, }

x=abc; echo "${x/b/[&]}" "${x/b/\&}" "${x/b/"&"}" ${x/b/&&}

x=abc; r='<&>'; echo "${x/b/$r}" "${x/b/"$r"}"

x=PATH:a:b; echo "${x//:/$'\n'}"

set -- aa ba; echo "${@/a/X}" ${*//a/X}

x=hello; echo ${x:1} ${x:1:3} ${x:0:1} ${x: -3} ${x: -3:2} ${x:1:-1} "[${x:9}]" "[${x:2:0}]"

x=hello; n=2; echo ${x:n} ${x:$n:1} ${x:n+1} ${x:(-2)} ${x:n>1?1:2:2}

x=hello; echo ${x:1:-9}; echo after

x=hello; echo "[${x: -9}]" "[${x:0:99}]" "[${x:5}]"

x=größe; echo ${x:2:2}

set -- a b c d; echo ${@:2} - ${@:2:2} - ${@: -1} - ${*:3} - "${@:4:1}"

x='hello World'; echo "${x^}" "${x^^}" "${x,}" "${x,,}"

x=HELLO; echo ${x,} ${x,,} ${x,,[HL]} ${x^^[a]}

x=straße; echo ${x^^}

x=banana; echo ${x^^a} ${x^b} ${x^a}

x=y; y=value; echo ${!x}

echo ${!nosuch}; echo after

echo ${}; echo after

echo ${a b}; echo after

echo "${x!}"; echo $?

echo ${x:-unterminated

x=5; echo ${x}${#x}"${x}y"

x=abc; cat << E
${x:-no} ${y:-a "b" 'c'} ${#x} ${x^^} ${x/b/_}
E

x=5; echo $((${#x}+${y:-3}))

x=abc; [ "${x#a}" = bc ] && echo same

for f in *.txt; do echo "${f%.txt}.md"; done

x="  a  b  "; echo ${x# } "${x# }"

x=a.b.c; IFS=.; echo ${x} ${x#a.} "${x#a.}"

x=abc; y=${x:1}${x:0:1}; echo $y

x='it'"'"'s'; echo "${x//\'/_}" ${x//\'/\"}

unset x; echo "${x:-$'a\tb'}" ${x:-$'a\tb'}

x=1; x=${x:+2}; echo $x; echo ${x:+$x$x}

greet() { echo "Hello ${1:-World}, you have $# argument(s)"; }; greet; greet Tux

x=hello; n=-9; echo ${x:1:$n}; echo after

x=hello; echo "[${x:}]"; echo after

echo "[${nosuch:0:-1}]"; x=; echo ${x:0:-1}; echo after

set -- a b; echo ${@:1:-1}; echo after

set -- a b c; echo "${!#}" ${!2}; x=1; echo ${!x}

x='a b'; echo ${!x}; echo after

x=; echo ${!x}; echo after

x=a.b.c; echo ${x//./\\} "${x//./\\}" '|' ${x/./\/}

mkdir -p q; export d=~/{a,b}; echo "$d" | grep -c '~'

echo x{a,b}=~ | grep -c '~'

echo {Z..a} | cat -A

touch log{1..12}; ls log{1..3} log*2; rm log{1..12}; ls

x=abab; echo ${x//ab/x} ${x//b*a/-} ${x/%b/} ${x/#ab}

echo ${##} ${#?} $#; x=5; echo ${x#5}.

x="one two"; set -- $x; echo ${1^} ${2^^} ${@^}

echo "${x:-$(echo "a  b")}" ${x:-$(echo "a  b")}

echo ${x:-`echo old`} ${x:-"}"} ${x:-'}'} "${x:-{a}}"

if [ -z "${1+x}" ]; then echo none; fi; echo ${1-unset}

while read -r line; do echo "${line%%=*} -> ${line#*=}"; done <<< $'a=1\nb=2=3'

x='*.txt'; echo ${x/txt/md} ${x} "${x}"

x=~/a/b; echo ${x#~/}

x='a\b'; echo "${x//\\/\/}" "${x//"\\"/-}"

x=abc; echo "${x:0:1}${x: -1}" ${x:${#x}-2}

f() { local n=${1:?name missing}; echo "$n"; }; f a; f; echo after

x=10; echo ${x:+$((x+1))} ${x:0:1}{a,b}

for f in a.txt b.txt; do cp "$f" "${f%.*}_$(echo old).${f##*.}"; done; ls *old*

echo "${x:=5}"; echo $((x+1)); echo ${x:=6}

y='p q'; export z={$y,b}; echo "$z"

y='p q'; export k{1,2}=$y; echo "$k1|$k2"

echo a"b ${}"c; echo after

echo a"b"${x.y}'c'; echo after

cat << E
one ${} two
E

echo "${x:-${y z}}"; echo after

alias l={a,b}; alias l

set -- {a..c}; echo $# "$2"

echo \{1..3} {1..3\} {1,2\,3}

echo ${x:-{a,b}} {${x:-1,2},3}

x=abc; echo ${x/#/pre-} ${x/%/-post} "[${x//}]" "[${x/}]"

set --; echo "[${@/#/x}]" "[${*:1}]" ${1+"$@"} end

set -- "a b" c; for i in "${@:-none}" "${@/ /_}"; do echo "[$i]"; done

set -- "a b" c; IFS=-; echo "${*}" "${*#a}" ${*}; echo "${*:1:2}"

y='p q'; export z={b,$y}; echo "$z"

echo "${x:-a"

echo "${x:-"a b}"}" "${x:-"}"}"
