import type { MetadataRoute } from "next";

type ShareTargetManifest = MetadataRoute.Manifest & {
  share_target: {
    action: string;
    method: "GET";
    params: { title: string; text: string; url: string };
  };
};

export default function manifest(): MetadataRoute.Manifest {
  const value: ShareTargetManifest = {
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
    share_target: {
      action: "/",
      method: "GET",
      params: { title: "title", text: "shared", url: "link" },
    },
  };
  return value;
}
