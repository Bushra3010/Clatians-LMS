import type { MetadataRoute } from "next";

/** The app sits behind a login; clatians.com is the site search engines should list. */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", disallow: "/" } };
}
