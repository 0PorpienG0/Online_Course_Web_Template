import type { Metadata } from "next";

import { AuthForm } from "@/features/auth/auth-form";

export const metadata: Metadata = {
  title: "Sign in — Online Course Platform",
};

// Test route for Lane B auth. Renders the client-side AuthForm; routing lives in
// app/, the form logic lives in features/auth.
export default function LoginPage() {
  return (
    <main className="flex flex-1 items-center justify-center p-8">
      <AuthForm />
    </main>
  );
}
