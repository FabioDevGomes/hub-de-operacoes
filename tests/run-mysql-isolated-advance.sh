#!/bin/sh
set -eu
work=/tmp/hub-mysql-check
mkdir -p "$work/root" "$work/data"
cd "$work"
apt-get download mysql-server-core mysql-client-core libaio1t64 libgoogle-perftools4t64 libicu78 libmecab2 libnuma1 libprotobuf-lite32t64 libtirpc3t64 libunwind8 >/dev/null
find . -maxdepth 1 -name '*.deb' -exec dpkg-deb -x {} root \;
export LD_LIBRARY_PATH="$work/root/usr/lib/x86_64-linux-gnu"
if [ ! -d "$work/data/mysql" ]; then
  root/usr/sbin/mysqld --no-defaults --initialize-insecure --secure-file-priv="$work" --datadir="$work/data" --basedir="$work/root/usr" --lc-messages-dir="$work/root/usr/share/mysql" >"$work/init.log" 2>&1 || { cat "$work/init.log"; exit 1; }
fi
root/usr/sbin/mysqld --no-defaults --secure-file-priv="$work" --datadir="$work/data" --basedir="$work/root/usr" --lc-messages-dir="$work/root/usr/share/mysql" --socket="$work/mysql.sock" --pid-file="$work/mysql.pid" --skip-networking --log-error="$work/error.log" &
server=$!
trap 'kill "$server" 2>/dev/null || true' EXIT
n=0
until root/usr/bin/mysql --no-defaults --socket="$work/mysql.sock" -u root -e 'SELECT 1' >/dev/null 2>&1; do
  n=$((n+1))
  if [ "$n" -ge 30 ]; then cat "$work/error.log"; exit 1; fi
  sleep 1
done
python3 "$1/tests/mysql-isolated-advance.py"
