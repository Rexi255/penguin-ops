mkdir -p docs/sub empty
echo hello > a
echo world > b
echo inner > docs/c
echo deep > docs/sub/d
echo hidden > .hidden
echo space > 'with space'

ls

ls -a

ls -A

ls -1 docs

ls -R docs

ls -d docs

ls -F

ls -p

ls docs empty

ls a nofile docs; echo $?

ls -m

ls -Q

ls -r

ls --foo

ls -j

ls -S a docs/c .hidden

ls --sort=foo

ls -ld empty | cut -c1-10

cp a c; cat c

cp a docs; ls docs

cp a b docs; ls docs

cp a b nodir

cp a nodir/

cp docs copy

cp -r docs copy; ls -R copy

cp -r docs empty; ls -R empty

cp -v a c

cp -rv docs copy | sort

cp a a

cp nofile x

cp a

cp

cp a b c

cp -r docs docs/sub/x

cp a docs/sub/d/x

cp -n a b; cat b

cp docs/c docs/sub/d a empty; ls empty

cp -t empty a b; ls empty

cp -T a empty

cp a b a

cp a empty/; echo $?

cp a a docs

mv a c; ls

mv a docs; ls docs

mv -v a c

mv a b docs; ls docs

mv a b nodir

mv nofile x

mv a

mv

mv a a

mv docs docs/sub

mv docs a

mv a docs/sub/d; cat docs/sub/d

mv -n a b; ls

mv a empty/; ls empty

mv empty docs; ls docs

mv docs/sub .; ls

mv a nodir/

rm a; ls

rm nofile; echo $?

rm -f nofile; echo $?

rm docs

rm -d empty; ls

rm -d docs

rm -r docs; ls

rm -rv docs | sort

rm -v a b

rm

rm -f

rm .

rm -r .

rm -r ..

rm -r docs/..

rm --foo

rm -z a

rm a nofile b; ls

mkdir new; ls

mkdir docs

mkdir a/b

mkdir x/y

mkdir -p x/y/z; ls -R x

mkdir -pv x/y

mkdir -p a/b

mkdir -p a

mkdir -v new

mkdir

mkdir -m 700 new; ls -ld new | cut -c1-10

mkdir -m foo new

mkdir ''

rmdir empty; ls

rmdir docs

rmdir nofile

rmdir a

rmdir

rmdir -p docs/sub

rmdir -v empty

touch new; ls

touch nodir/x

touch

touch -c nofile; ls nofile

touch docs/; echo $?

touch a/b

touch nofile/

touch -d foo x

ln a hard; echo more >> a; cat hard

ln a b

ln docs x

ln nofile x

ln

ln -s

ln a docs; ls docs

ln -v a hard

ln -f a b; cat b

stat -c '%n %s %F' a docs

stat -c %h a

stat nofile

stat

stat -c

stat -c '%Q' a

file a

file docs

file nofile

du -a docs | cut -f2 | sort

du -s nofile

truncate -s 3 a; cat a

truncate -s x a

truncate a

truncate -s 0 a; wc -c a

realpath a docs/../b

realpath nofile

realpath nodir/x

readlink a; echo $?

readlink -f docs/sub/..

readlink

pwd; cd docs; pwd; cd ..; pwd; cd - ; pwd

cd nofile

cd a

cd docs sub

cd ''; echo $?

cd docs/sub; cd ../..; pwd

cat 'with space'

cat with space

ls *

echo *

echo .*

echo d*

echo *x

echo ?

echo [ab]

echo [!a]

echo docs/*

echo */

echo "*"

ls nomatch*

unlink a; ls

unlink docs

unlink nofile

unlink

unlink a b

install -d x/y; ls x

install a x; cat x

install nofile x

mktemp -u XX

mktemp nodir/tmp.XXXXXX

mktemp foo

chmod foo a

chmod 999 a

chmod 644

chmod

chmod 644 nofile

chmod u+q a

chown nosuch a

chown

chown nosuch: a

chgrp nosuch a

chgrp

which ls nosuch; echo $?

type ls cd nosuch if; echo $?

type -t ls cd nosuch if

type -a cd

command -v ls cd nosuch; echo $?

command -V cd if

mkdir -p a/b/c

mkdir -p docs/c/x/y

mkdir -p docs/new/x docs/c/y; ls docs

install -d a/b

chown 1000: nofile

chown nosuch:nosuch a

chown : a

install -dv p/q/r

install -dv p/q; ls -l p | tail -n 1 | cut -c1-10

install -d docs/c/x/y

install -d docs/c

install -D a docs/c/x/y

install -Dv a p/q/r

install -D a a/x/y

install a a/x

mkdir m; ls -F; ls -p; ls --file-type; ls --indicator-style=slash

mkdir -p m/n; ls -dF m a; ls -F m; ls -p a m; ls -F docs/c

mkdir m; ls --indicator-style=foo

mkdir m; ls --classify=foo

mkdir m; ls --classify=never; ls --classify=no; ls --indicator-style=none -F; ls -F --indicator-style=none

mkdir -p m/n; ls -RF m; ls -1p m; ls -aF m

mkdir -p m/n; ls -lF m | sed '1d; s/.* //'; ls -lp m | sed '1d; s/.* //'

echo 1 > x; echo 2 > y; cp -n x y; echo $?; cat y; cp -n x z; cat z

echo 1 > x; echo 2 > y; mv -n x y; echo $?; cat x y; mv -n x z; ls x z

echo 1 > x; echo 2 > y; cp -n -v x y; mv -nv x y; cp -nv x z

echo 1 > x; cp -n x x; echo $?; cp -u x x; echo $?

mkdir d1 d2; echo 1 > d1/a; echo 1 > d1/b; echo 2 > d2/a; cp -rn d1/. d2; cat d2/a d2/b

echo 1 > x; mkdir d1; echo 2 > d1/x; cp -n x d1; mv -n x d1; echo $?; cat d1/x; ls x

mkdir -m 700 n1; mkdir -m 755 n2; mkdir -m a=rx n3; mkdir -m go-rwx n4; stat -c '%a %n' n1 n2 n3 n4

mkdir -pm 700 p1/p2; stat -c '%a %n' p1 p1/p2; mkdir -pm 755 p1/p2; stat -c %a p1/p2

mkdir -m 999 new; echo $?; ls -d new

mkdir --mode=u=rwx,go= -v new; stat -c %a new

mkdir -m '' new
