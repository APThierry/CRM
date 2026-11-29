"use server";
// Configurações da empresa (Fase F3). Só o administrador.
import { refresh } from "next/cache";
import { exigirPapel } from "@/lib/auth";
import { db } from "@/lib/db";

/** Liga ou desliga o módulo Turmas e certificados. Os dados ficam guardados. */
export async function definirModuloTurmas(ligar: boolean) {
  const admin = await exigirPapel("ADMIN");
  await db.organizacao.update({ where: { id: admin.organizacao.id }, data: { moduloTurmas: ligar } });
  refresh();
}
