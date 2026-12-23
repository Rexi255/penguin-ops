import { describe, expect, test } from "vitest";

import { awk, mawk } from "./awk";
import { cat } from "./cat";
import { echo } from "./echo";
import { env } from "./env";
import { testShell } from "./test-shell";

const run = testShell([awk, mawk, cat, echo, env], {
  "/home/alice/p": "alice 30 Berlin\nbob 25 Hamburg\ncarol 41 Berlin\n\ndave 7 Köln\n",
  "/home/alice/pw":
    "root:x:0:0:root:/root:/bin/bash\nwww:x:33:33:www:/var/www:/usr/sbin/nologin\nalice:x:1000:1000:Alice:/home/alice:/bin/bash\n",
  "/home/alice/n": "1\n10\n9\n2.50\nabc\n-3\n 0x11\n1e3\n",
  "/home/alice/para": "\n\na b\nc\n\n\n\nd e\nf\n\n",
  "/home/alice/csv": 'a,b,,d\n"x",y\n,\n',
  "/home/alice/prog": "{ s += $2 }\nEND { print s }\n",
  "/home/alice/log":
    "10:01 ERROR disk full\n10:02 INFO ok\n10:03 START\n10:04 ERROR net\n10:05 END\n10:06 INFO bye\n",
  "/home/alice/nonl": "a b\nc d",
  "/home/alice/e": "",
  "/home/alice/crlf": "a b\r\nc d\r\n",
  "/home/alice/semi": "a;b;;c\n",
  "/home/alice/d/x": "q\n",
  "/home/alice/secret": { content: "s\n", mode: 0o000 },
  "/home/alice/closed/": { mode: 0o555 },
});

/**
 * What an input writes and its exit status. The cases were compared with GNU awk 5.4, since no
 * mawk was at hand; where the two differ, mawk 1.3.4's behaviour is written down here: it counts
 * bytes, prints numbers from 2^63 on with `%.6g` and has no octal numbers.
 */
const OUTPUT: readonly (readonly [input: string, out: string, status: number])[] = [
  [
    "awk 'BEGIN{print 1,2.5,1e6,1e20,0.1+0.2,1/3,-0,100000000000}' < p",
    "1 2.5 1000000 1e+20 0.3 0.333333 0 100000000000\n",
    0,
  ],
  ["awk 'BEGIN{print 1e300*1e300,-1e300*1e300}' < p", "inf -inf\n", 0],
  [
    'awk \'BEGIN{print 017+0,"017"+0,"0x11"+0,1e3,"1e3"+0,".5"+0,"+5x"+0}\' < p',
    "17 17 0 1000 1000 0.5 5\n",
    0,
  ],
  [
    "awk 'BEGIN{print 2^10,2**3,2^3^2,-2^2,2^-1,7%3,-7%3,7.5%2}' < p",
    "1024 8 512 -4 0.5 1 -1 1.5\n",
    0,
  ],
  [
    "awk 'BEGIN{x=5;x+=2;print x;x-=1;print x;x*=3;print x;x/=4;print x;x%=3;print x;x^=2;print x}' < p",
    "7\n6\n18\n4.5\n1.5\n2.25\n",
    0,
  ],
  ['awk \'BEGIN{print x+0,"[" x "]",length(x),!x}\' < p', "0 [] 0 1\n", 0],
  ['awk \'BEGIN{print 1==1.0,"a"<"b","10"<"9",10<9,"abc"<1}\' < p', "1 1 1 0 0\n", 0],
  ['awk \'BEGIN{print 1 " " 2,1+1 "" 3,-1 " " -1}\' < p', "1 2 23 -1-1\n", 0],
  ['awk \'BEGIN{print "a" > "/dev/stdout"}\' < p', "a\n", 0],
  ["awk 'BEGIN{i=5;print i++ + ++i,i--,--i,i}' < p", "12 7 5 5\n", 0],
  [
    'awk \'BEGIN{print length("abc"),length "x",substr("hello",2,3),substr("hello",0),substr("hello",-1,3),substr("hello",2),substr("hello",1.5,1)"|",substr("hello",9)"|"}\' < p',
    "3 0x ell hello h ello e| |\n",
    0,
  ],
  ['awk \'BEGIN{print index("hello","l"),index("hello","z"),index("a.b",".")}\' < p', "3 0 2\n", 0],
  ['awk \'BEGIN{n=split("a:b:c",A,":");print n,A[1],A[2],A[3]}\' < p', "3 a b c\n", 0],
  ["awk 'BEGIN{n=split(\"\",A);print n,length(A)}' < p", "0 0\n", 0],
  ["awk 'BEGIN{n=split(\"a1b22c\",A,/[0-9]+/);print n,A[1],A[2],A[3]}' < p", "3 a b c\n", 0],
  ['awk \'BEGIN{n=split("abc",A,"");print n,A[1],A[3]}\' < p', "3 a c\n", 0],
  ["awk 'BEGIN{n=split(\"  a  b \",A);print n,A[1],A[2]}' < p", "2 a b\n", 0],
  ["awk 'BEGIN{n=split(\"  a  b \",A,/ /);print n}' < p", "6\n", 0],
  ['awk \'BEGIN{n=split("a.b.c",A,".");print n,A[2]}\' < p', "3 b\n", 0],
  ['awk \'BEGIN{s="aaa";n=gsub(/a/,"b",s);print n,s}\' < p', "3 bbb\n", 0],
  [
    'awk \'BEGIN{s="hello";gsub(/l/,"[&]",s);print s;gsub(/\\[/,"\\\\&",s);print s}\' < p',
    "he[l][l]o\nhe&l]&l]o\n",
    0,
  ],
  ['awk \'BEGIN{s="abc";gsub(/x*/,"-",s);print s}\' < p', "-a-b-c-\n", 0],
  ['awk \'BEGIN{s="xab";gsub(/x*/,"-",s);print s}\' < p', "-a-b-\n", 0],
  ['awk \'BEGIN{s="abc";gsub(//,"-",s);print s}\' < p', "-a-b-c-\n", 0],
  [
    'awk \'BEGIN{s="abab";gsub(/^a/,"X",s);print s;gsub(/b$/,"Y",s);print s}\' < p',
    "Xbab\nXbaY\n",
    0,
  ],
  ['awk \'BEGIN{s="a.b.c";gsub(".","x",s);print s}\' < p', "xxxxx\n", 0],
  ['awk \'BEGIN{s="a.b.c";gsub("\\\\.","x",s);print s}\' < p', "axbxc\n", 0],
  [
    'awk \'BEGIN{s="a/b/c";gsub("/","-",s);print s;gsub(/-/,"/",s);print s}\' < p',
    "a-b-c\na/b/c\n",
    0,
  ],
  ['awk \'BEGIN{s="path/to";sub(/\\/.*/,"",s);print s}\' < p', "path\n", 0],
  ['awk \'BEGIN{s="aXbX";sub("X","\\\\\\\\&",s);print s}\' < p', "a\\XbX\n", 0],
  [
    'awk \'BEGIN{print match("foobar",/o+/),RSTART,RLENGTH;print match("x",/y/),RSTART,RLENGTH}\' < p',
    "2 2 2\n0 0 -1\n",
    0,
  ],
  ['awk \'BEGIN{print toupper("abcD1"),tolower("ABcD")}\' < p', "ABCD1 abcd\n", 0],
  [
    "awk 'BEGIN{printf \"%d %i %5d|%-5d|%05d %+d % d\\n\",3.9,-3.9,42,42,42,42,42}' < p",
    "3 -3    42|42   |00042 +42  42\n",
    0,
  ],
  [
    'awk \'BEGIN{printf "%s %10s|%-10s|%.2s|%5.1s|\\n","a","b","c","defg","hij"}\' < p',
    "a          b|c         |de|    h|\n",
    0,
  ],
  [
    "awk 'BEGIN{printf \"%f %.2f %e %g %G %10.3f|%-10.1f|\\n\",3.14159,2.345,12345.678,0.0001,1e-10,2.5,2.5}' < p",
    "3.141590 2.35 1.234568e+04 0.0001 1E-10      2.500|2.5       |\n",
    0,
  ],
  [
    'awk \'BEGIN{printf "%c%c%c\\n",65,"BCD","";printf "%x %X %o %#x %#o %u\\n",255,255,8,255,8,5}\' < p',
    "AB\u0000\nff FF 10 0xff 010 5\n",
    0,
  ],
  ['awk \'BEGIN{printf "%%|%5%|%s\\n","x"}\' < p', "%|%|x\n", 0],
  ["awk 'BEGIN{printf \"%*d|%-*d|%.*f\\n\",5,42,5,42,2,3.14159}' < p", "   42|42   |3.14\n", 0],
  ['awk \'BEGIN{printf("%s %s\\n","a","b")}\' < p', "a b\n", 0],
  ['awk \'BEGIN{printf "a\\tb\\\\n\\n\\101\\"\\n"}\' < p', 'a\tb\\n\nA"\n', 0],
  [
    'awk \'BEGIN{print substr("hello",2,1000000),int(3.9),int(-3.9),int("3abc")}\' < p',
    "ello 3 -3 3\n",
    0,
  ],
  [
    "awk 'BEGIN{print sqrt(16),exp(0),log(1),sin(0),cos(0),atan2(0,-1)}' < p",
    "4 1 0 0 1 3.14159\n",
    0,
  ],
  [
    'awk \'BEGIN{a["x"]=1;a["y"]=2;delete a["x"];for(k in a)print k,a[k];print ("x" in a),("y" in a)}\' < p',
    "y 2\n0 1\n",
    0,
  ],
  [
    "awk 'BEGIN{a[1,2]=3;for(k in a){split(k,p,SUBSEP);print p[1],p[2]};print ((1,2) in a)}' < p",
    "1 2\n1\n",
    0,
  ],
  [
    'awk \'BEGIN{a[1];if(1 in a)print "in";if(!(2 in a))print "not";print length(a)}\' < p',
    "in\nnot\n1\n",
    0,
  ],
  ["awk 'BEGIN{a[\"a\"]=1;delete a;print length(a)}' < p", "0\n", 0],
  ["awk 'BEGIN{while(i<3){i++;if(i==2)continue;print i}}' < p", "1\n3\n", 0],
  ["awk 'BEGIN{do{i++;print i}while(i<3)}' < p", "1\n2\n3\n", 0],
  ["awk 'BEGIN{do i++; while(i<3);print i}' < p", "3\n", 0],
  ["awk 'BEGIN{for(i=0;i<5;i++){if(i==3)break;print i}}' < p", "0\n1\n2\n", 0],
  ["awk 'BEGIN{for(;;){if(++i>3)break};print i}' < p", "4\n", 0],
  ['awk \'BEGIN{if(1)print "a";else print "b"}\' < p', "a\n", 0],
  ['awk \'BEGIN{if(0){print "a"}else if(1){print "c"}else print "b"}\' < p', "c\n", 0],
  ['awk \'BEGIN{if(0)print "a"; else print "b"}\' < p', "b\n", 0],
  ["awk 'BEGIN{exit 3}END{print \"end\"}' < p", "end\n", 3],
  ["awk 'BEGIN{exit}END{print \"end\"}' < p", "end\n", 0],
  ['awk \'BEGIN{print x?"y":"n",1?2:3,0?1:0?2:3}\' < p', "n 2 3\n", 0],
  ['awk \'BEGIN{print 1&&0,1||0,!1,!0,!"a",!""}\' < p', "0 1 0 1 0 1\n", 0],
  ['awk \'BEGIN{print "a" "b" == "ab"}\' < p', "1\n", 0],
  ['awk \'BEGIN{print ("a" "b" == "ab"),(1>2),(2>1)}\' < p', "1 0 1\n", 0],
  [
    'awk \'BEGIN{$0="a b c";print NF,$2;$5="e";print;print NF;NF=2;print;$3="z";print $0}\' < p',
    "3 b\na b c  e\n5\na b\na b z\n",
    0,
  ],
  ['awk \'BEGIN{OFS="-";$0="a b c";$1=$1;print;print $1,$2}\' < p', "a-b-c\na-b\n", 0],
  [
    'awk \'BEGIN{CONVFMT="%d";a=3.7;b=a "";print b;OFMT="%.2f";print 3.14159,3.14159 ""}\' < p',
    "3\n3.14 3\n",
    0,
  ],
  ["awk 'BEGIN{print length()}' < p", "0\n", 0],
  ['awk \'BEGIN{print substr("x",1,-1)"|"}\' < p', "|\n", 0],
  [
    "awk 'BEGIN{print -3%2,1e15,1e16,123456789012,0.1,1234567.8,1e-5}' < p",
    "-1 1000000000000000 10000000000000000 123456789012 0.1 1.23457e+06 1e-05\n",
    0,
  ],
  ['awk \'BEGIN{print 3 " " 4*2,3-1 " " 2}\' < p', "3 8 2 2\n", 0],
  ['awk \'BEGIN{print "a" "b","c"}\' < p', "ab c\n", 0],
  ['awk \'BEGIN{print("a","b")}\' < p', "a b\n", 0],
  ['awk \'BEGIN{print("a")("b")}\' < p', "ab\n", 0],
  ["awk 'BEGIN{print (1)(2),(3)}' < p", "12 3\n", 0],
  ["awk 'BEGIN{x=\"A\";y=x++;print x,y}' < p", "1 0\n", 0],
  ["awk 'BEGIN{$3=\"x\";print NF,$0}' < p", "3   x\n", 0],
  ['awk \'BEGIN{print toupper(substr("abc",1,1)) substr("abc",2)}\' < p', "Abc\n", 0],
  ['awk \'BEGIN{print "x" ~ /x/,"x" ~ "y","abc" !~ /b/}\' < p', "1 0 0\n", 0],
  ['awk \'BEGIN{r="^a.c$";print "abc" ~ r}\' < p', "1\n", 0],
  [
    'awk \'BEGIN{print "a.c" ~ /a\\.c/,"abc" ~ /a\\.c/,"a/b" ~ /a\\/b/,"a]b" ~ /a[\\]]b/,"a\\\\b" ~ /a[\\\\]b/,"a-b" ~ /[a\\-]b/}\' < p',
    "1 0 1 1 1 1\n",
    0,
  ],
  ['awk \'BEGIN{print "aab" ~ /^a{2}b$/,"a{2}b" ~ /a\\{2\\}b/,"é" ~ /^..$/}\' < p', "1 1 1\n", 0],
  [
    'awk \'BEGIN{print "ab" ~ /(a|b)+$/,"\\t" ~ /[[:space:]]/,"5" ~ /[[:digit:]]/,"x" ~ /[^x]/}\' < p',
    "1 1 1 0\n",
    0,
  ],
  ["awk 'BEGIN{while((getline l < \"p\")>0)n++;print n,NR}' < p", "5 0\n", 0],
  ["awk 'BEGIN{print getline l < \"nofile\"}' < p", "-1\n", 0],
  [
    "awk 'BEGIN{getline;print \"got \" $0,NR;getline x;print x,NR}' < p",
    "got alice 30 Berlin 1\nbob 25 Hamburg 2\n",
    0,
  ],
  [
    "awk 'BEGIN{while((getline < \"p\")>0)print $1,NF}' < p",
    "alice 3\nbob 3\ncarol 3\n 0\ndave 3\n",
    0,
  ],
  [
    'awk \'BEGIN{print "x">"out1";print "y">"out1";close("out1");while((getline l<"out1")>0)print l}\' < p',
    "x\ny\n",
    0,
  ],
  [
    'awk \'BEGIN{print "x">"out2";close("out2");print "z">>"out2";close("out2");while((getline l<"out2")>0)print l}\' < p',
    "x\nz\n",
    0,
  ],
  ["awk 'BEGIN{print close(\"nix\")}' < p", "-1\n", 0],
  ["awk 'BEGIN{print ARGC,ARGV[1],ARGV[2]}' < p", "1  \n", 0],
  ['awk \'BEGIN{print ENVIRON["HOME"]!=""}\' < p', "1\n", 0],
  ['awk \'BEGIN{print index("abc","")}\' < p', "1\n", 0],
  ["awk 'BEGIN{print 1;;print 2}' < p", "1\n2\n", 0],
  ["awk 'BEGIN{;}' < p", "", 0],
  ["awk 'BEGIN{print 1}{print 2}' < p", "1\n2\n2\n2\n2\n2\n", 0],
  ['awk \'BEGIN{printf "%s\\n",1e6;printf "%s %d\\n",0.1,"12abc"}\' < p', "1000000\n0.1 12\n", 0],
  ["awk 'BEGIN{a=\"10\";b=9;print (a<b),(a+0<b)}' < p", "1 0\n", 0],
  ["awk 'BEGIN{print 1==1,1!=1,1<=1}' < p", "1 0 1\n", 0],
  ["awk 'BEGIN{print length(12345),length(1/3)}' < p", "5 8\n", 0],
  ["awk 'BEGIN{print 5 / 2 / 5}' < p", "0.5\n", 0],
  ["awk 'BEGIN{a=6;b=2;print a/b/1}' < p", "3\n", 0],
  ["awk 'BEGIN{print !x++,!x++}' < p", "1 0\n", 0],
  ["awk 'BEGIN{print 1 in a}' < p", "0\n", 0],
  ['awk \'BEGIN{print "\\/","\\q"}\' < p', "/ \\q\n", 0],
  [
    "awk 'BEGIN{print 100000 * 100000, 2^53, 2^53+1, 2^63, 2^64}' < p",
    "10000000000 9007199254740992 9007199254740992 9.22337e+18 1.84467e+19\n",
    0,
  ],
  ['awk \'BEGIN{x["a"]=1;f(x);print x["a"]}function f(y){y["a"]=2}\' < p', "2\n", 0],
  ["awk 'BEGIN{f(z);print z[1]}function f(y){y[1]=\"new\"}' < p", "new\n", 0],
  [
    "awk 'function fact(n){return n<=1?1:n*fact(n-1)}BEGIN{print fact(5),fact(20),fact(25)}' < p",
    "120 2432902008176640000 1.55112e+25\n",
    0,
  ],
  ["awk 'function f(a,b){b=a*2;return b}BEGIN{b=1;print f(4),b}' < p", "8 1\n", 0],
  ["awk 'function f(a){a=9}BEGIN{x=1;f(x);print x}' < p", "1\n", 0],
  ['awk \'function g(){return}BEGIN{print "[" g() "]"}\' < p', "[]\n", 0],
  ["awk 'function f(n){if(n>0){f(n-1);print n}}BEGIN{f(3)}' < p", "1\n2\n3\n", 0],
  [
    "awk 'function f(a){a[1]=1;g(a)}function g(b){b[2]=2}BEGIN{f(q);print length(q)}' < p",
    "2\n",
    0,
  ],
  ["awk '{print $1}' p", "alice\nbob\ncarol\n\ndave\n", 0],
  ["awk '{print $NF}' p", "Berlin\nHamburg\nBerlin\n\nKöln\n", 0],
  [
    "awk '{print NR\": \"$0}' p",
    "1: alice 30 Berlin\n2: bob 25 Hamburg\n3: carol 41 Berlin\n4: \n5: dave 7 Köln\n",
    0,
  ],
  ["awk 'END{print NR}' p", "5\n", 0],
  ["awk 'NF' p", "alice 30 Berlin\nbob 25 Hamburg\ncarol 41 Berlin\ndave 7 Köln\n", 0],
  ["awk '$2>20' p", "alice 30 Berlin\nbob 25 Hamburg\ncarol 41 Berlin\n", 0],
  ["awk '$2>20{print $1}' p", "alice\nbob\ncarol\n", 0],
  ["awk '$3==\"Berlin\"' p", "alice 30 Berlin\ncarol 41 Berlin\n", 0],
  ["awk '/bob/' p", "bob 25 Hamburg\n", 0],
  ["awk '!/bob/' p", "alice 30 Berlin\ncarol 41 Berlin\n\ndave 7 Köln\n", 0],
  ["awk '/bob/,/dave/' p", "bob 25 Hamburg\ncarol 41 Berlin\n\ndave 7 Köln\n", 0],
  ["awk 'NR==2,NR==3' p", "bob 25 Hamburg\ncarol 41 Berlin\n", 0],
  ["awk '/ERROR/,/ERROR/' log", "10:01 ERROR disk full\n10:04 ERROR net\n", 0],
  ["awk '/START/,/END/{print $1}' log", "10:03\n10:04\n10:05\n", 0],
  ["awk '{s+=$2}END{print s,s/NR}' p", "103 20.6\n", 0],
  ['awk \'{a[$3]++}END{print a["Berlin"],a["Köln"]}\' p', "2 1\n", 0],
  ["awk -F: '{print $1}' pw", "root\nwww\nalice\n", 0],
  ["awk -F: '$3>=1000{print $1,$NF}' pw", "alice /bin/bash\n", 0],
  [
    "awk -F: -v OFS=: '{$2=\"\";print}' pw",
    "root::0:0:root:/root:/bin/bash\nwww::33:33:www:/var/www:/usr/sbin/nologin\nalice::1000:1000:Alice:/home/alice:/bin/bash\n",
    0,
  ],
  ["awk -F, '{print NF,$1,$3}' csv", '4 a \n2 "x" \n2  \n', 0],
  ["awk -F '[:/]' '{print NF,$2}' pw", "10 x\n12 x\n11 x\n", 0],
  ["awk -F '' '{print NF}' csv", "6\n5\n1\n", 0],
  ["awk -F '|' '{print NF}' p", "1\n1\n1\n0\n1\n", 0],
  ["awk -F . '{print NF}' n", "1\n1\n1\n2\n1\n1\n1\n1\n", 0],
  ["awk -F '\\t' '{print NF}' p", "1\n1\n1\n0\n1\n", 0],
  ["awk -F ';+' '{print NF,$3}' semi", "3 c\n", 0],
  ["awk -F ' ' '{print NF}' p", "3\n3\n3\n0\n3\n", 0],
  ["awk -v x=5 'BEGIN{print x+1}'", "6\n", 0],
  ["awk -v 'x=a\\tb' 'BEGIN{print x}'", "a\tb\n", 0],
  ["awk -v n=10 '$1==n' n", "10\n", 0],
  ["awk '{print x}' x=1 p x=2 nonl", "1\n1\n1\n1\n1\n2\n2\n", 0],
  [
    "awk '{print FILENAME,FNR,NR}' p nonl",
    "p 1 1\np 2 2\np 3 3\np 4 4\np 5 5\nnonl 1 6\nnonl 2 7\n",
    0,
  ],
  ["awk 'END{print x}' p x=3", "3\n", 0],
  ["awk -f prog p", "103\n", 0],
  ["awk 1 nonl", "a b\nc d\n", 0],
  ["awk 1 e", "", 0],
  ['awk \'BEGIN{RS=""}{print NR": "$1"|"$NF"|"NF}\' para', "1: a|c|3\n2: d|f|3\n", 0],
  ['awk \'BEGIN{RS="";FS=":"}{print NF}\' para', "2\n2\n", 0],
  ['awk \'BEGIN{RS=";"}{print NR":"$0}\' semi', "1:a\n2:b\n3:\n4:c\n\n", 0],
  [
    'awk \'BEGIN{RS="[0-9]"}{print NR":"$0}\' log',
    "1:\n2:\n3::\n4:\n5: ERROR disk full\n\n6:\n7::\n8:\n9: INFO ok\n\n10:\n11::\n12:\n13: START\n\n14:\n15::\n16:\n17: ERROR net\n\n18:\n19::\n20:\n21: END\n\n22:\n23::\n24:\n25: INFO bye\n\n",
    0,
  ],
  ["awk 'BEGIN{ORS=\"|\"}1' nonl", "a b|c d|", 0],
  ["awk '{$2=\"X\"}1' p", "alice X Berlin\nbob X Hamburg\ncarol X Berlin\n X\ndave X Köln\n", 0],
  ["awk '{$1=$1}1' para", "\n\na b\nc\n\n\n\nd e\nf\n\n", 0],
  ["awk '{NF=1}1' p", "alice\nbob\ncarol\n\ndave\n", 0],
  [
    "awk '{$(NF+2)=\"z\"}1' p",
    "alice 30 Berlin  z\nbob 25 Hamburg  z\ncarol 41 Berlin  z\n z\ndave 7 Köln  z\n",
    0,
  ],
  ["awk '{print $(NF-1)}' nonl", "a\nc\n", 0],
  ["awk 'NR==1{next}{print}' p", "bob 25 Hamburg\ncarol 41 Berlin\n\ndave 7 Köln\n", 0],
  ["awk 'NR==2{exit}{print}' p", "alice 30 Berlin\n", 0],
  ["awk 'NR==2{exit 4}END{print \"e\"}' p", "e\n", 4],
  ["awk 'FNR==NR{a[$1];next}$1 in a' nonl nonl", "a b\nc d\n", 0],
  ["awk '!s[$0]++' semi semi", "a;b;;c\n", 0],
  ["awk 'length>12' p", "alice 30 Berlin\nbob 25 Hamburg\ncarol 41 Berlin\n", 0],
  ["awk 'length($0)>12{print length}' p", "15\n14\n15\n", 0],
  ["awk '{print length($3)}' p", "6\n7\n6\n0\n5\n", 0],
  ["awk '{print toupper($3)}' p", "BERLIN\nHAMBURG\nBERLIN\n\nKöLN\n", 0],
  [
    "awk '{printf \"%-10s|%5d\\n\",$1,$2}' p",
    "alice     |   30\nbob       |   25\ncarol     |   41\n          |    0\ndave      |    7\n",
    0,
  ],
  [
    "awk '{gsub(/a/,\"A\");print}' p",
    "Alice 30 Berlin\nbob 25 HAmburg\ncArol 41 Berlin\n\ndAve 7 Köln\n",
    0,
  ],
  [
    "awk '{gsub(/a/,\"A\",$1);print}' p",
    "Alice 30 Berlin\nbob 25 Hamburg\ncArol 41 Berlin\n\ndAve 7 Köln\n",
    0,
  ],
  ["awk '{n+=gsub(/a/,\"&\")}END{print n}' p", "4\n", 0],
  [
    "awk '{sub(/[0-9]+/,\"<&>\")}1' p",
    "alice <30> Berlin\nbob <25> Hamburg\ncarol <41> Berlin\n\ndave <7> Köln\n",
    0,
  ],
  ["awk '$1<5' n", "1\n2.50\n-3\n 0x11\n", 0],
  ["awk '$1==\"1000\"' n", "", 0],
  ["awk '$1==1000' n", "1e3\n", 0],
  ["awk '$1' n", "1\n10\n9\n2.50\nabc\n-3\n 0x11\n1e3\n", 0],
  ["awk '{print $1+0}' n", "1\n10\n9\n2.5\n0\n-3\n0\n1000\n", 0],
  ["awk '{print ($1<9)}' n", "1\n0\n0\n1\n0\n1\n1\n0\n", 0],
  ["awk '{m=$1>m?$1:m}END{print m}' n", "abc\n", 0],
  ["awk 'max<$2{max=$2;who=$1}END{print who,max}' p", "carol 41\n", 0],
  ['awk \'{print $1 > "o_" $1}END{close("o_bob");getline x<"o_bob";print x}\' p', "bob\n", 0],
  ["awk '{ print $1 }\nEND { print \"done\" }' p", "alice\nbob\ncarol\n\ndave\ndone\n", 0],
  [
    "awk '\n# comment\n{ if ($2 > 20)\n    print $1\n  else\n    print \"no\"\n}' p",
    "alice\nbob\ncarol\nno\nno\n",
    0,
  ],
  ["awk '$2 > 20 &&\n$3 == \"Berlin\"' p", "alice 30 Berlin\ncarol 41 Berlin\n", 0],
  ["awk '{ print $1, \\\n$2 }' p", "alice 30\nbob 25\ncarol 41\n \ndave 7\n", 0],
  ["awk '{getline; print}' p", "bob 25 Hamburg\n\ndave 7 Köln\n", 0],
  ["awk '{getline x; print x}' p", "bob 25 Hamburg\n\n\n", 0],
  ["awk '{while(i<=NF)s=s $(i++)}END{print length(s)}' nonl", "5\n", 0],
  [
    "awk '{for(i=NF;i>0;i--)printf \"%s%s\",$i,(i>1?OFS:ORS)}' p",
    "Berlin 30 alice\nHamburg 25 bob\nBerlin 41 carol\nKöln 7 dave\n",
    0,
  ],
  [
    "awk '{print}' FS=: pw",
    "root:x:0:0:root:/root:/bin/bash\nwww:x:33:33:www:/var/www:/usr/sbin/nologin\nalice:x:1000:1000:Alice:/home/alice:/bin/bash\n",
    0,
  ],
  ["awk '{print $1}' FS=: pw", "root\nwww\nalice\n", 0],
  ["awk '{FS=\":\";print $1}' pw", "root:x:0:0:root:/root:/bin/bash\nwww\nalice\n", 0],
  [
    "awk -F: '{print $1}' FS=/ pw",
    "root:x:0:0:root:\nwww:x:33:33:www:\nalice:x:1000:1000:Alice:\n",
    0,
  ],
  ["awk '{print $1,$2}' < nonl", "a b\nc d\n", 0],
  ["awk '{print $1}' - < nonl", "a\nc\n", 0],
  ["cat p | awk '{print $1}' | awk 'NR>1'", "bob\ncarol\n\ndave\n", 0],
  ["awk -- '{print $1}' p", "alice\nbob\ncarol\n\ndave\n", 0],
  ["awk 'BEGIN{print ARGV[1]}' p", "p\n", 0],
  ["awk 'BEGIN{ARGV[1]=\"nonl\"}1' p", "a b\nc d\n", 0],
  ["awk 'BEGIN{ARGV[1]=\"\"}1' p nonl", "a b\nc d\n", 0],
  ["awk 'BEGIN{printf \"no newline\"}'", "no newline", 0],
  ["awk '/*a/' p", "alice 30 Berlin\nbob 25 Hamburg\ncarol 41 Berlin\ndave 7 Köln\n", 0],
  ["awk 'BEGIN{print \"ä\"}'", "ä\n", 0],
  ['awk \'BEGIN { while (("x" in a) == 0) { a["x"]; print "once" } }\'', "once\n", 0],
  ["awk '$1 ~ /^[ab]/ {print $1} $2 < 10 {print $2}' p", "alice\nbob\n\n7\n", 0],
  [
    "awk '{a[NR]=$0}END{for(i=NR;i>=1;i--)print a[i]}' p",
    "dave 7 Köln\n\ncarol 41 Berlin\nbob 25 Hamburg\nalice 30 Berlin\n",
    0,
  ],
  ["awk 'NR%2' p", "alice 30 Berlin\ncarol 41 Berlin\ndave 7 Köln\n", 0],
  ['awk \'{print NR%2?"odd":"even"}\' p', "odd\neven\nodd\neven\nodd\n", 0],
  ["awk '{ sum=0; for (i=1;i<=NF;i++) sum+=$i; print sum }' p", "30\n25\n41\n0\n7\n", 0],
  ["awk '{split($1,c,\"\");print c[1]}' p", "a\nb\nc\n\nd\n", 0],
  ["awk 'BEGIN{while(i++<3)print i}'", "1\n2\n3\n", 0],
  ["awk '{print;print \"\"}' nonl", "a b\n\nc d\n\n", 0],
  ["awk 'NF{$1=\"\";print substr($0,2)}' p", "30 Berlin\n25 Hamburg\n41 Berlin\n7 Köln\n", 0],
  ["awk '/ERROR/{c++}END{print c+0}' log", "2\n", 0],
  ["awk '/x/{c++}END{print c+0}' log", "0\n", 0],
  ['awk \'$2=="ERROR"{$1="";sub(/^ /,"");print}\' log', "ERROR disk full\nERROR net\n", 0],
];

/** Inputs with a message on standard error, in mawk's words. */
const ERRORS: readonly (readonly [input: string, err: string, out: string, status: number])[] = [
  [
    "awk 'BEGIN{printf \"%s\"}' < p",
    'awk: run time error: not enough arguments passed to printf("%s")\n\tFILENAME="" FNR=0 NR=0\n',
    "",
    2,
  ],
  ['awk \'BEGIN{print 1>2?"x":"y"}\' < p', "awk: line 1: syntax error at or near ?\n", "", 2],
  ["awk 'BEGIN{print 1,2 > \"/dev/stderr\"}' < p", "1 2\n", "", 0],
  ["awk 'BEGIN{print \"a' < p", 'awk: line 1: runaway string constant "a ...\n', "", 2],
  ["awk 'BEGIN{print 1' < p", "awk: line 2: missing } near end of file\n", "", 2],
  ["awk 'BEGIN{print )}' < p", "awk: line 1: syntax error at or near )\n", "", 2],
  ["awk 'BEGIN{foo()}' < p", "awk: line 1: function foo never defined\n", "", 2],
  [
    "awk 'BEGIN{print substr(\"a\")}' < p",
    "awk: line 1: wrong number of arguments in call to substr\n",
    "",
    2,
  ],
  ["awk 'BEGIN{x[1]=1;x=2}' < p", "awk: line 1: illegal reference to array x\n", "", 2],
  ["awk 'BEGIN{next}' < p", "awk: line 1: improper use of next\n", "", 2],
  ["awk 'BEGIN{return 1}' < p", "awk: line 1: return outside function body\n", "", 2],
  ["awk 'BEGIN{break}' < p", "awk: line 1: break statement outside of loop\n", "", 2],
  [
    'awk \'BEGIN{printf "%s %s %s\\n","a","b"}\' < p',
    'awk: run time error: not enough arguments passed to printf("%s %s %s\n")\n\tFILENAME="" FNR=0 NR=0\n',
    "",
    2,
  ],
  [
    "awk 'BEGIN{printf \"%z\\n\",1}' < p",
    'awk: run time error: improper conversion(number 1) in printf("%z\n")\n\tFILENAME="" FNR=0 NR=0\n',
    "",
    2,
  ],
  ["awk 'BEGIN {\n  x = 1\n'", "awk: line 4: missing } near end of file\n", "", 2],
  ["awk 'BEGIN {\n  x = 1\n  y = = 2\n}'", "awk: line 3: syntax error at or near =\n", "", 2],
  ["awk -v x 'BEGIN{print x}'", "awk: improper assignment: -v x\n", "", 2],
  ["awk -f nofile p", "awk: cannot open nofile (No such file or directory)\n", "", 2],
  ["awk '1' nofile", "awk: cannot open nofile (No such file or directory)\n", "", 2],
  [
    "awk '1' p nofile nonl",
    "awk: cannot open nofile (No such file or directory)\n",
    "alice 30 Berlin\nbob 25 Hamburg\ncarol 41 Berlin\n\ndave 7 Köln\n",
    2,
  ],
  ["awk 1 d", "awk: read error on d (Is a directory)\n", "", 2],
  [
    "awk '{print $-1}' p",
    'awk: run time error: negative field index $-1\n\tFILENAME="p" FNR=1 NR=1\n',
    "",
    2,
  ],
  ["awk -x 1", "awk: not an option: -x\n", "", 2],
  ["awk -F", "awk: option -F lacks argument\n", "", 2],
  ["awk '/(/' p", "awk: line 1: regular expression compile failed (missing ')')\n(\n", "", 2],
  ["awk '/[/' p", "awk: line 1: runaway regular expression /[/ ...\n", "", 2],
  ["awk '/a)/' p", "awk: line 1: regular expression compile failed (missing '(')\na)\n", "", 2],
  [
    "awk '{print > \"/nodir/x\"}' p",
    'awk: cannot open "/nodir/x" for output (No such file or directory)\n',
    "",
    2,
  ],
  ["awk '{print > \"d\"}' p", 'awk: cannot open "d" for output (Is a directory)\n', "", 2],
];

describe("programs", () => {
  test.each(OUTPUT)("%s", (input, out, status) => {
    expect(run(input)).toMatchObject({ out, err: "", status, notice: undefined });
  });

  test.each(ERRORS)("%s fails @differential", (input, err, out, status) => {
    const outcome = run(input);
    const shown = outcome.err.replace(/Usage: [^]*/u, "");
    expect({ ...outcome, err: shown }).toMatchObject({ out, err, status });
  });

  test("without a program, awk writes its usage", () => {
    expect(run("awk").err).toMatch(
      /^Usage: awk \[Options\] \[Program\] \[file \.\.\.\]\n[^]*exit\.\n$/u,
    );
    expect(run("awk").status).toBe(2);
  });

  test("the program can also be called mawk", () => {
    expect(run("mawk '{print $2}' nonl").out).toBe("b\nd\n");
    expect(run("mawk '}'").err).toBe("mawk: line 1: syntax error at or near }\n");
  });
});

describe("syntax errors @differential", () => {
  test.each([
    ["BEGIN { print 1", "line 2: missing } near end of file"],
    ['BEGIN { a = "x }', 'line 1: runaway string constant "x } ...'],
    ["/ab", "line 1: runaway regular expression /ab ..."],
    ["BEGIN { @ }", "line 1: unexpected character '@'"],
    ["BEGIN { \\ }", "line 1: unexpected character '\\'"],
    ["BEGIN { print 1 2 3; } x y {", "line 2: missing } near end of file"],
    ["BEGIN { x = 1 }\nEND { x + }", "line 2: syntax error at or near }"],
    ["BEGIN { if (1 }", "line 1: syntax error at or near }"],
    ["BEGIN { 1 = 2 }", "line 1: syntax error at or near ="],
    ["BEGIN { printf }", "line 1: syntax error at or near }"],
    ['BEGIN { sub(/a/, "b", 3) }', "line 1: syntax error at or near }"],
    ['BEGIN { split("a", 3) }', "line 1: syntax error at or near }"],
    ["BEGIN { print (1, 2) + 1 }", "line 1: syntax error at or near +"],
    ["function 5() { }", "line 1: syntax error at or near 5"],
    ['function f("a") { }', 'line 1: syntax error at or near "a"'],
    ['{ print } length(1) 5 "a" /x/ {', "line 1: syntax error at or near {"],
    ["1 2 }", "line 1: syntax error at or near }"],
    ["function f(a) { next }", "line 1: improper use of next"],
    ["{ continue }", "line 1: continue statement outside of loop"],
    ["BEGIN { delete /x/ }", "line 1: syntax error at or near /x/"],
    ["BEGIN { delete length }", "line 1: syntax error at or near length"],
    ["BEGIN { x\n= 1 }", "line 2: syntax error at or near ="],
    ["BEGIN { delete\n}", "line 1: syntax error at or near end of line"],
    ["BEGIN { x[1] = 1; x++ }", "line 1: illegal reference to array x"],
    ["BEGIN { x = 1; for (k in x) y }", "line 1: illegal reference to variable x"],
  ])("%s", (program, message) => {
    const outcome = run(`awk '${program}'`);
    expect(outcome).toMatchObject({ out: "", err: `awk: ${message}\n`, status: 2 });
  });
});

describe("run time errors @differential", () => {
  const where = '\tFILENAME="" FNR=0 NR=0\n';

  test.each([
    ["BEGIN { NF = -1 }", "negative value assigned to NF"],
    ["function f(a) { return a + 0 } BEGIN { x[1]; print f(x) }", "illegal reference to array a"],
    ["function f(a) { a = 1 } BEGIN { x[1]; f(x) }", "illegal reference to array a"],
    ["function f(a) { a[1] = 1 } BEGIN { x = 1; f(x) }", "illegal reference to variable a"],
    ['BEGIN { printf "%d" }', 'not enough arguments passed to printf("%d")'],
    ['BEGIN { x = sprintf("%y", 1) }', 'improper conversion(number 1) in sprintf("%y")'],
  ])("%s", (program, message) => {
    expect(run(`awk '${program}'`)).toMatchObject({
      err: `awk: run time error: ${message}\n${where}`,
      status: 2,
    });
  });

  test("too many arguments for a function", () => {
    expect(run("awk 'function f(a) { } BEGIN { f(1, 2) }'").status).toBe(2);
  });

  test("an invalid pattern from a text", () => {
    expect(run(`awk 'BEGIN { print "a" ~ "(" }'`).err).toBe(
      "awk: line 1: regular expression compile failed (missing ')')\n(\n",
    );
  });
});

describe("files", () => {
  test("print > file writes the file, >> adds to it", () => {
    expect(run(`awk '{ print $1 > "out"; print $2 >> "log" }' nonl; cat out; cat log`).out).toMatch(
      /^a\nc\n[^]*bye\nb\nd\n$/u,
    );
  });

  test("a file that cannot be written or read ends awk", () => {
    expect(run(`awk 'BEGIN { print "a"; print 1 > "closed/x" }'`)).toMatchObject({
      out: "a\n",
      err: 'awk: cannot open "closed/x" for output (Permission denied)\n',
      status: 2,
    });
    expect(run(`awk 'BEGIN { print 1 > "" }'`).status).toBe(2);
    expect(run("awk 1 secret").err).toBe("awk: cannot open secret (Permission denied)\n");
    expect(run("awk -f secret p").err).toBe("awk: cannot open secret (Permission denied)\n");
    expect(run("awk -f d p").err).toBe("awk: read error on d (Is a directory)\n");
    expect(run("awk 1 < d").err).toBe("awk: read error on /dev/stdin (Is a directory)\n");
    expect(run("awk -f - p < d").err).toBe("awk: read error on /dev/stdin (Is a directory)\n");
  });

  test("messages on /dev/stderr keep their place", () => {
    expect(run(`awk '{ print > "/dev/stderr" }' nonl`).err).toBe("a b\nc d\n");
    expect(run(`awk '{ print > "-" }' nonl`).out).toBe("a b\nc d\n");
  });

  test("the program can come from standard input, the input from getline", () => {
    expect(run("echo '{ print $2 }' | awk -f - nonl").out).toBe("b\nd\n");
    expect(run(`echo x | awk '{ getline y < "nonl"; print y $0 }'`).out).toBe("a bx\n");
    expect(run(`echo x | awk 'BEGIN { getline y < "-"; print y }'`).out).toBe("x\n");
    expect(
      run(`awk 'BEGIN { getline a[1] < "nonl"; print a[1]; getline $2 < "nonl"; print }'`).out,
    ).toBe("a b\n c d\n");
  });

  test("nextfile goes on with the next file", () => {
    expect(run("awk 'FNR == 2 { nextfile } { print }' nonl n").out).toBe("a b\n1\n");
  });
});

describe("values", () => {
  test("ENVIRON holds the exported variables", () => {
    expect(run(`env A=ä awk 'BEGIN { print ENVIRON["A"] }'`).out).toBe("ä\n");
  });

  test("times are in UTC", () => {
    expect(run(`awk 'BEGIN { print systime() }'`).out).toMatch(/^17\d{8}\n$/u);
    expect(run(`awk 'BEGIN { print strftime("%Y-%m-%d", 86400), length(strftime()) }'`).out).toBe(
      "1970-01-02 24\n",
    );
    expect(run(`awk 'BEGIN { print strftime("%H", 3600, 1) }'`).out).toBe("01\n");
    expect(run(`awk 'BEGIN { print mktime("1970 01 02 00 01 05"), mktime("x") }'`).out).toBe(
      "86465 -1\n",
    );
    expect(run(`awk 'BEGIN { print mktime("1969 13 01 00 00 00") }'`).out).toBe("0\n");
  });

  test.each([
    ['print 1/0, -1/0, log(-1), "nan" + 0', "inf -inf -nan 0"],
    [
      'printf "%d %u %x", 1e30, 1e30, -1',
      "9223372036854775807 18446744073709551615 ffffffffffffffff",
    ],
    ['printf "%d %u", -1e30, 1e19', "-9223372036854775808 10000000000000000000"],
    ['printf "%.3d|%5.3d|%.0d|%+d|%#x|%+u", 5, 5, 0, 5, 0, 5', "005|  005||+5|0|5"],
    ['printf "%-5c|%5c|%.*f|%*d", "ab", 66, -1, 2, -4, 7', "a    |    B|2.000000|7   "],
    ['printf "%5.1f|%-8.2e|%G", -0.05, 12345, 1e-10', " -0.1|1.23e+04|1E-10"],
    ['x["a"]; x["b"]; for (k in x) { if (k == "b") break; print k }', "a"],
    ['print substr("hello", -1, 3), substr("hello", 1.5, 1), substr("hello", 2.5, 2)', "h e el"],
    ['print index("", "a"), length(), 1 == "1", ("a" > "b")', "0 0 1 0"],
    ['$0 = "x y z"; $2 = ""; print; print NF; $5 = 1; print', "x  z\n3\nx  z  1"],
    ['$3 = "c"; $0 = "n"; print $1 NF', "n1"],
    ['print 1e6 "", 0.1 "", 1e300 * 10 "", -2.50', "1000000 0.1 1e+301 -2.5"],
    ['print length(12), -"3", +"4x", !"0", !0', "2 -3 4 0 1"],
    ["x = y = 3; print x y; print x^y^0, 1^(0/0)", "33\n3 1"],
    ['"a" ~ /a/ && x = 5; print x; print 2 in y || 1', "5\n1"],
    ['getline a < "nofile"; print (getline b < "e")', "0"],
    ['a = "x"; b = a++; print a b; print --a, a--', "10\n0 0"],
    ["do { if (++i == 2) continue; if (i > 3) break } while (1); print i", "4"],
    ["for (i = 0; ; i++) { while (1) { break }; if (i == 2) break }; print i", "2"],
  ])("BEGIN { %s }", (statements, out) => {
    const { out: written } = run(`awk 'BEGIN { ${statements} }'`);
    expect(written.trimEnd()).toBe(out.trimEnd());
  });

  test("return leaves every kind of loop", () => {
    const loops = [
      "while (1) return 1",
      "do return 1; while (1)",
      "for (;;) return 1",
      "for (k in a) return 1",
      "if (0) ; else return 1",
    ];
    for (const loop of loops) {
      expect(run(`awk 'function f(a) { ${loop} } BEGIN { x[1]; print f(x) }'`).out).toBe("1\n");
    }
  });
});

describe("patterns @differential", () => {
  test.each([
    ["a\\tb", "a\tb", 1],
    ["\\101", "A", 1],
    ["[\\]a]", "]", 1],
    ["[^\\n]", "\n", 0],
    ["[]a]", "]", 1],
    ["[[:upper:]]", "ä", 0],
    ["[a\\-c]", "b", 0],
    ["\\<a", "<a", 1],
    ["a\\.b", "axb", 0],
    ["(ab)+$", "xabab", 1],
    ["a|b", "xb", 1],
    ["x{2}", "xx", 1],
    ["\\$", "a$", 1],
    ["a\\", "a\\", 1],
  ])("%s in %j", (pattern, text, found) => {
    expect(run(`awk -v 'ORS=' '{ print $0 ~ ENVIRON["P"] }'`).notice).toBeDefined();
    const quoted = `P='${pattern}' T='${text}'`;
    expect(run(`env ${quoted} awk 'BEGIN { print ENVIRON["T"] ~ ENVIRON["P"] }'`).out).toBe(
      `${String(found)}\n`,
    );
  });

  test.each([
    ["[a", "bad class -- [], [^] or ["],
    ["[[:nix:]]", "bad class -- [], [^] or ["],
    ["a)", "missing '('"],
    ["[z-a]", "missing operand"],
  ])("%s is an error", (pattern, message) => {
    expect(run(`awk -v 'p=${pattern}' 'BEGIN { print "a" ~ p }'`)).toMatchObject({
      err: `awk: line 1: regular expression compile failed (${message})\n${pattern}\n`,
      status: 2,
    });
  });
});

describe("what the game does not simulate", () => {
  test.each([
    ["system()", "awk 'BEGIN { system(\"ls\") }'"],
    ["rand()", "awk 'BEGIN { print rand() }'"],
    ["srand()", "awk 'BEGIN { srand() }'"],
    ["print | command", "awk '{ print | \"sort\" }' p"],
    ["command | getline", "awk 'BEGIN { \"date\" | getline; }'"],
    ["command | getline", "awk 'BEGIN { \"date\" | getline x; }'"],
    ["-W", "awk -W version"],
    ["--version", "awk --version"],
    ["--posix", "awk --posix=1 1"],
  ])("%s", (option, input) => {
    expect(run(input).notice).toEqual({ key: "option-not-simulated", option });
  });

  test("reading the terminal", () => {
    const notice = { key: "terminal-input-not-simulated" };
    expect(run("awk 1").notice).toEqual(notice);
    expect(run("awk -f -").notice).toEqual(notice);
    expect(run(`awk 'BEGIN { print "a" } 1'`)).toMatchObject({ out: "a\n", notice });
  });

  test("output that cuts a character in two", () => {
    const notice = { key: "invalid-utf8-not-simulated" };
    expect(run(`awk 'BEGIN { print substr("ä", 1, 1) }'`).notice).toEqual(notice);
    expect(run(`awk 'BEGIN { print 1 > substr("ä", 1, 1) }'`).notice).toEqual(notice);
    // Both halves together are the character again.
    expect(
      run(`awk 'BEGIN { x = "ä"; printf "%s", substr(x, 1, 1); print substr(x, 2) }'`).out,
    ).toBe("ä\n");
  });
});

describe("limits", () => {
  test.each([
    "BEGIN { while (1) ; }",
    "BEGIN { for (;;) i++ }",
    'BEGIN { x = "aaaa"; while (1) gsub(/a/, "aa", x) }',
    "BEGIN { while (1) a[i++] = i }",
    "BEGIN { ARGC = 1e9 } 1",
  ])("%s stops as an endless loop", (program) => {
    expect(run(`awk '${program}'`).notice).toEqual({ key: "endless-command-not-simulated" });
  });

  test.each([
    'BEGIN { do print "yes"; while (1) }',
    'BEGIN { x = "a"; while (1) x = x x }',
    "function f(n) { return f(n + 1) } BEGIN { f(1) }",
    "BEGIN { $1000000 = 1 }",
    "BEGIN { NF = 1000000 }",
    'BEGIN { printf "%1000000d", 1 }',
  ])("%s stops as too large", (program) => {
    expect(run(`awk '${program}'`).notice).toEqual({ key: "large-output-not-simulated" });
  });

  test("patterns and programs that are too complex", () => {
    const notice = { key: "complex-pattern-not-simulated" };
    expect(run("awk '/((a{1,200}){1,200}){1,200}/' p").notice).toEqual(notice);
    expect(run(`awk 'BEGIN { x = ${"(".repeat(200)}1${")".repeat(200)} }'`).notice).toEqual(notice);
    expect(run(`awk 'BEGIN { x = 1${" + 1".repeat(200)} }'`).notice).toEqual(notice);
    expect(
      run(`awk 'BEGIN { x = sprintf("%60000s", "") ; while (1) x ~ /( *)*b/ }'`).notice,
    ).toEqual(notice);
    // The searches run up to the budget, which takes a while on a laptop with other work.
  }, 120_000);

  test("the deepest calls that are allowed still work", () => {
    expect(
      run(
        "awk 'function f(n) { if (n > 0) { return 1 + (0 + f(n - 1)) } return 0 } BEGIN { print f(190) }'",
      ).out,
    ).toBe("190\n");
  });
});
