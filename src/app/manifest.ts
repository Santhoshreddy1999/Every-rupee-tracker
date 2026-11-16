import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Every Rupee",
    short_name: "Every Rupee",
    description: "Track salary and every UPI rupee from PhonePe, Google Pay, CRED, and Amazon Pay.",
    start_url: "/",
    display: "standalone",
    background_color: "#f3efe6",
    theme_color: "#0e6b62",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
