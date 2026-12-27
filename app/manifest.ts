export default function manifest() {
  return {
    name: "Meu Comércio · Frente de caixa",
    short_name: "Meu Comércio",
    start_url: "/",
    display: "standalone",
    background_color: "#faf9f5",
    theme_color: "#124f43",
    icons: [192, 512].map((n) => ({
      src: "/loja-" + n + ".png",
      sizes: n + "x" + n,
      type: "image/png",
    })),
  };
}
