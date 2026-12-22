"use client";

import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export function GraficoPublicidad({ serie }) {
  const datos = (Array.isArray(serie) ? serie : []).map((punto) => ({
    dia: String(punto.dia || "").slice(5),
    Impresiones: punto.impresiones,
    Clics: punto.clics,
  }));
  if (!datos.some((punto) => punto.Impresiones || punto.Clics)) return null;
  return (
    <div className="admin-dash__grafico" style={{ width: "100%", height: 220 }}>
      <ResponsiveContainer>
        <LineChart data={datos} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis dataKey="dia" />
          <YAxis allowDecimals={false} width={36} />
          <Tooltip />
          <Legend />
          <Line type="monotone" dataKey="Impresiones" stroke="#0B3D2A" dot={false} />
          <Line type="monotone" dataKey="Clics" stroke="#C4A35A" dot={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
