// Server Component. Route: /auth/oauth2/callback
//
// The backend's OAuth2AuthenticationSuccessHandler/FailureHandler land the
// browser here after the Google redirect dance. On success it has already
// set the accessToken/refreshToken HttpOnly cookies — there's nothing left
// to do here but forward the user into the app. On failure it appends
// `?error=oauth2`, which we forward to /login so it can show a message.
//
// Connecting Google Drive / Dropbox (Workspace settings → Integrations) comes back through this same page
// with `?integration=google&status=connected|cancelled|error` — those go back to the Integrations tab.
import { redirect } from "next/navigation";
import { HOME_PATH } from "@/lib/routes";

export default async function OAuth2CallbackPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { error, integration, status } = await searchParams;
  if (typeof integration === "string") {
    const query = new URLSearchParams({
      tab: "integrations",
      integration,
      status: typeof status === "string" ? status : "error",
    });
    redirect(`/settings/workspace?${query.toString()}`);
  }
  if (error) {
    redirect("/login?error=oauth2");
  }
  redirect(HOME_PATH);
}
