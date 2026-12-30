#!/bin/sh
export PATH=/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin HOME=/root
panic() {
  echo "NETDUE_BOOT_FAILED"
  poweroff -f
  exit 1
}
mount -t proc proc /proc || panic
mount -t sysfs sys /sys || panic
mount -t devtmpfs devtmpfs /dev || panic
insmod /e1000.ko || panic
ip link set lo up || panic
ip link set eth0 up || panic
ip addr add 10.0.2.15/24 dev eth0 || panic
ip route add default via 10.0.2.2 || panic
: > /etc/apk/repositories
apk add --quiet --force-non-repository --no-network --no-progress /packages/*.apk || panic
cd /app || panic
su -s /bin/sh nobody -c 'cd /app && exec node guest.mjs'
poweroff -f
