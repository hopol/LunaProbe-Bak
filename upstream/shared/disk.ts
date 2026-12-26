// 镜像文件系统常驻 100%，内存盘不占用持久存储。原始上报仍保留供分区图表查看。
const excludedFileSystems = new Set(["squashfs", "iso9660", "erofs", "romfs", "tmpfs", "devtmpfs", "ramfs"]);

export function diskCapacity(metrics: string | null | undefined) {
  if (!metrics) return;
  let disks: unknown;
  try {
    disks = JSON.parse(metrics);
  } catch {
    return;
  }
  if (!Array.isArray(disks)) return;

  let total = 0;
  let used = 0;
  const devices = new Set<string>();
  for (const disk of disks) {
    if (!disk || excludedFileSystems.has(String(disk.fs_type).toLowerCase())) continue;
    if (!Number.isFinite(disk.total) || disk.total <= 0 ||
        !Number.isFinite(disk.used) || disk.used < 0 || disk.used > disk.total) continue;
    // 同一块设备绑定到多个目录时只计入一次。
    if (typeof disk.device === "string" && disk.device.startsWith("/dev/")) {
      if (devices.has(disk.device)) continue;
      devices.add(disk.device);
    }
    total += disk.total;
    used += disk.used;
  }
  if (total > 0) return { total, used, percent: used * 100 / total };
}
