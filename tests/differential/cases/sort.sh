printf 'banana 3\napple 10\ncherry 2\napple 10\n' > fruit
printf 'a:3\nb:1\nc:2\n' > colon
mkdir docs

sort fruit

sort -u fruit

sort -k2n fruit

sort -t: -k2 colon

sort nofile

sort docs

sort -c fruit

sort --foo

sort -n -k2 -r fruit | uniq -c

uniq -c fruit

uniq -d fruit

sort fruit | uniq -d

sort -o fruit fruit; cat fruit

sort -t: -k2,2nr colon

sort -R --random-source=/dev/null docs
