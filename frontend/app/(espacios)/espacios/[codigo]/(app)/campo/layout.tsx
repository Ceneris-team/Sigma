import { Suspense, type ReactNode } from "react";
import { VersionAgenteFicha } from "@/components/campo/VersionAgenteFicha";
export default function CampoLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <Suspense fallback={null}>
        <VersionAgenteFicha />
      </Suspense>
      {children}
    </>
  );
}
