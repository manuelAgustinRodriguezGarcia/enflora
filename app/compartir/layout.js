import "@/estilos/paginas/vista-compartir.scss";

export const metadata = {
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: {
      index: false,
      follow: false,
      noimageindex: true,
    },
  },
  referrer: "no-referrer",
};

export default function LayoutCompartir({ children }) {
  return children;
}
