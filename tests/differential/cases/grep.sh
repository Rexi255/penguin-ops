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
