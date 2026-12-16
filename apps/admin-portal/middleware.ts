import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { AUTH_COOKIE_NAME } from "./lib/supabase/constants";

const PUBLIC_ROUTES = ["/login", "/auth/callback"];
const ADMIN_ROLES = new Set(["Super Admin", "Barangay Captain", "Secretary", "Treasurer", "Staff"]);

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });
  const refreshedCookies = new Map<string, { value: string; options: CookieOptions }>();
  const refreshedHeaders = new Map<string, string>();
  const refreshResponse = () => {
    response = NextResponse.next({ request });
    for (const [name, cookie] of refreshedCookies) response.cookies.set({ name, ...cookie });
    for (const [name, value] of refreshedHeaders) response.headers.set(name, value);
  };
  const redirectWithCookies = (url: URL) => {
    const redirect = NextResponse.redirect(url);
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    for (const [name, value] of refreshedHeaders) redirect.headers.set(name, value);
    return redirect;
  };
  const { pathname } = request.nextUrl;
  const isApiRoute = pathname.startsWith("/api/");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    return isApiRoute
      ? NextResponse.json({ error: "Supabase is not configured." }, { status: 503 })
      : new NextResponse("Supabase is not configured.", { status: 503 });
  }

  const supabase = createServerClient(url, anonKey, {
    cookieOptions: { name: AUTH_COOKIE_NAME },
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[], headers: Record<string, string>) {
        cookiesToSet.forEach(({ name, value, options }) => {
          request.cookies.set(name, value);
          refreshedCookies.set(name, { value, options });
        });
        Object.entries(headers).forEach(([name, value]) => refreshedHeaders.set(name, value));
        refreshResponse();
      },
    },
  });

  let user = null;
  let userRole: string | null = null;
  let roleLookupFailed = false;
  try {
    const { data, error } = await supabase.auth.getUser();
    user = data?.user;
    if (error) {
      const authError = error as { code?: string; message?: string };
      const staleSession = authError.code === "refresh_token_not_found"
        || authError.code === "session_not_found"
        || authError.message?.includes("Invalid Refresh Token: Refresh Token Not Found")
        || authError.message?.includes("Session not found");
      if (staleSession) {
        for (const cookie of request.cookies.getAll()) {
          if (
            cookie.name === AUTH_COOKIE_NAME
            || cookie.name.startsWith(`${AUTH_COOKIE_NAME}.`)
            || cookie.name === `${AUTH_COOKIE_NAME}-code-verifier`
          ) {
            request.cookies.delete(cookie.name);
            response.cookies.delete(cookie.name);
          }
        }
      } else if (!authError.message?.includes("Auth session missing")) {
        console.warn("[Middleware] Supabase auth check failed:", error.message);
      }
    }
    if (user) {
      // Resolve the database role in one request. Keep the same fail-closed
      // behavior and never use mutable authentication metadata for authorization.
      const { data: userData, error: userError } = await supabase
        .from("users")
        .select("role_id, role:roles(name)")
        .eq("id", user.id)
        .maybeSingle();
      if (userError || !userData?.role_id) {
        roleLookupFailed = true;
        if (userError) console.warn("[Admin Middleware] Could not load user role:", userError.message);
      } else {
        const role = Array.isArray(userData.role) ? userData.role[0] : userData.role;
        userRole = typeof role?.name === "string" ? role.name : null;
        roleLookupFailed = !userRole;
      }
    }
  } catch (err) {
    const authError = err as { code?: string; message?: string };
    const staleSession = authError?.code === "refresh_token_not_found"
      || authError?.code === "session_not_found"
      || authError?.message?.includes("Invalid Refresh Token: Refresh Token Not Found")
      || authError?.message?.includes("Session not found");
    if (staleSession) {
      for (const cookie of request.cookies.getAll()) {
        if (
          cookie.name === AUTH_COOKIE_NAME
          || cookie.name.startsWith(`${AUTH_COOKIE_NAME}.`)
          || cookie.name === `${AUTH_COOKIE_NAME}-code-verifier`
        ) {
          request.cookies.delete(cookie.name);
          response.cookies.delete(cookie.name);
        }
      }
    } else if (!authError?.message?.includes("Auth session missing")) {
      console.warn("[Middleware] Supabase auth check failed:", err);
    }
  }

  const isPublic = PUBLIC_ROUTES.some((route) => pathname.startsWith(route));
  if (isApiRoute) {
    if (user && roleLookupFailed) {
      return NextResponse.json({ error: "Unable to verify administrator permissions." }, { status: 503 });
    }
    if (user && !ADMIN_ROLES.has(userRole ?? "")) {
      return NextResponse.json({ error: "Administrator access required." }, { status: 403 });
    }
    return response;
  }
  if (user && !isPublic && roleLookupFailed) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/login";
    redirectUrl.searchParams.set("error", "role_lookup");
    return redirectWithCookies(redirectUrl);
  }
  if (user && !isPublic && !ADMIN_ROLES.has(userRole ?? "")) {
    await supabase.auth.signOut();
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/login";
    redirectUrl.searchParams.set("error", "unauthorized");
    return redirectWithCookies(redirectUrl);
  }
  if (!user && !isPublic) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/login";
    return redirectWithCookies(redirectUrl);
  }
  if (user && pathname === "/login" && ADMIN_ROLES.has(userRole ?? "")) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/dashboard";
    return redirectWithCookies(redirectUrl);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
