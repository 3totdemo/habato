// Service Worker Di Động 3 Tốt — network-first, an toàn cho app có dữ liệu sống.
// Mục đích chính: cho phép CÀI PWA + dự phòng khi mạng chập chờn.
const CACHE = "3tot-shell-v1"

self.addEventListener("install", () => {
  self.skipWaiting()
})

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  )
})

self.addEventListener("fetch", (e) => {
  const req = e.request
  // Chỉ xử lý GET; BỎ QUA /api và mọi thứ động (tránh phục vụ dữ liệu cũ/nhạy cảm)
  if (req.method !== "GET") return
  const url = new URL(req.url)
  if (url.pathname.startsWith("/api")) return
  if (url.origin !== self.location.origin) return

  e.respondWith(
    fetch(req)
      .then((res) => {
        // lưu bản mới vào cache để dự phòng offline
        const copy = res.clone()
        caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {})
        return res
      })
      .catch(() => caches.match(req)) // mất mạng → thử bản đã lưu
  )
})