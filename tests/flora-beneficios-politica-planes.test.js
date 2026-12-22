import assert from "node:assert/strict";
import test from "node:test";
import {
  nivelComercialConsultaMultiplesUnidades,
  nivelComercialConsultaUnidad,
} from "../lib/flora-beneficios-politica.js";
import { etiquetaEstadoBeneficioPlan, planesEnflora, textoBeneficioPlan } from "../lib/planes.js";

test("textoBeneficioPlan lee objetos y strings", () => {
  const gratuito = planesEnflora.items.find((p) => p.id === "gratuito");
  assert.match(textoBeneficioPlan(gratuito.beneficios[0]), /unidad de cultivo/);
  assert.equal(textoBeneficioPlan("legacy"), "legacy");
});

test("planes por cultivo no prometen ilimitado genérico", () => {
  const licencia = planesEnflora.items.find((p) => p.id === "por-cultivo");
  const textos = licencia.beneficios.map(textoBeneficioPlan).join(" ");
  assert.doesNotMatch(textos, /ilimitad/i);
  assert.match(textos, /PLAN 420/);
});

test("la licencia por cultivo queda en US$ 20 con CTA y badge de ahorro", () => {
  const licencia = planesEnflora.items.find((p) => p.id === "por-cultivo");
  assert.equal(licencia.precioUsd, 20);
  assert.equal(licencia.precioEtiqueta, "US$ 20");
  assert.equal(licencia.cta, "Quiero mi licencia 420");
  assert.equal(licencia.badge, "AHORRA");
});

test("nivel comercial multi-unidad es restrictivo", () => {
  assert.equal(nivelComercialConsultaUnidad("plus"), "plus");
  assert.equal(nivelComercialConsultaMultiplesUnidades(["plus", "gratuito"]), "gratuito");
  assert.equal(nivelComercialConsultaMultiplesUnidades(["plus", "plus"]), "plus");
});

test("beneficios Plus marcan proximamente clima y ADN", () => {
  const plus = planesEnflora.items.find((p) => p.id === "plus");
  const clima = plus.beneficios.find((b) => textoBeneficioPlan(b).includes("meteorológicos"));
  const adn = plus.beneficios.find((b) => textoBeneficioPlan(b).includes("ADN"));
  assert.equal(etiquetaEstadoBeneficioPlan(clima), "Próximamente");
  assert.equal(textoBeneficioPlan(clima), "Avisos meteorológicos para cultivos de exterior");
  assert.equal(textoBeneficioPlan(adn), "Esquejes y ADN cannábico");
});

test("textos visibles de planes no usan paréntesis", () => {
  for (const plan of planesEnflora.items) {
    const visibles = [
      plan.frase,
      plan.notaComercial,
      plan.aclaracion,
      plan.modalidad,
      plan.modalidadExtra,
      ...plan.beneficios.map(textoBeneficioPlan),
    ].filter(Boolean);
    for (const texto of visibles) {
      assert.doesNotMatch(texto, /[()]/);
    }
  }
});
