printf 'server=alpha\nport=22\n# a comment\n\nuser=kai\nport=80\n' > app.conf
printf 'one\ntwo\nthree\nfour\nfive\nsix\n' > lines

sed 's/port/PORT/' app.conf

sed -n '2p' lines

sed -n '2,4p' lines

sed '2,4d' lines

sed '/^#/d; /^$/d' app.conf

sed -n '/two/,/four/p' lines

sed '$d' lines

sed -n '$=' lines

sed '1~2d' lines

sed -n '2,+2p' lines

sed -n '2,~4p' lines

sed '0,/port/s//x/' app.conf

sed 's/o/0/g' lines

sed 's/o/0/2' app.conf

sed -E 's/([a-z]+)=([a-z0-9]+)/\2=\1/' app.conf

sed 's/\([a-z]*\)=/<\1>/' app.conf

sed 's/[aeiou]/\U&/g' lines

sed -E 's/(.)(.*)/\u\1\2/' lines

sed 's/two/a\nb/' lines

sed '2i\before' lines

sed '2a after' lines

sed '2c\changed' lines

sed '2,3c\changed' lines

sed 'y/abc/xyz/' lines

sed -n 'l' app.conf

sed '3q' lines

sed '3q5' lines; echo $?

sed '3Q' lines

sed = lines

sed 'N;s/\n/ /' lines

sed '$!N;$!D' lines

sed -n '1!G;h;$p' lines

sed ':a;N;$!ba;s/\n/,/g' lines

sed -s -n '1p' lines app.conf

sed -n '1p' lines app.conf

sed -i 's/one/ONE/' lines; cat lines

sed -i.bak 's/one/ONE/' lines; cat lines lines.bak

sed '/two/r app.conf' lines

sed '/two/w out' lines > /dev/null; cat out

sed -e 's/one/1/' -e 's/two/2/' lines

sed '/port/!d' app.conf

sed 's/port/&&/;t;s/$/ -/' app.conf

sed '/two/{n;s/^/>/}' lines

sed 's|/|:|g' <<< /usr/bin

sed 's/o/x' lines

sed 'k' lines

sed '2,p' lines

sed '/two' lines

sed 's/\(o/x/' lines

sed 's/o/x/gg' lines

sed 's/o/x/0' lines

sed 's/o/x/pq' lines

sed 'b nolabel' lines

sed '{p' lines

sed 'p}' lines

sed 'y/abc/xy/' lines

sed 's/a/\1/' lines

sed p nofile

sed

sed -n

sed --foo p lines

sed -z 's/\n/,/g' lines

sed 'a' lines

sed '1,2=' lines

sed -n '/T/Ip' lines

sed 's/T/x/I' lines

sed '1d;1!s/^/ /' lines

sed p .

sed 's/x*/-/g' <<< abc

sed 's/b*/-/g' <<< abc

sed -E 's/a|b//g' <<< cabbage

sed 's/\t/ /' <<< $'a\tb'

sed 's/a\|b/X/g' <<< cabbage

sed 's/[[:digit:]]\+/N/g' app.conf

sed -E 's/[[:foo:]]/N/g' app.conf

sed -E 's/a{2/N/' app.conf

sed -E 's/*a/N/' <<< '*a'

sed ':a;s/^\(x*\)a/\1x/;ta' <<< aaab

sed '5!s/$/;/' lines

sed '10p' lines

sed '1p;1p' <<< x

sed '1{p;p;d}' lines

sed 'x;p;x' <<< 'a'

sed -n 'H;${x;s/\n/+/g;p}' lines

sed '2e' lines

sed 'v 9.0' lines
