"use client"
// Đăng ký service worker để bật PWA (cài lên màn hình chính).
import { useEffect } from "react"

export function SWRegister() {
  useEffect(() => {
    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {})
    }
  }, [])
  return null
}