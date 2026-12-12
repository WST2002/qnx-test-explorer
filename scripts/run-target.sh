#!/bin/bash
# Boot the QNX 8.0 image built by mkqnximage in QEMU with user-mode networking.
# No bridge and no sudo: the target's SSH port is forwarded to localhost.
set -euo pipefail

image_dir="${1:-$HOME/qnx-target}"
ssh_port="${QNX_TARGET_SSH_PORT:-2222}"

[ -f "$image_dir/output/ifs.bin" ] || {
  echo "No QNX image in $image_dir: run mkqnximage --type=qemu --arch=x86_64 there first" >&2
  exit 1
}

cpu_args=(--cpu max)
[ -w /dev/kvm ] && cpu_args=(--enable-kvm --cpu host)

cd "$image_dir"
qemu-system-x86_64 \
  -smp 2 "${cpu_args[@]}" -m 1G \
  -drive file=output/disk-qemu.vmdk,if=ide,id=drv0 \
  -netdev "user,id=net0,hostfwd=tcp:127.0.0.1:${ssh_port}-:22" \
  -device virtio-net-pci,netdev=net0 \
  -object rng-random,filename=/dev/urandom,id=rng0 -device virtio-rng-pci,rng=rng0 \
  -kernel output/ifs.bin \
  -display none -serial "file:$image_dir/output/console.log" \
  -pidfile "$image_dir/output/qemu.pid" -daemonize

echo "QNX target starting: ssh -p ${ssh_port} root@127.0.0.1 (console log: $image_dir/output/console.log)"
