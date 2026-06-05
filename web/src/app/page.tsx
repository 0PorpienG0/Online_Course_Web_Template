import { Button } from "@/shared/ui/button";

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 p-8 text-center">
      <h1 className="text-3xl font-semibold tracking-tight">
        Online Course Platform
      </h1>
      <p className="max-w-md text-muted-foreground">
        Phase 1 scaffold — watermarked player, single-device sessions, and a
        clean landing page. The watermark is the product.
      </p>
      <Button>Get started</Button>
    </main>
  );
}
