import { superficieIntersticialPermitida } from "@/lib/promociones";
import { leerAudienciaPublicidad } from "@/lib/publicidad/audiencia";
import { seleccionarEspacioPublicitario } from "@/lib/publicidad/selector";
import { crearClienteServidor } from "@/lib/supabase/servidor";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function json(body) {
  return Response.json(body, { headers: { "cache-control": "private, no-store" } });
}

function anuncioPublico(anuncio) {
  if (!anuncio?.campanaId || !anuncio.piezaId || typeof anuncio.bannerUrl !== "string" || !anuncio.bannerUrl.startsWith("https://")) return null;
  return {
    campanaId: anuncio.campanaId,
    piezaId: anuncio.piezaId,
    nombre: anuncio.nombre || "Publicidad",
    bannerUrl: anuncio.bannerUrl,
    enlace: anuncio.enlace || "",
    titulo: anuncio.titulo || "",
    descripcion: anuncio.descripcion || "",
    cta: anuncio.cta || "",
    textoAlt: anuncio.textoAlt || "",
  };
}

async function sesionGratuita() {
  const supabase = await crearClienteServidor();
  const { data } = await supabase.auth.getUser();
  const usuario = data?.user;
  if (!usuario) return { supabase, usuario: null, libre: false };
  const audiencia = await leerAudienciaPublicidad(supabase, usuario.id, new Date());
  const libre = audiencia.plusActivo === false && audiencia.licenciaVigente === false && audiencia.segmentos.includes("gratuito");
  return { supabase, usuario, libre };
}

export async function GET(request) {
  const superficie = new URL(request.url).searchParams.get("superficie") || "";
  if (!superficieIntersticialPermitida(superficie)) return json({ anuncio: null });
  try {
    const sesion = await sesionGratuita();
    if (!sesion.libre) return json({ anuncio: null });
    const elegido = await seleccionarEspacioPublicitario({
      supabase: sesion.supabase,
      usuarioId: sesion.usuario.id,
      ubicacion: "intersticial",
      formato: "intersticial",
      superficie,
      semilla: Date.now(),
    });
    if (!elegido.ok) return json({ anuncio: null });
    return json({ anuncio: anuncioPublico(elegido.anuncio) });
  } catch {
    return json({ anuncio: null });
  }
}

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ reclamado: false });
  }
  const campana = String(body?.campana || "").toLowerCase();
  const pieza = String(body?.pieza || "").toLowerCase();
  if (!UUID.test(campana) || !UUID.test(pieza)) return json({ reclamado: false });
  try {
    const sesion = await sesionGratuita();
    if (!sesion.libre) return json({ reclamado: false });
    const { data, error } = await sesion.supabase.rpc("reclamar_intersticial", {
      p_campana: campana,
      p_pieza: pieza,
    });
    if (error || data?.reclamado !== true) return json({ reclamado: false });
    return json({ reclamado: true });
  } catch {
    return json({ reclamado: false });
  }
}
