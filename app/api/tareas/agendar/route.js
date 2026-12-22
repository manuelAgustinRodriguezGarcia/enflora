import { programarTareaDesdeFormulario } from "@/lib/agendar-tarea-servidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(body, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

export async function POST(request) {
  let formulario;
  try {
    formulario = await request.formData();
  } catch {
    return json({ error: "No se pudo agendar la tarea." }, 400);
  }

  const resultado = await programarTareaDesdeFormulario(formulario);
  if (resultado.error) {
    const estado = resultado.error === "Tenés que iniciar sesión." ? 401 : 400;
    return json(resultado, estado);
  }

  return json(resultado);
}
