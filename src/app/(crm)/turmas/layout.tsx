// Só aparece com o módulo Turmas e certificados ligado na empresa (Fase F3).
import { PortaoTurmas } from "@/components/modulo-turmas";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <PortaoTurmas>{children}</PortaoTurmas>;
}
