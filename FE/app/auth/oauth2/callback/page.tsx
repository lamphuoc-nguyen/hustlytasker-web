// Server Component. Route: /auth/oauth2/callback
//
// The backend's OAuth2AuthenticationSuccessHandler/FailureHandler land the
// browser here after the Google redirect dance. On success it has already
// set the accessToken/refreshToken HttpOnly cookies — there's nothing left
// to do here but forward the user into the app. On failure it appends
// `?error=oauth2`, which we forward to /login so it can show a message.
import { redirect } from "next/navigation";

export default async function OAuth2CallbackPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { error } = await searchParams;
  if (error) {
    redirect("/login?error=oauth2");
  }
  redirect("/dashboard");
}
