import { redirect } from "next/navigation";
import { hasPageSession } from "@/lib/auth";
import { LoginForm } from "./login-form";

export default async function LoginPage() {
  if (await hasPageSession()) {
    redirect("/");
  }

  return <LoginForm />;
}
