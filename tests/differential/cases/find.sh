mkdir -p project/src project/docs project/hooks
echo hello > project/src/main.c
echo hi > project/src/util.h
echo notes > project/docs/notes.txt
touch project/docs/empty.txt project/hooks/config
printf '%2000s' x > project/big

find project | sort

find project -name '*.c'

find project -iname 'NOTES*'

find project -type f | sort

find project -type d | sort

find project -maxdepth 1 | sort

find project -mindepth 2 | sort

find project -empty | sort

find project -type f -size +1k

find project -size -2 -type f | sort

find project -size 2000c

find project -name '*.txt' -o -name '*.h' | sort

find project ! -name '*.c' -type f | sort

find project \( -name '*.c' -o -name '*.h' \) -print | sort

find project -name '*.c' -exec cat {} \;

find project -type f -exec wc -c {} + | tail -n 1

find project -path '*/src/*' | sort

find project -name hooks -prune -o -type f -print | sort

find project -name '*.txt' -delete; ls project/docs

find project -printf '%f %y %d\n' | sort

find project/src/main.c -printf '%p %s %h %P %m\n'

find nofile

find project -nme x

find project -name

find project -type x

find project -size x

find project -maxdepth x

find project -exec echo

find project -exec echo {}

find project \( -name x

find project -name x \)

find project -o

find project -name x -o

find project !

find -name '*.c'

find . -name '*.c'

find project/src -name '*.c' -print0 | tr '\0' '@'

find project -newer nofile

find project -name '*.h' -quit

find project -type f -name 'n*' -ls | wc -l

find project -regex '.*/src/.*' | sort

find project -perm

find project -mtime x

find project -user nosuchuser

find project -name '*.c' -exec false {} \; ; echo $?

find project/src -type f -exec sh -c 'echo "$1"' _ {} \; | sort

find project -type f,d -name 's*'

find project -name '*.c' | xargs cat

echo a b c | xargs -n 1

echo a b c | xargs -n 2 echo x

echo 'a b' | xargs -I{} echo '<{}>'

printf 'a b\nc\n' | xargs -I{} echo '<{}>'

printf 'a\0b c\0' | xargs -0 -n1

echo "a 'b c' d" | xargs -n1

echo "a 'b" | xargs

echo a | xargs false; echo $?

echo a | xargs nosuchcmd; echo $?

xargs -r echo < /dev/null

xargs echo x < /dev/null

echo a b | xargs -t echo

echo a b | xargs -n x

find project/hooks \)

find project \( \)

find project -size k

find project -size 5x

find project -size +

find project -size ''

echo 'a b "c' | xargs -n 1

echo 'a b "c' | xargs -x

echo "'" | xargs echo x

printf 'a\nb "c\n' | xargs -I{} echo '<{}>'

printf 'a\nb "c\n' | xargs -L 1
