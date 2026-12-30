mkdir -p logs/old
printf 'Mon error disk full\nTue ok\nWed ERROR net down\nThu warning: 90%% used\nFri ok ok\n' > app.log
printf 'error one\nfine\n' > logs/a.log
printf 'nothing\n' > logs/b.log
printf 'old error\n' > logs/old/c.log
printf 'a.b\naxb\na+b\n(a)\n[x]\nab\naab\n' > specials
printf 'text\0binary error\n' > blob

grep error app.log

grep -i error app.log

grep -v ok app.log

grep -c ok app.log

grep -n ok app.log

grep -o ok app.log

grep -on ok app.log

grep -w ok app.log

grep -x 'Tue ok' app.log

grep -r error logs | sort

grep -rl error logs | sort

grep -rL error logs

grep -rc error logs | sort

grep -h error logs/a.log app.log

grep -H error app.log

grep error logs

grep error app.log nofile; echo $?

grep -s error nofile; echo $?

grep -q error app.log; echo $?

grep nomatch app.log; echo $?

grep -E 'error|warning' app.log

grep 'error\|warning' app.log

grep -e error -e warning app.log

grep -F a.b specials

grep a.b specials

grep 'a\.b' specials

grep -E 'a+b' specials

grep 'a\+b' specials

grep 'a+b' specials

grep -F '[x]' specials

grep '[x' specials

grep -E '(a' specials

grep '\(a' specials

grep -E 'a{1,2}b' specials

grep -E 'a{2}' specials

grep -E '^a' specials

grep 'b$' specials

grep '^$' specials; echo $?

grep '[[:digit:]]' app.log

grep '[:digit:]' app.log

grep '[[:foo:]]' app.log

grep -A1 Tue app.log

grep -B1 Tue app.log

grep -C1 Wed app.log

grep -A1 -n 'Mon\|Thu' app.log

grep -m1 ok app.log

grep error blob

grep -a error blob | tr '\0' '@'

grep -c error blob

grep

grep -E

grep error

grep --foo x app.log

grep -Z x

grep -A x ok app.log

grep -m x ok app.log

grep '\bok\b' app.log

grep '\<o' app.log

grep '\w\w\w\w\w\w' app.log

grep '\d' app.log

grep -E '(o)k \1' app.log

grep -E 'a**b' specials

grep '*a' specials

grep -E '*a' specials

grep -f /dev/null app.log

grep '' app.log

grep --color=always ok app.log

grep --include='*.log' -r error . | sort

grep -r --exclude-dir=old error . | sort

grep -b ok app.log

grep -T ok app.log

grep -nH --null ok app.log | tr '\0' '@'

grep -E 'x{1' specials

grep 'a\{1' specials

grep -E ')' specials

grep '\)' specials

grep 'x\' specials

grep -P '\d+%' app.log

echo stdin | grep -H stdin

egrep 'ok|down' app.log

fgrep 'a.b' specials

grep -E 'a)' specials

grep -E ')*' specials

grep -E '(a))' specials

grep -E '()' specials | head -n 2

grep -E 'x|)' specials

sed -E 's/)/x/' specials

find . -regextype posix-extended -regex '.*)'

grep -o 'o*' app.log

grep -ob ok app.log

grep -oi 'e[a-z]*' app.log

grep -o -e error -e 'err' -e 'disk full' app.log

grep -ow 'ok' app.log

grep -ov ok app.log; echo $?

grep -oc ok app.log

grep -o '^.' app.log

grep -oE '[0-9]+%|[a-z]+$' app.log

grep -oH ok app.log

grep -ro error logs | sort

echo 'größe ok größe' | grep -ob größe

echo aaa | grep -o ^a

grep -on -A1 error app.log

grep -o -C1 -e Mon -e Fri app.log

grep -A1 ok app.log

grep -A 0 ok app.log

grep -B 0 -n ok app.log

grep -B1 ok app.log

grep -1 Wed app.log

grep -12 Wed app.log

grep -1 -2 Fri app.log

grep -1 -B0 Wed app.log

grep -B0 -C1 Wed app.log

grep -C1 -C0 Wed app.log

grep -n -C1 -v ok app.log

grep -A1 -H Mon app.log

grep -A1 error app.log logs/a.log

grep -hA1 error app.log logs/a.log

grep -c -A1 ok app.log

grep -l -A1 ok app.log

grep -q -A1 ok app.log; echo $?

grep -A1 --group-separator='##' -e Mon -e Fri app.log

grep -A1 --no-group-separator -e Mon -e Fri app.log

grep -A1 -e Mon -e Fri app.log

grep -A -1 ok app.log

grep -C '' ok app.log

grep -A 1k ok app.log

grep -A 99999999999999999999 Fri app.log

grep -A

grep -m 2 '' app.log

grep -m1 -c ok app.log

grep -m0 ok app.log; echo $?

grep -m0 -L ok app.log; echo $?

grep -m0 -c ok app.log; echo $?

grep -m-1 ok app.log

grep -m1 -A1 ok app.log

grep -m1 -A3 ok app.log

grep -m1 -B1 -n ok app.log

grep -m1 -v ok app.log

grep -m1 -A2 -v ok app.log

grep -m1 error app.log logs/a.log

grep -m 1k ok app.log

grep -m '' ok app.log

grep -m1 -m3 ok app.log

grep -m2 -m1 ok app.log

grep -c '' blob

grep -ac '' blob

grep -I error blob; echo $?

grep -l error blob

grep -vc text blob

grep -v text blob

grep -o error blob

grep -A1 text blob

grep --binary-files=text error blob | tr '\0' '@'

grep --binary-files=without-match error blob; echo $?

grep --binary-files=binary error blob

grep --binary-files=foo error blob

grep -L -I error blob; echo $?

grep -r --include='*.log' error . | sort

grep -r --include='a*' --include='c*' error . | sort

grep -r --exclude='a*' error logs | sort

grep -r --exclude='*.log' error . | sort

grep -r --include='*.log' --exclude='a.log' error . | sort

grep -r --exclude='a.log' --include='*.log' error . | sort

grep -r --include=a.log error logs | sort

grep -r --include='logs/*' error logs | sort

grep -r --exclude-dir=logs error . | sort

grep -r --exclude-dir=old/ error logs | sort

grep -r --exclude-dir='o*' error logs | sort

grep -r --exclude-dir=logs error logs | sort

grep -r --exclude-dir=logs/old error logs | sort

grep -r --exclude-dir=. error . | sort

grep -r --exclude-dir=. error | sort

grep -r --exclude-dir=old error | sort

grep --include='*.txt' ok app.log; echo $?

grep --exclude='*.log' ok app.log; echo $?

grep --exclude=app.log ok ./app.log; echo $?

grep --exclude='x*' ok app.log; echo $?

grep --exclude=nofile ok nofile

grep --exclude='*.txt' ok < app.log

printf 'error\nwarn\n' > pats; grep -f pats app.log

printf 'error\n\n' > pats; grep -c -f pats app.log

printf 'error' > pats; grep -f pats -e Tue app.log

grep -f nofile app.log

grep -f logs app.log

printf 'Mon\n' | grep -f - app.log

grep -vf /dev/null app.log

grep -xvf /dev/null app.log

grep -c -f /dev/null app.log

printf 'b\n' > one; printf 'a\nb\nc\n' > two; grep -vxFf one two

grep -lZ ok app.log | tr '\0' '@'

grep -cZH ok app.log | tr '\0' '@'

grep -LZ nothing app.log | tr '\0' '@'

grep -Z -A1 -H Mon app.log | tr '\0' '@'

grep -b '' app.log

grep -nb ok app.log

grep -bB1 ok app.log

grep -Tn ok app.log

grep -TH ok app.log

grep -THnb ok app.log

grep -TA1 -n Mon app.log

grep -Tc ok app.log

grep -oT ok app.log

echo ok | grep -H --label=input ok

echo ok | grep -c --label=input -H ok

echo ok | grep --label=input ok

grep --line-buffered ok app.log

grep -U ok app.log

grep -u ok app.log

grep --color=never ok app.log

grep --color=foo ok app.log

grep --context=1 Wed app.log

grep --after-context=1 --max-count=1 ok app.log

grep --only-matching ok app.log

echo '192.168.2.10 host' | grep -oE '([0-9]{1,3}\.){3}[0-9]{1,3}'

echo 'foo=bar baz=qux' | grep -o '[a-z]*=[a-z]*'

echo 'abcabc' | grep -o 'abc\|abcab'

echo 'a.b.c' | grep -oF .

grep -Tb Mon app.log

seq 12 | grep -Tn 1

grep -r --exclude-dir=logs error logs/ | sort

grep --exclude-dir=logs error logs

grep -m1 -r error . | sort

grep -f - ok app.log < /dev/null

echo ok | grep -f - - app.log

grep -e ok -f nofile -m x app.log

grep -A x -e ok -f nofile app.log

grep -nA1 -m1 -e Mon -e Tue app.log

grep -C1 -c ok app.log logs/a.log

grep -A1 -L ok app.log logs/a.log
