printf 'one\ntwo\n' > lines
mkdir docs

nosuchcommand

echo $((1/0)); echo after

if true; then echo yes; fi; echo $?

for i in a b c; do echo $i; done | wc -l

echo "unterminated

echo a; ) echo b

cd nodir; echo $?

cat < nofile; echo $?

f() { echo "$1-$#"; return 3; }; f x y; echo $?

type f nosuch cd

echo ${undefined}x; echo "$@"; echo $0

local x=1

return 1; echo x

x=5; readonly x; x=6; echo $x

while read -r line; do echo "<$line>"; done < lines

case abc in a*) echo A;; *) echo B;; esac

echo $(( 010 + 0x10 )) $((2**10))

echo $((08))

unset 1a

export 1a=3

[ 1 -eq a ]; echo $?

[ a = ]; echo $?

[ 1 2 ]; echo $?

test -d docs && echo dir

./lines

docs

./docs

echo hi > docs

shift 5; echo $?

exit abc

exit 300; echo x

exit 3 4; echo $?

false || echo or; true && echo and; ! true; echo $?

echo a b   c "d  e"

echo 'single $HOME' "double $((1+1))"

echo "a\$b\"c\\d\e"

x='a  b'; echo $x "$x"

x=5; echo ${x} ${#x} "${x}y"

echo $(echo nested $(echo deep))

echo `echo old`

echo "$(printf 'a\n\n\n')|"

(exit 4); echo $?

{ echo a; echo b; } | tac

(cd docs; pwd); pwd

nosuch | cat; echo $?

false | true; echo $?

echo err >&2

echo x 2>&1 >/dev/null

ls nofile 2>/dev/null; echo $?

ls nofile 2>&1 | wc -l

ls nofile docs >out 2>&1; cat out

echo a > f; echo b >> f; cat < f

> newfile; ls newfile

echo x > nodir/f

echo x > ''

cat <<< "here $((2*3))"

cat << E
a $((1+2)) `echo b`
	tab \$x
E

cat << 'E'
a $x `echo b` \n
E

cat <<- E
	one
	two
	E

x=1; (x=2; echo $x); echo $x

x=1; f() { local x=2; y=3; echo $x; }; f; echo $x $y

f() { echo $#; }; f "a b" c; f; f ""

f() { shift; echo "$1" "$*" "$@"; }; f 1 2 3

f() { for a; do echo "[$a]"; done; }; f "a b" c

while true; do echo once; break; done

for i in 1 2 3; do [ $i = 2 ] && continue; echo $i; done

i=0; until [ $i -ge 3 ]; do echo $i; i=$((i+1)); done

for ((i=0; i<3; i++)); do echo $i; done

if [ -f lines ]; then echo file; elif [ -d lines ]; then echo dir; else echo none; fi

if false; then echo x; fi; echo $?

case x in a|x) echo ax;; esac

case "a b" in "a b") echo quoted;; esac

case abc in [xyz]*) echo no;; ???) echo three;; esac

[ -z "" ] && echo empty

[ -n "" ] || echo notempty

[ -e nofile ]; echo $?

[ abc \< abd ]; echo $?

[ 1 -lt 2 -a 2 -lt 3 ]; echo $?

[ ! -f nofile ]; echo $?

[ a = b

[ -x ]; echo $?

[ 1 -foo 2 ]; echo $?

[ ( a ) ]

test; echo $?

test a b; echo $?

[ a b c d ]; echo $?

((3 > 2)) && echo yes; ((0)); echo $?

echo $((7/2)) $((7%3)) $((-7/2)) $((1<<4)) $((5&3)) $((5|3)) $((5^3)) $((~5))

echo $((3>2 ? 10 : 20)) $((!0)) $((1,2))

x=5; echo $((x++)) $x $((++x)) $((x+=3)) $((x*2))

echo $((1+))

echo $((a b))

echo $((2 ** -1))

echo $((0x1G))

echo $((3 = 4))

echo $((1.5 + 1))

echo $((9999999999999999999))

let x=3+4; echo $x

let 'x = 3 *'; echo $?

let 0; echo $?

let

export X=1; bash -c 'echo $X'

Y=1; bash -c 'echo [$Y]'

Z=3 bash -c 'echo $Z'; echo [$Z]

bash -c 'echo $0 $1' name arg

bash -c 'exit 7'; echo $?

bash nofile; echo $?

bash -c

sh -c 'echo $((1+1))'

echo 'echo script $1' > s.sh; bash s.sh x

echo 'echo script $1' > s.sh; chmod +x s.sh; ./s.sh x

echo 'x=changed' > s.sh; source s.sh; echo $x

source nofile

source

. ./lines

eval 'echo eval; x=2'; echo $x

eval 'echo "'

eval 'if'

unset x; echo "[$x]"

x=1; unset x; echo "[$x]"

unset nosuch; echo $?

unset -f nosuch; echo $?

f() { :; }; unset f; f

unset -q x

export -q

export 'a b=c'

export a-b=1

a-b=1

1a=1

alias ll='ls -l'; alias ll; alias

alias nosuch

unalias nosuch

unalias

pushd docs; popd; popd

dirs

pushd

pushd nofile

pushd +5

read x <<< 'a b c'; echo "$x"

read a b <<< 'one two three'; echo "$b"

read -r x <<< 'a\b'; echo "$x"

read x <<< 'a\b'; echo "$x"

IFS=: read a b c <<< 'x:y:z'; echo $b

read x < /dev/null; echo $?

read -q x

read 1x <<< a

printf 'a b\n' | while read x y; do echo "$y $x"; done

IFS=,; x=a,b,c; echo $x; echo "$x"

set -- a b c; echo $# $2; shift; echo $1

set -- "a b" c; for x in "$@"; do echo "$x"; done; for x in $*; do echo "$x"; done

set -q

shift x

shift 1 2

break

continue 2

for i in 1; do break x; done; echo after

for i in 1; do break 0; done; echo after

for i in 1 2; do for j in 1 2; do break 2; done; done; echo $i $j

f() { return 300; }; f; echo $?

f() { return x; }; f; echo $?

f() { return 1 2; }; f; echo $?

f() { echo in f; }; f > out; cat out

f() { echo a; }; type f

f() { if true; then echo a; else echo b; fi; for i in 1 2; do echo $i; done; }; type f

f() { while read x; do case $x in a) echo 1 ;; *) echo 2 ;; esac; done < lines; }; type f

f() { ls | grep a && echo x || echo y; ( cd docs; ls ) > /dev/null 2>&1; }; type f

f() (echo sub); type f; f

function g { echo g; }; type g; g

f() { cat << E
text
E
}; type f

f() { local a=1 b="x y"; echo $a "${b}" $((a+1)) $(ls); }; type f

f() { until false; do break; done; ! true; [ -f x ] && return; }; type f

f() { for ((i=0;i<3;i++)); do echo; done; ((i++)); }; type f

umask; umask 077; umask; umask -S

umask 999

umask foo

umask u=rwx,g=rx,o=; umask

kill

kill -l 9

kill -l TERM

kill -l foo

kill abc

kill -FOO 1

wait; echo $?

true; echo $? ; false; echo $?

:; echo $?

builtin nosuch

builtin echo x

command nosuch

command

command -p echo x

cd() { echo mine; }; cd; builtin cd docs; pwd

echo ~ ~/x ~nosuch

echo "~" ~+ ~-

echo a{b,c}d

echo $'a\tb\'c\x41'

echo a#b #comment

echo a \
b

echo a; ; echo b

;

&& echo x

| cat

echo a | | cat

echo a ||

if true; echo x; fi

if true; then

for i in 1 2; echo $i; done

for 1x in a; do echo; done

for i in a b do echo; done

while; do echo; done

while true; done

case x in a) echo

esac

then

fi

done

}

{ echo a }

( echo a

echo )

f( { echo; }

f() echo x

function

echo $(

echo $(echo a

echo `echo a

echo ${

echo ${x

echo "a $(echo ")") b"

echo 'abc

cat <<

cat <<E
never ends

echo a >

echo a > > b

echo a >& nofile; cat nofile

echo a >&5

echo < nofile

echo a <

!

! ; echo x

a=1 b=2; echo $a$b

a=1 b=$a; echo $b

a=$(false); echo $?

a=x; a+=y; echo $a

x="a b"; [ $x = y ]; echo $?

x=; [ $x = y ]; echo $?

x=lines; [ -f $x -a -r $x ] && echo ok

declare -i n=3+4; echo $n

declare -r c=1; c=2; echo x

declare -p nosuch

x=1; declare -p x

export x=1; declare -p x

declare -a a=(1 2)

declare -q

time true > /dev/null

times > /dev/null

exec echo replaced; echo never

trap 'echo bye' EXIT

getopts a x

jobs

hash

ulimit -q

enable nosuch

logout

history

fc

bind

test -t 0; echo $?

test -v HOME; echo $?

test lines -nt nofile; echo $?

test lines -ef ./lines; echo $?

sleep x

sleep

sleep -1

true --foo; echo $?

false x; echo $?

yes | head -n 2

env X=1 bash -c 'echo $X'

env nosuch; echo $?

env -i bash -c 'echo [$HOME]'

env -u HOME bash -c 'echo [$HOME]'

env -q

printenv HOME

printenv NOSUCH; echo $?

date -d nonsense

date +%Y-%m-%d -d 2026-01-05

date -d '2026-01-05 13:14:15' '+%A %d. %B %Y, %H:%M:%S %j %U %V %y %e %I %p %%'

date -d @0 -u

date -d '2026-01-31 +1 month' +%F

date -d '2026-03-01 -1 day' +%F

date -u -d 2026-07-04 -R

date -u -d 2026-07-04 -I

date --foo

date foo

date -d '2026-13-01'

nproc --foo

id nosuch

id -z

id --foo

whoami x

hostname --foo

uname -z

tty; echo $?

bc <<< '1+2'

nice nosuch; echo $?

cat << A << B
one
A
two
B

cat << A - << B; echo after
one
A
two

cat << A; cat << B
one
A
two
B

cat << E | tr a-z A-Z
piped
E

if true; then cat << E; fi
inside
E

cat << "a b"
$HOME
a b

for 1x in a b; do echo; done; echo after

for x in a b; do echo $x; done > out; cat out

while read x; do echo "[$x]"; done << E
1
2
E

echo a=(1)

! true && echo no; echo $?

! ! false; echo $?

! [ a = b ] && echo differs

x=$(! true); echo $?

shift -1; echo $?

set -- a b c; shift 2; echo $*

chown :nosuch lines

echo first
cat << E
one

echo 'a
b' ; cat << E
one

readonly x=5; x=6; echo same line

readonly x=5
y=2 x=6 z=3
echo "$? $x $y [$z]"

readonly x=5; readonly x=6 y=1 1c z=2; echo $? $x $y $z

readonly x=5 e; unset x; echo $?; unset -v e; echo $? $x

readonly x=5; export x=7; declare -p x; declare +x x; declare -p x

readonly x=5; x=7 y=2 env | grep '^[xy]='; x=7 true; echo $?

readonly x=5; for x in a b; do echo $x; done; echo $?; for x in; do :; done; echo $?

readonly x=5; read x <<< foo; echo $? $x; read -N 2 a x <<< foo; echo $? $a

readonly x=5; printf -v x hi; echo $? $x

readonly x=5; let y=2 x=3 z=4; echo $? $y [$z]; let "0 && (x=1)"; echo $?

readonly x=5; echo $((x=3)); echo same line

readonly x=5; ((x++)); echo $?; for ((x=1;x<3;x++)); do echo no; done; echo $?

readonly x; echo "[$x] ${x-unset}"; echo ${x:=3}; echo same line
echo "$? [$x]"

readonly x=5 y; declare -p x y; readonly | grep ' [xy]'; readonly -p | grep ' [xy]'

readonly 1x; echo $?; readonly -p x=3; echo $x; x=4

declare -r c=1; declare -rx d=2; declare -p c d; declare -r | grep ' [cd]='; declare -x | grep ' [cd]='

declare -r c=1; declare c=2; echo $?; declare +r c; echo $?; declare -r c; echo $?; declare +rx c; echo $?

declare +r b=1; echo $? $b; declare -r +x b; declare -p b

readonly x=5; f() { local x=3; echo $? $x; local x; echo $?; declare x=1; echo $?; }; f

f() { local -r x=1; local x=2; echo $? $x; local x; echo $?; g; echo $x; }; g() { local x=2; echo $? $x; }; f; x=3; echo $x

f() { readonly q=1; local r=1; readonly r; r=2; }; f; echo same line

f() { readonly q=1; }; f; echo $q; q=2

f() { local a=1 b; local -r c=3; local -x d=4; local; echo; local -r; echo; local -p a b HOME; echo $?; }; f

readonly x=5; bash -c 'x=2; echo $x'; (x=6; echo in); echo $?

readonly x=5; b=$(x=2; echo in); echo $? "[$b]"; eval 'x=2; echo in'; echo $?

readonly x=5; f() { x=2; echo in; }; f || echo no; echo same line

readonly x=5; if x=2; then echo yes; fi; echo same line

readonly PWD; cd /; echo $? $(pwd); cd /; echo $?

readonly x=5; f() { echo $x; }; x=2 f; x=2 eval 'echo $x'

type readonly; readonly -z; echo $?
