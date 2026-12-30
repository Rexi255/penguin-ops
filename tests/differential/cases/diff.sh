printf 'one\ntwo\nthree\nfour\nfive\nsix\nseven\neight\n' > old
printf 'one\n2\nthree\nfour\nfive\nsix\nseven\nseven and a half\neight\n' > new
printf 'x' > nonl
printf 'x\n' > withnl
printf 'One\nTwo \nthree\n' > spaces
mkdir -p a/sub b/sub
echo 1 > a/same; echo 1 > b/same
echo 1 > a/changed; echo 2 > b/changed
echo 1 > a/only-a; echo 1 > b/sub/only-b

diff old new; echo $?

diff old old; echo $?

diff -u old new | tail -n +3

diff -c old new | tail -n +3

diff -U1 old new | tail -n +3

diff -q old new

diff -s old old

diff -y old new

diff -y -W 40 old new

diff -y --suppress-common-lines old new

diff nonl withnl

diff -u nonl withnl | tail -n +3

diff -i old spaces

diff -b spaces old

diff -w -i spaces old

diff a b

diff -r a b

diff -rq a b

diff -rN a b

diff a/same b

diff old nofile; echo $?

diff old

diff old new spaces

diff --foo old new

diff -e old new

diff -n old new

diff --normal old new

diff -B old <(echo; cat old)

diff - old < new

diff /dev/null nonl

diff -u --label x --label y old new

diff --brief a b
