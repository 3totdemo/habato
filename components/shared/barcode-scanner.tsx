"use client"
// components/shared/barcode-scanner.tsx  (FILE MỚI)
// Quét mã vạch / IMEI bằng camera — chạy cả iPhone (Safari) lẫn Android.
// Cần cài: npm install @zxing/browser @zxing/library
import { useEffect, useRef, useState } from "react"
import { BrowserMultiFormatReader } from "@zxing/browser"
import { X, Camera } from "lucide-react"

export function BarcodeScanner({
  onDetected,
  onClose,
  title = "Quét mã IMEI / mã vạch",
}: {
  onDetected: (code: string) => void
  onClose: () => void
  title?: string
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const controlsRef = useRef<{ stop: () => void } | null>(null)
  const [error, setError] = useState("")

  useEffect(() => {
    const reader = new BrowserMultiFormatReader()
    let done = false

    reader
      .decodeFromConstraints(
        { video: { facingMode: "environment" } }, // camera SAU
        videoRef.current as HTMLVideoElement,
        (result) => {
          if (done || !result) return
          const text = result.getText().trim()
          if (!text) return
          done = true
          try {
            controlsRef.current?.stop()
          } catch {}
          onDetected(text)
        }
      )
      .then((controls) => {
        controlsRef.current = controls as any
      })
      .catch((e: any) =>
        setError(
          "Không mở được camera. Kiểm tra đã CHO PHÉP quyền camera chưa. " +
            (e?.message || "")
        )
      )

    return () => {
      try {
        controlsRef.current?.stop()
      } catch {}
    }
  }, [onDetected])

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-black/90">
      {/* Thanh trên */}
      <div className="flex items-center justify-between px-4 py-3 text-white">
        <div className="flex items-center gap-2">
          <Camera className="h-5 w-5" />
          <span className="font-semibold">{title}</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng"
          className="rounded-full p-2 hover:bg-white/10"
        >
          <X className="h-6 w-6" />
        </button>
      </div>

      {/* Khung camera */}
      <div className="relative flex flex-1 items-center justify-center overflow-hidden">
        <video
          ref={videoRef}
          className="h-full w-full object-cover"
          playsInline
          muted
        />
        {/* Khung ngắm */}
        {!error && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="h-40 w-4/5 max-w-sm rounded-lg border-4 border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
          </div>
        )}
        {error && (
          <div className="absolute inset-0 flex items-center justify-center p-6">
            <p className="rounded-md bg-white px-4 py-3 text-center text-sm text-destructive">
              {error}
            </p>
          </div>
        )}
      </div>

      {/* Hướng dẫn */}
      <div className="px-4 py-4 text-center text-sm text-white/90">
        Chĩa camera vào mã vạch IMEI trên hộp/máy — tự nhận diện.
      </div>
    </div>
  )
}