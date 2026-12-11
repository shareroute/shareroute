import type { ReactNode } from "react";
import { Providers } from "@/components/Providers";
import { Chrome } from "@/components/app/Chrome";

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <Providers>
      <Chrome>{children}</Chrome>
    </Providers>
  );
}
