printf 'kai 42 berlin\njana 37 hamburg\nherbert 61 kiel\n' > people
printf 'a:b:c\nd:e:f\n' > colon

awk '{print $1}' people

awk '{print $NF, NR, NF}' people

awk -F: '{print $2}' colon

awk -F: -v OFS=- '{$1=$1; print}' colon

awk '$2 > 40' people

awk '/jana/ {print $3}' people

awk 'BEGIN {print "start"} {s += $2} END {print s, s/NR}' people

awk '{printf "%-10s|%5d|\n", $1, $2}' people

awk 'NR==2' people

awk 'NR==1, /jana/' people

awk '{print length($0), length}' people

awk '{print toupper($1), tolower("ABC"), substr($3, 2, 3)}' people

awk '{n = split($0, parts, " "); print n, parts[n]}' people

awk '{gsub(/a/, "<&>"); print}' people

awk '{sub(/a/, "\\&"); print}' people

awk '{print index($0, "a"), match($0, /[0-9]+/), RSTART, RLENGTH}' people

awk 'BEGIN {print 1/3, 1e6, 1e20, 0.1+0.2, 100000000, 1234567.8}'

awk 'BEGIN {print 2^10, 7%3, -7%3, 2**3}'

awk 'BEGIN {print 1 " " 2, 1+1 "x"}'

awk 'BEGIN {x["a"]=1; if ("a" in x) print "yes"; delete x["a"]; print ("a" in x)}'

awk 'BEGIN {i=0; while (i<3) {print i; i++}; do {i--} while (i>0); print i}'

awk 'BEGIN {for (i=1;i<=5;i++) {if (i==2) continue; if (i==4) break; print i}}'

awk 'function f(a, b) {return a*b} BEGIN {print f(3,4)}'

awk 'BEGIN {printf "%s %d %i %5.2f %e %g %x %o %c %c %%\n", "s", 3.9, "4x", 3.14159, 12345.678, 0.0001, 255, 8, 65, "hello"}'

awk 'BEGIN {printf "%5s|%-5s|%05d|%+d\n", "ab", "ab", 42, 42}'

awk 'BEGIN {print length()}' < people

awk 'BEGIN {print int(3.9), int(-3.9), sqrt(16), exp(0), log(1), sin(0), cos(0), atan2(0,-1)}'

awk 'BEGIN {print 1==1.0, "a"<"b", "10"<"9", 10<9, !0, !1}'

awk '{print > $1 ".txt"}' people; cat jana.txt

awk 'BEGIN {while ((getline line < "people") > 0) n++; print n}'

awk 'BEGIN {"echo hi" | getline x; print x}'

awk '{print $1 | "sort"}' people

awk 'END {print NR, $0}' people

awk '{print FILENAME, FNR, NR}' people colon

awk 'NR%2' people

awk '!seen[$1]++' people people

awk -v n=5 'BEGIN {print n+1}'

awk 'BEGIN {exit 3} END {print "end"}'; echo $?

awk '{$2=""; print}' people

awk '{$5="x"; print; print NF}' people

awk '{NF=2; print}' people

awk 'BEGIN {RS=""} {print NR": "$1}' people

awk 'BEGIN {RS=":"} {print}' colon

awk -F '[ab]' '{print $2}' people

awk -F '' '{print $2}' colon

awk -F '\t' '{print $1}' people

awk 'BEGIN {OFS=","; print "a", "b"}'

awk 'BEGIN {ORS="|"; print "a"; print "b"}'

awk '{print ($2>40 ? "old" : "young")}' people

awk '$1 ~ /^j/ || $2 == 61' people

awk '$1 !~ /a/' people

awk 'BEGIN {print substr("hello", 0), substr("hello", -1, 3), substr("hello", 2, 100)}'

awk 'BEGIN {print "a\tb\\n\"q\""}'

awk 'BEGIN {CONVFMT="%.2g"; a=3.14159; print (a "")}'

awk 'BEGIN {OFMT="%.2f"; print 3.14159, 3}'

awk 'BEGIN {print -3 % 2, 1 - -1, 2 - 1 - 1, 2^3^2}'

awk 'BEGIN {print substr("x", 1.5), "3x"+1, "0x10"+0, ".5"+0, "+5"+0}'

awk 'BEGIN {print toupper(substr("abc", 1, 1)) substr("abc", 2)}'

awk 'BEGIN { print length("äöü") }'

awk '{ $1 = $1 } 1' <<< '  a   b  '

awk 'BEGIN { printf "a" "b" "\n"; printf("%s\n", "c") }'

awk '{ next; print } END { print "done" }' people

awk 'BEGIN { print system("exit 3") }'

awk 'BEGIN { a = "x"; a = a a; print a }'

awk '{ total[$1] += $2 } END { print total["kai"] }' people people

awk 'BEGIN { print index("foobar", "bar"), index("foobar", "x") }'

awk 'BEGIN { print 1; # a comment
print 2 }'

awk 'BEGIN { s = "a,b,c"; n = split(s, x, ","); for (i = n; i > 0; i--) printf "%s ", x[i]; print "" }'

awk 'BEGIN { print substr("hello", 2) > "/dev/stderr" }'

awk 'BEGIN { print 010, 1e3, 1E-2, 0.10 }'

awk 'BEGIN { print 2147483648, 9007199254740993, -2147483649, 1e15, 1e16, 123456789012 }'

awk 'BEGIN { print log(0), -log(0) }'

awk 'BEGIN { x; print x+0, x "" , length(x) }'
