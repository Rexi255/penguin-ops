printf 'kai:x:1000:Kai Brenner\njana:x:1001:Jana Petersen\nroot:x:0:root\n' > users
printf 'one\ntwo\nthree\nfour\nfive\nsix\nseven\neight\nnine\nten\neleven\ntwelve\n' > lines
printf '1 a\n2 b\n3 c\n' > left
printf '1 x\n3 y\n4 z\n' > right
printf 'a\tb\tc\n1\t2\t3\n' > tabs
printf 'The quick brown fox jumps over the lazy dog. It is a long line that needs to be wrapped somewhere, or else it runs off the screen.\n\nSecond paragraph.\n' > prose
mkdir docs

cut -d: -f1 users

cut -d: -f1,4 users

cut -d: -f2- users

cut -d: -f-2 users

cut -c1-3 users

cut -c2 users

cut -d: -f1 --output-delimiter=, users

cut -d: -f3,1 --output-delimiter=' / ' users

cut -s -d: -f2 lines

cut --complement -d: -f2 users

cut users

cut -f users

cut -f0 users

cut -f3-1 users

cut -d:: -f1 users

cut -c1 -f1 users

cut -d: -c1 users

cut -f1 nofile

cut -f1 docs

cut -fx users

tr a-z A-Z < lines

tr -d aeiou < lines

tr -s e < lines

tr '\n' ' ' < lines

tr -c 'a-z\n' _ < users

tr -cd 0-9 < users

tr '[:lower:]' '[:upper:]' < users

tr -d '[:space:]' < users

tr abc < lines

tr

tr a b c < lines

tr z-a x < lines

tr '[:foo:]' x < lines

tr -d a b < lines

tr abc x < users

tr -t abc x < users

tr a '' < users

tr -s '[:alpha:]' '*' < users

paste left right

paste -d, left right

paste -s lines

paste -sd+ lines

paste - - < lines

paste -d ',;' left right left

paste left nofile

join left right

join -a1 left right

join -v2 left right

join -a1 -a2 -e - -o 0,1.2,2.2 left right

join -t: -j1 users users

join -1 2 -2 1 left right

join left nofile

join left

join -t ab left right

comm left right

comm -12 left right

comm -3 left right

comm lines left

comm left nofile

head -n 3 lines

head -3 lines

head -n -10 lines

head -c 5 lines

head -n 2 left right

head -q -n 1 left right

head -v -n 1 left

head -n x lines

head nofile left

head docs

tail -n 3 lines

tail -n +10 lines

tail -c 7 lines

tail -c +50 lines

tail -n 1 left right

tail -n x lines

tail nofile

tail docs

wc lines

wc -l lines left

wc -c < lines

wc -w -l prose

wc -L prose lines

wc nofile lines

wc docs

nl left

nl -ba prose

nl -w3 -s': ' left

nl -v 10 -i 5 left

nl -n ln left

nl -n rz left

nl -b x left

nl nofile

fold -w 20 prose

fold -s -w 20 prose

fold -w 0 prose

fold -w x prose

fmt prose

fmt -w 30 prose

fmt -w x prose

tac left

tac left right

tac nofile

expand tabs

expand -t 4 tabs

expand -t 2,10 tabs

unexpand -a <<< '        x       y'

expand -t x tabs

od -c left

od -An -tx1 left

xxd left

split -l 5 lines part; ls; cat partac

split -n 3 lines; ls; wc -c xa*

split -l 0 lines

split -d -b 10 left p.; ls

column -t left

column -t -s: users

column -s: -o ' | ' -t users

seq 5

seq 2 5

seq 1 2 10

seq 10 -3 1

seq -w 8 11

seq -s, 5

seq 0.5 0.5 2

seq -f '%03g' 3

seq x

seq

seq 1 0 5

seq 1 2 3 4

base64 left

base64 -d <<< aGVsbG8K

base64 -d <<< 'a*b'

base64 -w 10 users

md5sum left

sha256sum left right

md5sum left > sums; md5sum -c sums

md5sum left right > sums; echo x > right; md5sum -c sums; echo $?

md5sum -c nofile

md5sum -c left

cksum left

shuf -n 0 lines

shuf -i 1-0

shuf -e a

numfmt --to=iec 1024 1500 1048576

numfmt --to=si 1500

numfmt --from=iec 2K

numfmt --from=iec x

numfmt --to=iec-i --suffix=B 4096

factor 12 97 1

factor x

basename /usr/bin/sort

basename notes.txt .txt

basename -a a/b c/d

basename -s .txt a.txt b.txt

basename

basename a b c

basename /

dirname /usr/bin/sort

dirname notes.txt

dirname a/b/ /

dirname

cat -n left

cat -A tabs

cat -b prose

cat -s prose

cat left - right < tabs

cat nofile left

cat docs

cat -x

cat --foo

cat left left > left

tee copy < left; cat copy

tee -a left < right; cat left

tee docs < left

echo -e 'a\tb\n\x41\0101'

echo -n x

echo -E 'a\n'

echo -z

printf '%s\n' a b c

printf '%d %s\n' 1 a 2 b 3

printf '%5s|%-5s|%05d\n' a b 3

printf '%d\n' x

printf '%d\n' 0x1f 010 "'a"

printf '%.2f\n' 3.14159

printf '%q\n' 'a b' "it's" '' 'ä' $'a\nb'

printf '%b\n' 'a\tb'

printf '%z\n' 1

printf

printf '%x %o %X %#x\n' 255 8 255 255

printf '%c%c\n' hello world

printf '%*d\n' 5 42

printf '%s'

printf 'no newline %%'

printf '\x41\u00e4\n'

expr 1 + 2

expr 7 / 2

expr 7 % 0

expr 2 \* 3

expr 1 +

expr a + 1

expr length hello

expr substr hello 2 3

expr index hello l

expr hello : 'h\(.*\)o'

expr hello : 'x'; echo $?

expr 3 \> 2

expr 0; echo $?

expr

expr 1 2

expr \( 1 + 2 \) \* 3

uniq -u lines

uniq -i <<< $'a\nA\nb'

uniq -f 1 left

uniq -w 1 lines

uniq --count --repeated <<< $'a\na\nb'

uniq nofile

uniq -c -D lines

uniq a b c

cmp left right

cmp left left; echo $?

cmp -l left right

cmp -s left right; echo $?

cmp left nofile

cmp left

head -c 4 left > short; cmp left short
