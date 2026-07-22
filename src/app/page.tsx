import { redirect } from "next/navigation";
import { getAuthContext } from "@/modules/auth/session";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const ctx = await getAuthContext();
  redirect(ctx ? "/dashboard" : "/login");
}
