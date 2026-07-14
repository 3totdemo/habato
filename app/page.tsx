import { redirect } from "next/navigation";

/**
 * Trang chủ - tự động redirect
 * Sau khi có auth: role OWNER → /dashboard, role CASHIER → /pos
 * Chưa auth → /login
 * (Ở MVP demo: mặc định chuyển về /pos)
 */
export default function HomePage() {
  redirect("/pos");
}
